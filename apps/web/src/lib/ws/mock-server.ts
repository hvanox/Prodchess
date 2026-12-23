/**
 * Dev stand-in for the Go game server (NEXT_PUBLIC_API_MOCK=1). Same interface as createGameSocket.
 * Seats and users come from the ws fixtures; positions start from the standard set-up and the other
 * seats move with the board showcase's demo moves (pawns and knights only — not real rules).
 * Games: mock-ffa8 (you + 7 bots), mock-ffa4, mock-2v2, mock-4v4, mock-1v1, mock-watch (spectate a 1v1 between bots).
 * Queue and lobby messages go to mock-matchmaking, which leads into these games.
 */
import {
  type BoardGeometry,
  type ClientMessage,
  type GameEvent,
  type GameSnapshot,
  type LegalMove,
  type Mode,
  type Piece,
  type SeatState,
} from "@prod-chess/contracts";
import snapshotFixture from "@prod-chess/contracts/fixtures/ws/s2c/game.snapshot.ffa8.json";
import { CLASSIC_BOARD, POLY_N4_BOARD, POLY_N8_BOARD } from "@/lib/board-fixtures";
import { demoMoves } from "@/components/board/demo";
import { applyMove, startingPieces } from "@/lib/game/position";
import { ServerMessage as IncomingMessage } from "@prod-chess/contracts";
import type { GameSocket, SocketOptions } from "./socket";
import { createMockMatchmaking } from "./mock-matchmaking";

export const FIRST_MOVE_MS = 30_000;
const POINTS: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const FIXTURE_USERS = (snapshotFixture.d.seats as SeatState[]).map((s) => s.user);

type MockGame = {
  snap: GameSnapshot;
  geometry: BoardGeometry;
  you: number | null;
  clocks: number[];
  turnStartedAt: number;
  over: boolean;
};

const SETUPS: Record<string, { mode: Mode; geometry: BoardGeometry; you: number | null; teams: boolean }> = {
  "mock-ffa8": { mode: "ffa", geometry: POLY_N8_BOARD, you: 0, teams: false },
  "mock-ffa4": { mode: "ffa", geometry: POLY_N4_BOARD, you: 0, teams: false },
  "mock-2v2": { mode: "2v2", geometry: POLY_N4_BOARD, you: 0, teams: true },
  "mock-4v4": { mode: "4v4", geometry: POLY_N8_BOARD, you: 0, teams: true },
  "mock-1v1": { mode: "1v1", geometry: CLASSIC_BOARD, you: 0, teams: false },
  "mock-watch": { mode: "1v1", geometry: CLASSIC_BOARD, you: null, teams: false },
  "mock-watch-ffa8": { mode: "ffa", geometry: POLY_N8_BOARD, you: null, teams: false },
  "mock-watch-2v2": { mode: "2v2", geometry: POLY_N4_BOARD, you: null, teams: true },
};

export const MOCK_GAME_IDS = Object.keys(SETUPS);

function mockUsername(): string | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage.getItem("pc_mock_user");
  } catch {
    return null;
  }
}

function newGame(id: string, now: number): MockGame | null {
  const setup = SETUPS[id];
  if (!setup) return null;
  const n = setup.geometry.variant === "classic" ? 2 : setup.geometry.n;
  const tc = { initialSec: 180, incrementSec: 5 };
  const me = mockUsername();
  const seats: SeatState[] = Array.from({ length: n }, (_, i) => ({
    seat: i,
    user: i === setup.you && me ? { ...FIXTURE_USERS[i], username: me } : FIXTURE_USERS[i],
    team: setup.teams ? i % 2 : null,
    status: "alive",
    points: 0,
    clockMs: tc.initialSec * 1000,
  }));
  const pieces = startingPieces(setup.geometry);
  const snap: GameSnapshot = {
    gameId: id,
    mode: setup.mode,
    n,
    timeControl: tc,
    seats,
    pieces,
    turnSeat: 0,
    ply: 0,
    round: 1,
    legalMoves: [],
    yourSeat: setup.you,
  };
  return { snap, geometry: setup.geometry, you: setup.you, clocks: seats.map((s) => s.clockMs), turnStartedAt: now, over: false };
}

function legalFor(g: MockGame, seat: number): LegalMove[] {
  return demoMoves(g.geometry, g.snap.pieces, seat).filter((m) => {
    const target = g.snap.pieces.find((p) => p.cell === m.to);
    const mover = g.snap.pieces.find((p) => p.cell === m.from);
    if (!target || !mover) return true;
    if (target.seat === mover.seat) return false;
    // no friendly fire in team modes (spec §3.3)
    const t = g.snap.seats;
    return !(t[mover.seat].team != null && t[mover.seat].team === t[target.seat].team && !target.dead);
  });
}

export type MockOptions = Pick<SocketOptions, "onMessage" | "onStatus" | "onOpen"> & {
  now?: () => number;
  /** bot thinking time; tests pass 0 */
  botDelayMs?: number;
  schedule?: (fn: () => void, ms: number) => void;
};

export function createMockGameSocket(opts: MockOptions): GameSocket {
  const now = opts.now ?? (() => Date.now());
  const schedule = opts.schedule ?? ((fn, ms) => void setTimeout(fn, ms));
  const botDelay = opts.botDelayMs ?? 900;
  const games = new Map<string, MockGame>();
  let closed = false;

  const emit = (m: unknown) => {
    const msg = IncomingMessage.parse(m);
    schedule(() => !closed && opts.onMessage(msg), 0);
  };

  const firstMoveWindow = (g: MockGame) =>
    g.over || g.snap.round > 1 ? {} : { firstMoveMs: Math.max(0, FIRST_MOVE_MS - (now() - g.turnStartedAt)) };

  function snapshotFor(g: MockGame): GameSnapshot {
    const elapsed = now() - g.turnStartedAt;
    return {
      ...g.snap,
      seats: g.snap.seats.map((s, i) => ({
        ...s,
        clockMs: i === g.snap.turnSeat && !g.over && g.snap.round > 1 ? Math.max(0, g.clocks[i] - elapsed) : g.clocks[i],
      })),
      legalMoves: !g.over && g.snap.turnSeat === g.you ? legalFor(g, g.you) : [],
      ...firstMoveWindow(g),
    };
  }

  function nextAlive(g: MockGame, from: number): number {
    for (let k = 1; k <= g.snap.n; k++) {
      const s = (from + k) % g.snap.n;
      if (g.snap.seats[s].status === "alive") return s;
    }
    return from;
  }

  /** B6: a 1v1 where you make no first move within 30 s is cancelled: unrated, both place 1. */
  function armAbort(g: MockGame) {
    if (g.snap.mode !== "1v1" || g.you == null || g.snap.turnSeat !== g.you || g.snap.round !== 1) return;
    const ply = g.snap.ply;
    schedule(() => {
      if (closed || g.over || g.snap.ply !== ply) return;
      g.over = true;
      emit({
        t: "game.over",
        d: { gameId: g.snap.gameId, aborted: true, results: g.snap.seats.map((s) => ({ seat: s.seat, place: 1, points: 0 })) },
      });
    }, FIRST_MOVE_MS);
  }

  function finish(g: MockGame) {
    g.over = true;
    const order = [...g.snap.seats].sort((a, b) => b.points - a.points || (a.status === "alive" ? -1 : 1));
    emit({
      t: "game.over",
      d: {
        gameId: g.snap.gameId,
        results: order.map((s, i) => ({ seat: s.seat, place: i + 1, points: s.points, ratingDelta: Math.round((order.length / 2 - i) * 3) })),
      },
    });
  }

  function eliminate(g: MockGame, seat: number, reason: "resign" | "flag" | "stalemate", events: GameEvent[]) {
    g.snap.seats = g.snap.seats.map((s) => (s.seat === seat ? { ...s, status: "out" } : s));
    g.snap.pieces = g.snap.pieces
      .filter((p) => !(p.seat === seat && p.type === "K"))
      .map((p) => (p.seat === seat ? { ...p, dead: true } : p));
    events.push({ k: "out", seat, reason, by: null, points: 0 });
  }

  function play(g: MockGame, seat: number, move: LegalMove) {
    // B6: a seat's clock starts only after its own first move (round 1 is free)
    if (g.snap.round > 1) {
      const elapsed = now() - g.turnStartedAt;
      g.clocks[seat] = Math.max(0, g.clocks[seat] - elapsed) + g.snap.timeControl.incrementSec * 1000;
    }
    const events: GameEvent[] = [];
    const victim = g.snap.pieces.find((p) => p.cell === move.to);
    if (victim) {
      const pts = victim.dead ? 0 : POINTS[victim.type];
      events.push({ k: "capture", seat, victim: victim.seat, piece: victim.type, points: pts });
      g.snap.seats = g.snap.seats.map((s) => (s.seat === seat ? { ...s, points: s.points + pts } : s));
    }
    if (move.promo) events.push({ k: "promote", seat, cell: move.to, piece: move.promo });
    g.snap.pieces = applyMove(g.snap.pieces as Piece[], move);
    // FFA demo: one bot flags on round 3 so elimination and grey pieces can be seen
    if (g.snap.mode === "ffa" && g.snap.round === 3 && g.snap.seats[5]?.status === "alive" && seat === 4) {
      eliminate(g, 5, "flag", events);
    }
    const prevTurn = g.snap.turnSeat;
    g.snap.turnSeat = nextAlive(g, prevTurn);
    if (g.snap.turnSeat <= prevTurn) g.snap.round += 1;
    g.snap.ply += 1;
    g.turnStartedAt = now();
    const yourTurn = g.snap.turnSeat === g.you;
    emit({
      t: "game.moved",
      d: {
        gameId: g.snap.gameId,
        ply: g.snap.ply,
        move: { seat, from: move.from, to: move.to, ...(move.promo ? { promo: move.promo } : {}) },
        clocksMs: g.clocks,
        turnSeat: g.snap.turnSeat,
        round: g.snap.round,
        ...(yourTurn ? { legalMoves: legalFor(g, g.you!) } : {}),
        events,
        ...firstMoveWindow(g),
      },
    });
    driveBots(g);
  }

  function driveBots(g: MockGame) {
    if (g.over || g.snap.turnSeat === g.you) return;
    const seat = g.snap.turnSeat;
    const ply = g.snap.ply;
    schedule(() => {
      if (closed || g.over || g.snap.ply !== ply) return;
      const moves = legalFor(g, seat);
      if (!moves.length || g.snap.round > 40) return finish(g);
      // prefer captures, else a random pawn push
      const caps = moves.filter((m) => g.snap.pieces.some((p) => p.cell === m.to));
      const pool = caps.length ? caps : moves;
      play(g, seat, pool[Math.floor(Math.random() * pool.length)]);
    }, botDelay);
  }

  const matchmaking = createMockMatchmaking({ emit, schedule, isClosed: () => closed });

  function handle(m: ClientMessage) {
    if (m.t === "ping") return emit({ t: "pong", d: {} });
    if (matchmaking.handle(m)) return;
    if (m.t === "game.watch") {
      let g = games.get(m.d.gameId);
      if (!g) {
        const created = newGame(m.d.gameId, now());
        if (!created) return emit({ t: "error", d: { code: "game_not_found" }, ...(m.rid ? { rid: m.rid } : {}) });
        g = created;
        games.set(m.d.gameId, g);
        driveBots(g);
        armAbort(g);
      }
      return emit({ t: "game.snapshot", d: snapshotFor(g) });
    }
    const g = "d" in m && "gameId" in m.d ? games.get(m.d.gameId) : undefined;
    if (!g) return;
    if (m.t === "game.move") {
      const err = (code: string) => emit({ t: "error", d: { code }, ...(m.rid ? { rid: m.rid } : {}) });
      // same order as the server (B5): player_out → stale_ply → not_your_turn → illegal_move
      if (g.you == null) return err("not_your_turn");
      if (g.snap.seats[g.you].status === "out" || g.over) return err("player_out");
      if (m.d.ply !== g.snap.ply) return err("stale_ply");
      if (g.snap.turnSeat !== g.you) return err("not_your_turn");
      const ok = legalFor(g, g.you).find((x) => x.from === m.d.from && x.to === m.d.to && (x.promo ?? null) === (m.d.promo ?? null));
      if (!ok) return err("illegal_move");
      return play(g, g.you, ok);
    }
    if (m.t === "game.resign" && g.you != null && !g.over) {
      // Leaving without a move: game.update (same ply, `out` event), as the server does in B5.
      const events: GameEvent[] = [];
      if (g.snap.round > 1) g.clocks[g.snap.turnSeat] = Math.max(0, g.clocks[g.snap.turnSeat] - (now() - g.turnStartedAt));
      eliminate(g, g.you, "resign", events);
      if (g.snap.turnSeat === g.you) g.snap.turnSeat = nextAlive(g, g.you);
      g.turnStartedAt = now();
      emit({
        t: "game.update",
        d: { gameId: g.snap.gameId, ply: g.snap.ply, clocksMs: g.clocks, turnSeat: g.snap.turnSeat, round: g.snap.round, events },
      });
      return finish(g);
    }
    if (m.t === "game.chat") {
      const seat = g.you;
      emit({
        t: "game.chat",
        d: { gameId: g.snap.gameId, seat, username: seat != null ? g.snap.seats[seat].user.username : "guest", text: m.d.text, at: new Date(now()).toISOString() },
      });
    }
  }

  const open = () => {
    if (closed) return;
    opts.onStatus?.("open");
    opts.onOpen?.();
  };
  schedule(open, 0);

  // Mock only: `__pcMockDrop(ms)` in the console plays a lost connection, so reconnecting states can be seen.
  if (typeof window !== "undefined") {
    (window as unknown as { __pcMockDrop?: (ms?: number) => void }).__pcMockDrop = (ms = 8000) => {
      if (closed) return;
      opts.onStatus?.("reconnecting");
      setTimeout(open, ms);
    };
  }

  return {
    send: (m) => !closed && handle(m),
    close: () => {
      closed = true;
      opts.onStatus?.("closed");
    },
  };
}
