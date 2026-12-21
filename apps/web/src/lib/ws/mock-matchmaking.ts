/**
 * Queue and private lobbies for the dev mock socket (NEXT_PUBLIC_API_MOCK=1).
 * queue.join → queue.matched after a short wait; lobby.join/seat/start over the lobby store, with bots
 * taking free seats one by one. A match leads into one of the fixture mock games of mock-server.
 */
import type { ClientMessage, LobbyState, Mode, User } from "@prod-chess/contracts";
import snapshotFixture from "@prod-chess/contracts/fixtures/ws/s2c/game.snapshot.ffa8.json";
import { getLobby, isTeamMode, mockMe, saveLobby } from "./mock-lobby-store";

export const QUEUE_WAIT_MS = 2500;
export const BOT_JOIN_MS = 1500;
const BOT_HOST_START_MS = 2000;

const BOTS: User[] = snapshotFixture.d.seats.map((s) => s.user).filter((u) => u.id !== "u0");

export function mockGameFor(mode: Mode, n?: number | "any"): string {
  if (mode === "1v1") return "mock-1v1";
  if (mode === "2v2") return "mock-2v2";
  if (mode === "4v4") return "mock-4v4";
  return n === 4 ? "mock-ffa4" : "mock-ffa8";
}

type Deps = {
  emit: (m: unknown) => void;
  schedule: (fn: () => void, ms: number) => void;
  isClosed: () => boolean;
};

export function createMockMatchmaking({ emit, schedule, isClosed }: Deps) {
  let queueTicket = 0;
  let lobbyCode: string | null = null;
  let lobbyTicket = 0;

  const err = (code: string, rid?: string) => emit({ t: "error", d: { code }, ...(rid ? { rid } : {}) });
  const teamOf = (l: LobbyState, seat: number) => (isTeamMode(l.mode) ? seat % 2 : null);
  const full = (l: LobbyState) => l.seats.every((s) => s.user);

  function publish(l: LobbyState) {
    saveLobby(l);
    emit({ t: "lobby.state", d: l });
  }

  /** One bot sits down every BOT_JOIN_MS until the lobby is full; a bot host then starts it. */
  function fillWithBots(code: string, ticket: number) {
    schedule(() => {
      if (isClosed() || ticket !== lobbyTicket) return;
      const l = getLobby(code);
      if (!l) return;
      const free = l.seats.find((s) => !s.user);
      if (!free) {
        if (l.hostId !== mockMe().id) schedule(() => !isClosed() && ticket === lobbyTicket && start(l), BOT_HOST_START_MS);
        return;
      }
      const taken = new Set(l.seats.flatMap((s) => (s.user ? [s.user.id] : [])));
      const bot = BOTS.find((b) => !taken.has(b.id));
      if (!bot) return;
      publish({ ...l, seats: l.seats.map((s) => (s === free ? { ...s, user: bot, team: teamOf(l, s.seat) } : s)) });
      fillWithBots(code, ticket);
    }, BOT_JOIN_MS);
  }

  function start(l: LobbyState) {
    lobbyTicket++;
    emit({ t: "queue.matched", d: { gameId: mockGameFor(l.mode, l.n) } });
  }

  /** Returns false for messages this module does not own. */
  function handle(m: ClientMessage): boolean {
    const rid = m.rid;
    switch (m.t) {
      case "queue.join": {
        const ticket = ++queueTicket;
        const { mode, n } = m.d;
        schedule(() => {
          if (!isClosed() && ticket === queueTicket) emit({ t: "queue.matched", d: { gameId: mockGameFor(mode, n) } });
        }, QUEUE_WAIT_MS);
        return true;
      }
      case "queue.leave":
        queueTicket++;
        return true;
      case "lobby.join": {
        const l = getLobby(m.d.code);
        if (!l) {
          err("lobby_not_found", rid);
          return true;
        }
        const me = mockMe();
        let next = l;
        if (!l.seats.some((s) => s.user?.id === me.id)) {
          const free = l.seats.find((s) => !s.user);
          if (!free) {
            err("lobby_full", rid);
            return true;
          }
          next = { ...l, seats: l.seats.map((s) => (s === free ? { ...s, user: me, team: teamOf(l, s.seat) } : s)) };
        }
        lobbyCode = l.code;
        const ticket = ++lobbyTicket;
        publish(next);
        fillWithBots(l.code, ticket);
        return true;
      }
      case "lobby.seat": {
        const l = lobbyCode ? getLobby(lobbyCode) : null;
        if (!l) {
          err("lobby_not_found", rid);
          return true;
        }
        const me = mockMe();
        const target = l.seats[m.d.seat];
        if (!target || (target.user && target.user.id !== me.id)) {
          err("lobby_full", rid);
          return true;
        }
        const team = m.d.team ?? teamOf(l, m.d.seat);
        publish({
          ...l,
          seats: l.seats.map((s) =>
            s.seat === m.d.seat ? { ...s, user: me, team } : s.user?.id === me.id ? { ...s, user: null, team: null } : s,
          ),
        });
        return true;
      }
      case "lobby.start": {
        const l = lobbyCode ? getLobby(lobbyCode) : null;
        if (!l) err("lobby_not_found", rid);
        else if (l.hostId !== mockMe().id || !full(l)) err("bad_message", rid);
        else start(l);
        return true;
      }
      default:
        return false;
    }
  }

  return { handle };
}
