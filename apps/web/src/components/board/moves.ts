import type { CellId, LegalMove, PieceType } from "@prod-chess/contracts";

/** Cells holding a piece that may move now. */
export function movablesFrom(legal: readonly LegalMove[]): Set<CellId> {
  return new Set(legal.map((m) => m.from));
}

/** Targets from `from`; each maps to its promotion options (empty when the move does not promote). */
export function targetsFor(legal: readonly LegalMove[], from: CellId): Map<CellId, PieceType[]> {
  const out = new Map<CellId, PieceType[]>();
  for (const m of legal) {
    if (m.from !== from) continue;
    const list = out.get(m.to) ?? [];
    if (m.promo) list.push(m.promo);
    out.set(m.to, list);
  }
  return out;
}

export function promotionsFor(legal: readonly LegalMove[], from: CellId, to: CellId): PieceType[] {
  return legal.filter((m) => m.from === from && m.to === to && m.promo).map((m) => m.promo!);
}
