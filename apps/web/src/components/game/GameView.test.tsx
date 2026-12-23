// @vitest-environment jsdom
import { ServerMessage } from "@prod-chess/contracts";
import snapshot from "@prod-chess/contracts/fixtures/ws/s2c/game.snapshot.ffa8.json";
import { act, cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import { gameReducer, initialGameState, type GameState } from "@/lib/game/reducer";
import { GameView } from "./GameView";

const h = vi.hoisted(() => ({ boardDraws: 0, state: null as unknown }));

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "g1" }) }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace: () => undefined }),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/lib/boards", () => ({ useBoard: () => ({ status: "ready", data: {} }) }));
vi.mock("@/lib/useApi", () => ({ useApi: () => ({ status: "error", data: null, error: "game_not_found" }) }));
vi.mock("@/components/board/Board", () => ({ Board: () => (h.boardDraws++, null) }));
vi.mock("@/lib/game/useGame", async (original) => ({
  ...(await original<typeof import("@/lib/game/useGame")>()),
  useGame: () => ({ state: h.state, status: "open", dismissError: () => undefined }),
}));

const view = () =>
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <GameView />
    </NextIntlClientProvider>,
  );

describe("GameView", () => {
  let state: GameState;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_000_000);
    h.boardDraws = 0;
    state = gameReducer(initialGameState, { type: "server", msg: ServerMessage.parse(snapshot), at: Date.now() });
    h.state = { ...state, firstMove: null, clock: { ...state.clock, running: true } };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("ticks the clocks without drawing the board again", () => {
    view();
    const mover = state.game!.turnSeat;
    const clock = () => screen.getAllByRole("timer")[mover].textContent;
    const [before, draws] = [clock(), h.boardDraws];
    act(() => void vi.advanceTimersByTime(3000));
    expect(clock()).not.toBe(before);
    expect(h.boardDraws).toBe(draws);
  });

  it("counts the first move down from what the server left", () => {
    h.state = { ...state, game: { ...state.game!, turnSeat: state.game!.yourSeat! }, firstMove: { ms: 12_000, at: Date.now() } };
    view();
    expect(screen.getByText(/\b12\b.*s|s.*\b12\b/)).toBeTruthy();
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.getByText(/\b7\b.*s|s.*\b7\b/)).toBeTruthy();
  });

  it("leaves a stale board for the not-found page once the server no longer runs the game", () => {
    h.state = { ...state, missing: true };
    view();
    expect(h.boardDraws).toBe(0);
    expect(screen.getByText(en.Replay.notFoundTitle)).toBeTruthy();
  });
});
