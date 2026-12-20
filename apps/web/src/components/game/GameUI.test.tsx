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
