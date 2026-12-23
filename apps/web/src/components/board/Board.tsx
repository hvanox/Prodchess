"use client";

import type { BoardGeometry, CellId, LegalMove, Piece, PieceType } from "@prod-chess/contracts";
import { useTranslations } from "next-intl";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { luminance } from "@/lib/color";
import { CLASSIC_COLORS, LIGHT_OUTLINE, PLAYER_COLORS } from "@/lib/players";
import { gsap } from "@/lib/motion";
import { layoutBoard, orientationFor, seatLabelPoints, type LaidCell } from "./geometry";
import { movablesFrom, targetsFor } from "./moves";
import { spriteFor } from "./pieces";
import styles from "./Board.module.css";

export type BoardProps = {
  geometry: BoardGeometry;
  pieces: readonly Piece[];
  /** moves the viewer may make now (server-provided); empty for spectators or off-turn */
  legalMoves?: readonly LegalMove[];
  /** viewer's seat: decides orientation and which camp is "yours"; null for spectators */
  seat: number | null;
  lastMove?: { from: CellId; to: CellId } | null;
  /** king cells currently in check */
  checkCells?: readonly CellId[];
  interactive?: boolean;
  onMove?: (move: LegalMove) => void;
  colors?: readonly string[];
  /** draw seat numbers outside each camp (poly boards) */
  seatLabels?: boolean;
  /** seat whose turn it is: its label is ringed in lime */
  turnSeat?: number | null;
  /** eliminated seats: their labels fade */
  outSeats?: readonly number[];
  className?: string;
};

const PIECE_TYPES: PieceType[] = ["K", "Q", "R", "B", "N", "P"];
const PROMO_ORDER: PieceType[] = ["Q", "R", "B", "N"];
/** Move animation length (spec §5: ≤ 150–200 ms, never blocks input). */
export const MOVE_MS = 160;

/** Pieces of an eliminated seat: obstacles, so full opacity and a clear grey (ink-3). */
const DEAD_COLOR = "#8a8882";

export function Board({
  geometry,
  pieces,
  legalMoves = [],
  seat,
  lastMove,
  checkCells = [],
  interactive = true,
  onMove,
  colors: colorsProp,
  seatLabels = false,
  turnSeat = null,
  outSeats = [],
  className,
}: BoardProps) {
  const colors = colorsProp ?? (geometry.variant === "classic" ? CLASSIC_COLORS : PLAYER_COLORS);
  const t = useTranslations("Board");
  const uid = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [selected, setSelected] = useState<CellId | null>(null);
  const [promo, setPromo] = useState<{ from: CellId; to: CellId; options: PieceType[] } | null>(null);
  const drag = useRef<{ from: CellId; el: SVGGElement; x0: number; y0: number; moved: boolean } | null>(null);
  const dropped = useRef<CellId | null>(null);
  /** a drag also ends in a click: that one is not a selection */
  const suppressClick = useRef(false);

  const withLabels = seatLabels && geometry.variant === "poly";
  const laid = useMemo(() => {
    const base = layoutBoard(geometry, orientationFor(geometry, seat));
    if (!withLabels) return { ...base, labels: [] as ReturnType<typeof seatLabelPoints>["labels"] };
    const { labels, viewBox } = seatLabelPoints(base);
    return { ...base, viewBox, labels };
  }, [geometry, seat, withLabels]);
  const labels = laid.labels;
  const pieceAt = useMemo(() => new Map(pieces.map((p) => [p.cell, p])), [pieces]);
  const active = interactive && legalMoves.length > 0;
  const movables = useMemo(() => (active ? movablesFrom(legalMoves) : new Set<CellId>()), [active, legalMoves]);
  // A selection only counts while the server still offers moves from that cell.
  const sel = selected && movables.has(selected) ? selected : null;
  const targets = useMemo(() => (sel ? targetsFor(legalMoves, sel) : new Map<CellId, PieceType[]>()), [sel, legalMoves]);
  const checks = useMemo(() => new Set(checkCells), [checkCells]);

  // Slide the moved piece from its old square. The DOM already holds the final position,
  // so clicks during the slide land on the real board state.
  useLayoutEffect(() => {
    if (!lastMove) return;
    if (dropped.current === lastMove.to) {
      dropped.current = null;
      return;
    }
    const from = laid.byId.get(lastMove.from);
    const to = laid.byId.get(lastMove.to);
    const el = svgRef.current?.querySelector<SVGGElement>(`[data-piece-cell="${lastMove.to}"] > g`);
    if (!from || !to || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tween = gsap.fromTo(
      el,
      { x: from.c[0] - to.c[0], y: from.c[1] - to.c[1] },
      { x: 0, y: 0, duration: MOVE_MS / 1000, ease: "power2.out", overwrite: true },
    );
    return () => {
      tween.kill();
      gsap.set(el, { x: 0, y: 0 });
    };
  }, [lastMove, laid]);

  function commit(from: CellId, to: CellId) {
    const options = targets.get(to) ?? targetsFor(legalMoves, from).get(to);
    if (!options) return;
    if (options.length > 0) {
      setPromo({ from, to, options: PROMO_ORDER.filter((p) => options.includes(p)) });
      return;
    }
    setSelected(null);
    onMove?.({ from, to });
  }

  function activate(id: CellId) {
    if (!active) return;
    setPromo(null);
    if (sel && targets.has(id)) return commit(sel, id);
    if (movables.has(id)) return setSelected(sel === id ? null : id);
    setSelected(null);
  }

  // ----- drag (pointer) -----
  function svgPoint(e: React.PointerEvent): [number, number] | null {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }
  function cellFromEvent(e: { clientX: number; clientY: number; target: EventTarget | null }): CellId | null {
    const direct = e.target instanceof Element ? e.target.closest<SVGElement>("[data-cell]") : null;
    if (direct?.dataset.cell) return direct.dataset.cell;
    if (typeof document.elementsFromPoint !== "function") return null;
    const hit = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n instanceof SVGElement && n.dataset.cell);
    return (hit as SVGElement | undefined)?.dataset.cell ?? null;
  }
  function onPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    suppressClick.current = false;
    if (!active || e.button !== 0 || drag.current) return;
    const id = cellFromEvent(e);
    if (!id || !movables.has(id)) return;
    const el = svgRef.current?.querySelector<SVGGElement>(`[data-piece-cell="${id}"] > g`);
    const p = svgPoint(e);
    if (!el || !p) return;
    gsap.killTweensOf(el);
    gsap.set(el, { x: 0, y: 0 });
    drag.current = { from: id, el, x0: p[0], y0: p[1], moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    const p = d && svgPoint(e);
    if (!d || !p) return;
    const dx = p[0] - d.x0;
    const dy = p[1] - d.y0;
    const cell = laid.byId.get(d.from)!;
    if (!d.moved && Math.hypot(dx, dy) < cell.r * 0.25) return;
    if (!d.moved) setSelected(d.from); // show targets while dragging; a plain click selects in onClick
    d.moved = true;
    d.el.classList.add(styles.dragging);
    gsap.set(d.el, { x: dx, y: dy });
  }
  /** The browser took the gesture over (a scroll, a system swipe): put the piece back, never play a move. */
  function onPointerCancel() {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    d.el.classList.remove(styles.dragging);
    gsap.set(d.el, { x: 0, y: 0 });
  }
  function onPointerUp(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    d.el.classList.remove(styles.dragging);
    if (!d.moved) return; // a plain click — handled by onClick
    const to = cellFromEvent(e);
    const options = to ? targetsFor(legalMoves, d.from).get(to) : undefined;
    if (to && options) {
      dropped.current = options.length ? null : to;
      gsap.set(d.el, { x: 0, y: 0 });
      commit(d.from, to);
    } else {
      gsap.to(d.el, { x: 0, y: 0, duration: MOVE_MS / 1000, ease: "power2.out" });
    }
    suppressClick.current = true;
  }
  const pieceName = (p: Piece) =>
    `${t(`pieces.${p.type}`)}, ${t("seat", { n: p.seat + 1 })}${p.dead ? `, ${t("dead")}` : ""}`;

  /** "e4" reads as it is; "s3r2c5" would not, so poly cells are named by sector, row and square. */
  function cellName(id: CellId): string {
    const m = /^s(\d)r(\d)c(\d+)$/.exec(id);
    return m ? t("polyCell", { sector: Number(m[1]) + 1, row: m[2], col: m[3] }) : id;
  }

  function cellLabel(c: LaidCell): string {
    const p = pieceAt.get(c.id);
    const cell = cellName(c.id);
    if (sel && targets.has(c.id)) return p ? t("captureOn", { cell }) : t("moveTo", { cell });
    return p ? t("pieceOn", { piece: t(`pieces.${p.type}`), seat: t("seat", { n: p.seat + 1 }), cell }) : t("empty", { cell });
  }

  const [vx, vy, vw, vh] = laid.viewBox;
  // The choice goes away with the turn: time ran out, or the server moved on.
  const promoCell = promo && active ? laid.byId.get(promo.to) : null;

  return (
    <div className={`${styles.board} ${className ?? ""}`} data-variant={geometry.variant}>
      <svg
        ref={svgRef}
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        className={styles.svg}
        role="group"
        aria-label={t("label")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={(e) => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          const id = cellFromEvent(e);
          if (id) activate(id);
        }}
      >
        <defs>
          {PIECE_TYPES.map((type) => {
            const s = spriteFor(type);
            return (
              <symbol key={type} id={`${uid}-${type}`} viewBox="0 0 14.5 14.5" shapeRendering="crispEdges">
                <g fill="#0b0b0c" fillOpacity={0.55} transform="translate(0.5 0.5)">
                  {s.outline.map((r) => (
                    <rect key={`s${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
                  ))}
                </g>
                <g fill="var(--pc-outline, #0e0e10)">
                  {s.outline.map((r) => (
                    <rect key={`o${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
                  ))}
                </g>
                <g fill="currentColor">
                  {s.body.map((r) => (
                    <rect key={`b${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
                  ))}
                </g>
                <g fill="#000" fillOpacity={0.28}>
                  {s.base.map((r) => (
                    <rect key={`f${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
                  ))}
                </g>
                <g fill="var(--pc-outline, #0e0e10)">
                  {s.detail.map((r) => (
                    <rect key={`d${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
                  ))}
                </g>
              </symbol>
            );
          })}
        </defs>

        <g className={styles.cells}>
          {laid.cells.map((c) => {
            const focusable = active && (movables.has(c.id) || targets.has(c.id));
            return (
              <path
                key={c.id}
                d={c.d}
                data-cell={c.id}
                data-shade={c.shade}
                data-camp={c.campOf ?? undefined}
                data-movable={active && movables.has(c.id) ? "" : undefined}
                style={c.campOf != null ? ({ "--camp": colors[c.campOf] } as React.CSSProperties) : undefined}
                className={styles.cell}
                tabIndex={focusable ? 0 : undefined}
                role={focusable ? "button" : undefined}
                aria-label={focusable ? cellLabel(c) : undefined}
                aria-pressed={focusable && movables.has(c.id) ? sel === c.id : undefined}
                onKeyDown={
                  focusable
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          activate(c.id);
                        } else if (e.key === "Escape") setSelected(null);
                      }
                    : undefined
                }
              />
            );
          })}
        </g>

        <g className={styles.marks} aria-hidden>
          {lastMove &&
            [lastMove.from, lastMove.to].map((id) => {
              const c = laid.byId.get(id);
              return c ? <path key={`lm-${id}`} d={c.d} className={styles.last} /> : null;
            })}
          {sel && laid.byId.get(sel) && <path d={laid.byId.get(sel)!.d} className={styles.selected} />}
          {[...checks].map((id) => {
            const c = laid.byId.get(id);
            return c ? (
              <circle key={`ck-${id}`} cx={c.c[0]} cy={c.c[1]} r={c.r * 1.05} className={styles.check} />
            ) : null;
          })}
        </g>

        <g className={styles.pieces} aria-hidden>
          {laid.cells.map((c) => {
            const p = pieceAt.get(c.id);
            if (!p) return null;
            const size = Math.round(Math.min(c.r * (geometry.variant === "classic" ? 1.85 : 2.15), laid.viewBox[2] / 6) * 1000) / 1000;
            return (
              <g key={c.id} data-piece-cell={c.id} transform={`translate(${c.c[0]} ${c.c[1]})`}>
                <g className={styles.piece} data-dead={p.dead ? "" : undefined}>
                  <use
                    href={`#${uid}-${p.type}`}
                    x={-size / 2}
                    y={-size / 2}
                    width={size}
                    height={size}
                    color={p.dead ? DEAD_COLOR : colors[p.seat]}
                    style={
                      !p.dead && luminance(colors[p.seat] ?? "#fff") < 0.08
                        ? ({ "--pc-outline": LIGHT_OUTLINE } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <title>{pieceName(p)}</title>
                  </use>
                </g>
              </g>
            );
          })}
        </g>

        <g className={styles.targets} aria-hidden>
          {[...targets.keys()].map((id) => {
            const c = laid.byId.get(id);
            if (!c) return null;
            return pieceAt.has(id) ? (
              <circle key={id} cx={c.c[0]} cy={c.c[1]} r={c.r * 0.92} className={styles.captureRing} data-target={id} />
            ) : (
              <circle key={id} cx={c.c[0]} cy={c.c[1]} r={c.r * 0.28} className={styles.dot} data-target={id} />
            );
          })}
        </g>
      </svg>

      {/* Seat numbers as HTML so they keep a readable size on small boards (min 22px). */}
      {labels.length > 0 && (
        <div className={styles.seatLabels} aria-hidden>
          {labels.map((l) => {
            const color = colors[l.seat];
            const dark = luminance(color) < 0.2;
            return (
              <span
                key={l.seat}
                data-seat-label={l.seat}
                data-turn={turnSeat === l.seat ? "" : undefined}
                data-out={outSeats.includes(l.seat) ? "" : undefined}
                data-dark={dark ? "" : undefined}
                className={`num ${styles.seatLabel}`}
                style={
                  {
                    left: `${((l.c[0] - vx) / vw) * 100}%`,
                    top: `${((l.c[1] - vy) / vh) * 100}%`,
                    "--d": ((2 * l.r) / vw) * 100,
                    background: color,
                  } as React.CSSProperties
                }
              >
                {l.seat + 1}
              </span>
            );
          })}
        </div>
      )}

      {promo && promoCell && (
        <div
          className={styles.promo}
          role="dialog"
          aria-label={t("promote")}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            setPromo(null);
          }}
          style={{
            left: `${((promoCell.c[0] - vx) / vw) * 100}%`,
            top: `${((promoCell.c[1] - vy) / vh) * 100}%`,
          }}
        >
          {promo.options.map((type) => (
            <button
              key={type}
              type="button"
              className={styles.promoBtn}
              aria-label={t(`pieces.${type}`)}
              autoFocus={type === promo.options[0]}
              onClick={() => {
                const m = { from: promo.from, to: promo.to, promo: type };
                setPromo(null);
                setSelected(null);
                onMove?.(m);
              }}
            >
              <svg viewBox="0 0 14.5 14.5" aria-hidden style={{ color: seat != null ? colors[seat] : colors[0] }}>
                <use href={`#${uid}-${type}`} width={14.5} height={14.5} />
              </svg>
            </button>
          ))}
          <button type="button" className={styles.promoCancel} onClick={() => setPromo(null)}>
            {t("cancel")}
          </button>
        </div>
      )}
    </div>
  );
}
