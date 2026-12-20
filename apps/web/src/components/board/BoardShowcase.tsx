"use client";

import { BoardGeometry, type LegalMove, type Piece } from "@prod-chess/contracts";
import { useMemo, useState } from "react";
import classicJson from "@prod-chess/contracts/fixtures/board/classic.json";
import n4Json from "@prod-chess/contracts/fixtures/board/poly.n4.provisional.json";
import n8Json from "@prod-chess/contracts/fixtures/board/poly.n8.provisional.json";
import { CLASSIC_COLORS, PLAYER_COLORS } from "@/lib/players";
import { Board } from "./Board";
import { applyMove, demoMoves, startingPieces } from "./demo";
import styles from "./BoardShowcase.module.css";

const BOARDS = {
  classic: BoardGeometry.parse(classicJson),
  n4: BoardGeometry.parse(n4Json),
  n8: BoardGeometry.parse(n8Json),
} as const;
type Key = keyof typeof BOARDS;
const LABEL: Record<Key, string> = { classic: "8×8", n4: "N = 4", n8: "N = 8" };

export function BoardShowcase() {
  const [key, setKey] = useState<Key>("n8");
  const g = BOARDS[key];
  const [seat, setSeat] = useState<number | null>(0);
  const [state, setState] = useState(() => ({ key, pieces: startingPieces(g), last: null as LegalMove | null, log: [] as string[] }));
  const current = state.key === key ? state : { key, pieces: startingPieces(g), last: null, log: [] };
  const legal = useMemo(() => demoMoves(g, current.pieces, seat), [g, current.pieces, seat]);
  const seats = g.variant === "classic" ? 2 : g.n;

  function onMove(m: LegalMove) {
    setState({
      key,
      pieces: applyMove(current.pieces, m),
      last: m,
      log: [`${m.from}→${m.to}${m.promo ? `=${m.promo}` : ""}`, ...current.log].slice(0, 8),
    });
  }
  function reset(next: Key) {
    setKey(next);
    setState({ key: next, pieces: startingPieces(BOARDS[next]), last: null, log: [] });
    setSeat((s) => (s != null && s >= (next === "classic" ? 2 : BOARDS[next].n) ? 0 : s));
  }

  return (
    <div className={`wrap ${styles.page}`}>
      <aside className={styles.side}>
        <h1 className={styles.title}>Board</h1>
        <p className={styles.note}>Dev showcase · contract fixtures · demo moves (pawns, knights)</p>

        <fieldset className={styles.group}>
          <legend>Geometry</legend>
          {(Object.keys(BOARDS) as Key[]).map((k) => (
            <button key={k} type="button" aria-pressed={k === key} onClick={() => reset(k)}>
              {LABEL[k]}
            </button>
          ))}
        </fieldset>

        <fieldset className={styles.group}>
          <legend>Seat</legend>
          {Array.from({ length: seats }, (_, i) => (
            <button key={i} type="button" aria-pressed={seat === i} onClick={() => setSeat(i)}>
              <i style={{ background: (g.variant === "classic" ? CLASSIC_COLORS : PLAYER_COLORS)[i] }} />
              {i + 1}
            </button>
          ))}
          <button type="button" aria-pressed={seat === null} onClick={() => setSeat(null)}>
            spectator
          </button>
        </fieldset>

        <ol className={`num ${styles.log}`}>
          {current.log.map((l, i) => (
            <li key={`${l}-${i}`}>{l}</li>
          ))}
        </ol>
      </aside>
      <div className={styles.stage}>
        <Board
          geometry={g}
          pieces={current.pieces as Piece[]}
          legalMoves={legal}
          seat={seat}
          lastMove={current.last}
          interactive={seat !== null}
          onMove={onMove}
        />
      </div>
    </div>
  );
}
