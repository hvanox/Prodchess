import { GameSnapshot, ServerMessage } from "@prod-chess/contracts";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import snapshotJson from "@prod-chess/contracts/fixtures/ws/s2c/game.snapshot.ffa8.json";
import movedJson from "@prod-chess/contracts/fixtures/ws/s2c/game.moved.json";
import ru from "../../../messages/ru.json";
import { PLAYER_COLORS } from "@/lib/players";
import { gameReducer, initialGameState } from "@/lib/game/reducer";
import { EventFeed } from "./EventFeed";
import { SeatList } from "./SeatList";
import { Chat } from "./Chat";

const wrap = (ui: React.ReactNode) => render(<NextIntlClientProvider locale="ru" messages={ru}>{ui}</NextIntlClientProvider>);
const snap = GameSnapshot.parse(snapshotJson.d);

describe("EventFeed", () => {
  it("translates every event kind from the fixture", () => {
    let s = gameReducer(initialGameState, { type: "server", msg: ServerMessage.parse(snapshotJson), at: 0 });
    s = gameReducer(s, { type: "server", msg: ServerMessage.parse(movedJson), at: 1 });
    wrap(<EventFeed log={s.log} game={s.game} colors={PLAYER_COLORS} />);
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows).toEqual([
      "shiro под шахом от hqyoto, basster1",
      "hqyoto забирает у li_qinguao: конь+3",
      "mihanik получает мат+20",
      "VAI_PROG: время вышло",
      "hqyoto превращает пешку: ферзь",
    ]);
  });
  it("shows classic 1v1 captures without points", () => {
    const duel = { ...snap, mode: "1v1" as const, seats: snap.seats.slice(0, 2) };
    const log = [{ id: 1, ply: 3, event: { k: "capture" as const, seat: 0, victim: 1, piece: "P" as const, points: 1 } }];
    wrap(<EventFeed log={log} game={duel} colors={PLAYER_COLORS} />);
    expect(screen.getByRole("listitem").textContent).toBe("hqyoto забирает у misshanya: пешка");
  });
  it("tells a missed first move from a disconnect", () => {
    const duel = { ...snap, mode: "1v1" as const, seats: snap.seats.slice(0, 2) };
    const out = (reason: string) => ({ k: "out" as const, seat: 1, reason: reason as "disconnect", by: null, points: 0 });
    // no_first_move arrives with the B7 contract; the cast stands in until it is merged
    wrap(<EventFeed log={[{ id: 1, ply: 0, event: out("no_first_move") }, { id: 2, ply: 0, event: out("disconnect") }]} game={duel} colors={PLAYER_COLORS} />);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["misshanya не сделал первый ход", "misshanya отключился"]);
  });
  it("says it is quiet when nothing happened", () => {
    wrap(<EventFeed log={[]} game={snap} colors={PLAYER_COLORS} />);
    expect(screen.getByText(ru.Game.events.empty)).toBeInTheDocument();
  });
});

describe("SeatList", () => {
  it("highlights the side to move and marks eliminated seats", () => {
    wrap(<SeatList game={snap} colors={PLAYER_COLORS} clock={(s) => snap.seats[s].clockMs} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveAttribute("aria-current", "step");
    expect(rows[0]).toHaveTextContent("ты");
    expect(rows[5]).toHaveAttribute("data-out");
    expect(rows[5]).toHaveTextContent("выбыл");
    expect(screen.getAllByRole("timer")[0]).toHaveTextContent("3:00");
  });
  it("highlights nobody once the game is over", () => {
    wrap(<SeatList game={snap} colors={PLAYER_COLORS} clock={() => 0} finished />);
    expect(screen.getAllByRole("listitem").some((li) => li.hasAttribute("aria-current"))).toBe(false);
  });
});

describe("Chat", () => {
  it("says chat is unavailable and hides the input when the server has no chat", () => {
    wrap(<Chat entries={[]} colors={PLAYER_COLORS} canWrite error="bad_message" onSend={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent(ru.Game.chat.unavailable);
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("keeps the input and names other chat errors under it", () => {
    wrap(<Chat entries={[]} colors={PLAYER_COLORS} canWrite error="rate_limited" onSend={() => {}} />);
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(ru.Errors.rate_limited);
  });
});
