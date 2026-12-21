/**
 * Lobbies for the dev mock (NEXT_PUBLIC_API_MOCK=1), shared by the REST mock (POST /lobbies, GET /lobbies/{code})
 * and the WS mock (lobby.join/seat/start). Kept in sessionStorage so a reload or a second page still finds them.
 * The fixture lobby K7Q2ZP is always there, hosted by someone else, so joining by code can be tried at once.
 */
import { LobbyState, type CreateLobbyRequest, type Mode, type User } from "@prod-chess/contracts";
import userFixture from "@prod-chess/contracts/fixtures/rest/user.json";
import lobbyFixture from "@prod-chess/contracts/fixtures/rest/lobby.state.json";

const KEY = "pc_mock_lobbies";
const SESSION_USER = "pc_mock_user";
export const FIXTURE_LOBBY_CODE = lobbyFixture.code;

let memory: Record<string, LobbyState> = {};

function read(): Record<string, LobbyState> {
  try {
    if (typeof sessionStorage === "undefined") return memory;
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, LobbyState>) : {};
  } catch {
    return memory;
  }
}

function write(all: Record<string, LobbyState>) {
  memory = all;
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode: memory only */
  }
}

/** The signed-in mock user (same shape GET /me returns in the mock). */
export function mockMe(): User {
  let name: string | null = null;
  try {
    name = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(SESSION_USER);
  } catch {
    /* ignore */
  }
  return { ...userFixture, username: name ?? userFixture.username };
}

/** The fixture lobby, re-hosted by "u8" so the mock user (u0) joins it as a guest. */
function fixtureLobby(): LobbyState {
  const l = LobbyState.parse(lobbyFixture);
  return {
    ...l,
    hostId: "u8",
    seats: l.seats.map((s) => (s.user?.id === "u0" ? { ...s, user: { ...s.user, id: "u8", username: "lotti_host" } } : s)),
  };
}

export function seatCount(mode: Mode, n?: number): number {
  if (mode === "1v1") return 2;
  if (mode === "2v2") return 4;
  if (mode === "4v4") return 8;
  return n ?? 8;
}

export const isTeamMode = (mode: Mode) => mode === "2v2" || mode === "4v4";

function newCode(taken: Record<string, unknown>): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (;;) {
    const code = Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * abc.length)]).join("");
    if (!taken[code] && code !== FIXTURE_LOBBY_CODE) return code;
  }
}

export function createLobby(req: CreateLobbyRequest, host: User): { id: string; code: string } {
  const all = read();
  const code = newCode(all);
  const n = seatCount(req.mode, req.n);
  const team = isTeamMode(req.mode);
  all[code] = {
    id: `l_${code.toLowerCase()}`,
    code,
    mode: req.mode,
    n,
    timeControl: req.timeControl,
    rated: req.rated,
    hostId: host.id,
    seats: Array.from({ length: n }, (_, seat) => ({
      seat,
      user: seat === 0 ? host : null,
      team: team && seat === 0 ? 0 : null,
    })),
  };
  write(all);
  return { id: all[code].id, code };
}

export function getLobby(code: string): LobbyState | null {
  const all = read();
  if (all[code]) return all[code];
  if (code === FIXTURE_LOBBY_CODE) {
    all[code] = fixtureLobby();
    write(all);
    return all[code];
  }
  return null;
}

export function saveLobby(l: LobbyState) {
  const all = read();
  all[l.code] = l;
  write(all);
}

/** Tests only. */
export function resetMockLobbies() {
  write({});
}
