import type {
  CellId,
  ErrorCode,
  GameEvent,
  GameSnapshot,
  LegalMove,
  Piece,
  SeatResult,
} from "@prod-chess/contracts";
import type { ServerMessage as IncomingMessage } from "@prod-chess/contracts";

export type LogEntry = { id: number; ply: number; event: GameEvent };
export type ChatEntry = { id: number; seat: number | null; username: string; text: string; at: string };

export type GameState = {
  game: GameSnapshot | null;
  /** optimistic move awaiting the server's game.moved */
  pending: { from: CellId; to: CellId; ply: number; promo?: LegalMove["promo"] } | null;
  lastMove: { from: CellId; to: CellId } | null;
  log: LogEntry[];
  chat: ChatEntry[];
  results: SeatResult[] | null;
  /** game.over with aborted: a 1v1 cancelled before a first move; unrated, nobody won */
  aborted: boolean;
  error: ErrorCode | null;
  /** the server refused a chat send (rid `chat-*`); the game itself is unaffected */
  chatError: ErrorCode | null;
  /** a frame was missed or the server rejected a stale move: re-subscribe for a fresh snapshot */
  needsResync: boolean;
  /** server clock values and the local time they were received; stops when the game ends */
  clock: { ms: number[]; at: number; running: boolean };
};

export type GameAction =
  | { type: "server"; msg: IncomingMessage; at: number }
  | { type: "move"; move: LegalMove; at: number }
  | { type: "resynced" }
  | { type: "dismissError" };

export const initialGameState: GameState = {
  game: null,
  pending: null,
  lastMove: null,
  log: [],
  chat: [],
  results: null,
  aborted: false,
  error: null,
  chatError: null,
  needsResync: false,
  clock: { ms: [], at: 0, running: false },
};

/** prefix of the request id on game.chat, so a chat failure never reads as a move failure */
export const CHAT_RID = "chat-";

const LOG_MAX = 120;
const CHAT_MAX = 200;
let seq = 0;

function applyMove(pieces: Piece[], m: { from: CellId; to: CellId; promo?: LegalMove["promo"] }): Piece[] {
  return pieces
    .filter((p) => p.cell !== m.to)
    .map((p) => (p.cell === m.from ? { ...p, cell: m.to, type: m.promo ?? p.type } : p));
}

/** Who gains an `out` event's points: the mating/capturing seat, or the stalemated player itself (spec §3.2). */
function outRecipient(e: Extract<GameEvent, { k: "out" }>): number | null {
  if (e.by != null) return e.by;
  return e.reason === "stalemate" ? e.seat : null;
}

function applyEvents(g: GameSnapshot, events: GameEvent[]): GameSnapshot {
  let seats = g.seats;
  let pieces = g.pieces;
  const addPoints = (seat: number | null, pts: number) => {
    if (seat == null || !pts) return;
    seats = seats.map((s) => (s.seat === seat ? { ...s, points: s.points + pts } : s));
  };
  for (const e of events) {
    if (e.k === "capture") addPoints(e.seat, e.points);
    if (e.k === "out") {
      addPoints(outRecipient(e), e.points);
      seats = seats.map((s) => (s.seat === e.seat ? { ...s, status: "out" as const } : s));
      // the king leaves the board; the rest of the army turns grey (spec §3.2)
      pieces = pieces
        .filter((p) => !(p.seat === e.seat && p.type === "K"))
        .map((p) => (p.seat === e.seat ? { ...p, dead: true } : p));
    }
    if (e.k === "promote") pieces = pieces.map((p) => (p.cell === e.cell ? { ...p, type: e.piece } : p));
  }
  return { ...g, seats, pieces };
}

function frozenClock(state: GameState, at: number): GameState["clock"] {
  const g = state.game;
  if (!g || !state.clock.running) return state.clock;
  const ms = state.clock.ms.map((v, i) => (i === g.turnSeat ? Math.max(0, v - (at - state.clock.at)) : v));
  return { ms, at, running: false };
}

function onServer(state: GameState, msg: IncomingMessage, at: number): GameState {
  switch (msg.t) {
    case "game.snapshot": {
      const g = msg.d;
      return {
        ...state,
        game: g,
        pending: null,
        needsResync: false,
        clock: { ms: g.seats.map((s) => s.clockMs), at, running: !state.results },
      };
    }
    case "game.moved": {
      const g = state.game;
      if (!g || msg.d.gameId !== g.gameId) return state;
      if (msg.d.ply <= g.ply) return state; // duplicate (e.g. second tab) — already applied
      if (msg.d.ply !== g.ply + 1) return { ...state, needsResync: true };
      const d = msg.d;
      const moved: GameSnapshot = {
        ...g,
        ply: d.ply,
        turnSeat: d.turnSeat,
        round: d.round,
        legalMoves: d.legalMoves ?? [],
        pieces: applyMove(g.pieces, d.move),
        seats: g.seats.map((s, i) => ({ ...s, clockMs: d.clocksMs[i] ?? s.clockMs })),
      };
      const log = [...state.log, ...d.events.map((event) => ({ id: ++seq, ply: d.ply, event }))].slice(-LOG_MAX);
      return {
        ...state,
        game: applyEvents(moved, d.events),
        pending: null,
        lastMove: { from: d.move.from, to: d.move.to },
        log,
        clock: { ms: d.clocksMs, at, running: true },
      };
    }
    case "game.update": {
      // A seat left without a move (resign / flag / disconnect): same ply, new clocks/turn, `out` events.
      const g = state.game;
      if (!g || msg.d.gameId !== g.gameId) return state;
      if (msg.d.ply < g.ply) return state;
      if (msg.d.ply > g.ply) return { ...state, needsResync: true };
      const d = msg.d;
      const updated: GameSnapshot = {
        ...g,
        turnSeat: d.turnSeat,
        round: d.round,
        legalMoves: d.legalMoves ?? [],
        seats: g.seats.map((s, i) => ({ ...s, clockMs: d.clocksMs[i] ?? s.clockMs })),
      };
      const log = [...state.log, ...d.events.map((event) => ({ id: ++seq, ply: d.ply, event }))].slice(-LOG_MAX);
      const turnChanged = d.turnSeat !== g.turnSeat;
      return {
        ...state,
        game: applyEvents(updated, d.events),
        // an optimistic move made for a turn that just moved on can no longer be accepted
        pending: turnChanged ? null : state.pending,
        log,
        clock: { ms: d.clocksMs, at, running: !state.results },
      };
    }
    case "game.over":
      if (state.game && msg.d.gameId !== state.game.gameId) return state;
      return {
        ...state,
        results: msg.d.results,
        aborted: "aborted" in msg.d && msg.d.aborted === true,
        pending: null,
        clock: frozenClock(state, at),
      };
    case "game.chat":
      if (state.game && msg.d.gameId !== state.game.gameId) return state;
      return { ...state, chatError: null, chat: [...state.chat, { id: ++seq, ...msg.d }].slice(-CHAT_MAX) };
    case "error": {
      const code = msg.d.code;
      if (msg.rid?.startsWith(CHAT_RID)) return { ...state, chatError: code };
      return {
        ...state,
        pending: null,
        error: code,
        needsResync: state.needsResync || code === "stale_ply" || code === "player_out" || code === "not_your_turn",
      };
    }
    default:
      return state;
  }
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "server":
      return onServer(state, action.msg, action.at);
    case "move": {
      const g = state.game;
      if (!g || state.pending || state.results) return state;
      const ok = g.legalMoves.some(
        (m) => m.from === action.move.from && m.to === action.move.to && (m.promo ?? null) === (action.move.promo ?? null),
      );
      if (!ok) return state;
      return { ...state, error: null, pending: { ...action.move, ply: g.ply } };
    }
    case "resynced":
      return { ...state, needsResync: false };
    case "dismissError":
      return { ...state, error: null };
  }
}

/** Pieces as the viewer should see them, with the optimistic move applied. */
export function viewPieces(state: GameState): Piece[] {
  const g = state.game;
  if (!g) return [];
  return state.pending ? applyMove(g.pieces, state.pending) : g.pieces;
}

/** Remaining time for a seat at local time `now`; only the side to move ticks. */
export function clockFor(state: GameState, seat: number, now: number): number {
  const base = state.clock.ms[seat] ?? 0;
  const g = state.game;
  // a seat's clock starts only after its own first move, i.e. it never runs in round 1 (B6)
  if (!g || !state.clock.running || g.turnSeat !== seat || g.round === 1) return base;
  return Math.max(0, base - (now - state.clock.at));
}
