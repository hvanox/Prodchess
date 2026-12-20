import type { Piece } from "@prod-chess/contracts";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { CLASSIC_BOARD as classic, POLY_N4_BOARD as n4, POLY_N8_BOARD as n8 } from "@/lib/board-fixtures";
import snapshotJson from "@prod-chess/contracts/fixtures/ws/s2c/game.snapshot.ffa8.json";
import ru from "../../../messages/ru.json";
import { Board, type BoardProps } from "./Board";


const classicPieces: Piece[] = [
  { cell: "e1", type: "K", seat: 0, dead: false },
  { cell: "e2", type: "P", seat: 0, dead: false },
  { cell: "a7", type: "P", seat: 0, dead: false },
  { cell: "e8", type: "K", seat: 1, dead: false },
  { cell: "d3", type: "N", seat: 1, dead: false },
];

function renderBoard(props: Partial<BoardProps> = {}) {
  const onMove = vi.fn();
  const utils = render(
    <NextIntlClientProvider locale="ru" messages={ru}>
      <Board geometry={classic} pieces={classicPieces} seat={0} onMove={onMove} {...props} />
    </NextIntlClientProvider>,
  );
  const cell = (id: string) => utils.container.querySelector(`[data-cell="${id}"]`)!;
  return { ...utils, onMove, cell };
}

describe("Board rendering (visual snapshots)", () => {
  it("classic 8×8", () => {
    const { container } = renderBoard({ lastMove: { from: "e7", to: "e8" } });
    expect(container.querySelectorAll("[data-cell]")).toHaveLength(64);
    expect(container.firstChild).toMatchSnapshot();
  });
  it("poly N=4", () => {
    const { container } = renderBoard({ geometry: n4, pieces: [], seat: 1 });
    expect(container.querySelectorAll("[data-cell]")).toHaveLength(n4.cells.length);
    expect(container.firstChild).toMatchSnapshot();
  });
  it("poly N=8 with the FFA snapshot fixture", () => {
    const d = snapshotJson.d as unknown as { pieces: Piece[] };
    const { container } = renderBoard({ geometry: n8, pieces: d.pieces, seat: 0, interactive: false });
    expect(container.querySelectorAll("[data-piece-cell]")).toHaveLength(d.pieces.length);
    expect(container.firstChild).toMatchSnapshot();
  });
});

describe("Board seat labels", () => {
  it("numbers every seat outside its camp and rings the side to move", () => {
    const { container } = renderBoard({ geometry: n8, pieces: [], seat: 2, seatLabels: true, turnSeat: 5, outSeats: [7] });
    const labels = [...container.querySelectorAll("[data-seat-label]")];
    expect(labels.map((l) => l.textContent).sort()).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(container.querySelector('[data-seat-label="5"]')).toHaveAttribute("data-turn");
    expect(container.querySelector('[data-seat-label="7"]')).toHaveAttribute("data-out");
  });
  it("skips labels on the classic board", () => {
    const { container } = renderBoard({ seatLabels: true });
    expect(container.querySelectorAll("[data-seat-label]")).toHaveLength(0);
  });
});

describe("Board interaction", () => {
  const legal = [
    { from: "e2", to: "e3" },
    { from: "e2", to: "e4" },
    { from: "e2", to: "d3" },
    { from: "a7", to: "a8", promo: "Q" as const },
    { from: "a7", to: "a8", promo: "N" as const },
  ];

  it("shows targets for an own piece and moves on a target click", () => {
    const { container, cell, onMove } = renderBoard({ legalMoves: legal });
    fireEvent.click(cell("e2"));
    const targets = [...container.querySelectorAll("[data-target]")].map((n) => n.getAttribute("data-target"));
    expect(targets.sort()).toEqual(["d3", "e3", "e4"]);
    fireEvent.click(cell("e4"));
    expect(onMove).toHaveBeenCalledWith({ from: "e2", to: "e4" });
  });

  it("ignores pieces with no legal move", () => {
    const { container, cell } = renderBoard({ legalMoves: legal });
    fireEvent.click(cell("e8"));
    fireEvent.click(cell("e1"));
    expect(container.querySelectorAll("[data-target]")).toHaveLength(0);
  });

  it("asks which piece to promote to", () => {
    const { cell, onMove } = renderBoard({ legalMoves: legal });
    fireEvent.click(cell("a7"));
    fireEvent.click(cell("a8"));
    expect(onMove).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: ru.Board.promote });
    expect(dialog.querySelectorAll("button")).toHaveLength(3); // Q, N, cancel
    fireEvent.click(screen.getByRole("button", { name: "конь" }));
    expect(onMove).toHaveBeenCalledWith({ from: "a7", to: "a8", promo: "N" });
  });

  it("is keyboard operable", () => {
    const { cell, onMove } = renderBoard({ legalMoves: legal });
    expect(cell("e2")).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(cell("e2"), { key: "Enter" });
    expect(cell("e3")).toHaveAccessibleName("Ход на e3");
    expect(cell("d3")).toHaveAccessibleName("Взять на d3");
    fireEvent.keyDown(cell("e3"), { key: " " });
    expect(onMove).toHaveBeenCalledWith({ from: "e2", to: "e3" });
  });

  it("offers nothing to spectators", () => {
    const { container, cell } = renderBoard({ legalMoves: legal, interactive: false, seat: null });
    expect(container.querySelectorAll("[tabindex]")).toHaveLength(0);
    fireEvent.click(cell("e2"));
    expect(container.querySelectorAll("[data-target]")).toHaveLength(0);
  });
});
