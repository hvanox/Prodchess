"use client";

import type { Mode } from "@prod-chess/contracts";
import { useTranslations } from "next-intl";
import { ModeGlyph } from "@/components/home/ModeGlyph";
import { MODE_ORDER } from "@/lib/modes";
import { FFA_SIZES, sameTime, seatsFor, TIME_PRESETS, timeKey, type PlayChoice } from "@/lib/play/options";
import styles from "./Play.module.css";

export const glyphN = (c: PlayChoice) => (c.mode === "ffa" ? (c.n === "any" ? 6 : c.n) : undefined);

/** Mode, FFA size and clock as native radio groups, so arrows and screen readers work as usual. */
export function Setup({
  choice,
  onChange,
  disabled,
}: {
  choice: PlayChoice;
  onChange: (c: PlayChoice) => void;
  disabled: boolean;
}) {
  const t = useTranslations("Play");
  const tm = useTranslations("Modes");
  const set = (patch: Partial<PlayChoice>) => onChange({ ...choice, ...patch });

  return (
    <form className={styles.setup} onSubmit={(e) => e.preventDefault()}>
      <fieldset className={styles.group} disabled={disabled}>
        <legend className={styles.legend}>{t("modeLegend")}</legend>
        <div className={styles.modes}>
          {MODE_ORDER.map((mode: Mode) => {
            const seats = seatsFor(mode, 8);
            return (
              <label key={mode} className={styles.mode} data-checked={choice.mode === mode || undefined}>
                <input
                  type="radio"
                  name="mode"
                  value={mode}
                  checked={choice.mode === mode}
                  onChange={() => set({ mode })}
                  className="visually-hidden"
                />
                <ModeGlyph mode={mode} n={mode === "ffa" ? glyphN(choice) : undefined} className={styles.modeGlyph} />
                <span className={styles.modeName}>{tm(mode)}</span>
                <span className={`${styles.modeMeta} num`}>
                  {mode === "ffa" ? t("seatsRange") : t("seats", { count: seats ?? 0 })}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {choice.mode === "ffa" && (
        <fieldset className={styles.group} disabled={disabled}>
          <legend className={styles.legend}>{t("sizeLegend")}</legend>
          <div className={styles.chips}>
            {FFA_SIZES.map((n) => (
              <label key={n} className={styles.chip} data-checked={choice.n === n || undefined}>
                <input
                  type="radio"
                  name="n"
                  value={n}
                  checked={choice.n === n}
                  onChange={() => set({ n })}
                  className="visually-hidden"
                />
                <span className={n === "any" ? undefined : "num"}>{n === "any" ? t("sizeAny") : n}</span>
              </label>
            ))}
          </div>
          {choice.n === "any" && <p className={styles.groupHint}>{t("sizeAnyHint")}</p>}
        </fieldset>
      )}

      <fieldset className={styles.group} disabled={disabled}>
        <legend className={styles.legend}>{t("timeLegend")}</legend>
        <div className={styles.chips}>
          {TIME_PRESETS.map((tc) => {
            const on = sameTime(tc, choice.timeControl);
            return (
              <label key={timeKey(tc)} className={styles.chip} data-checked={on || undefined}>
                <input
                  type="radio"
                  name="tc"
                  value={timeKey(tc)}
                  checked={on}
                  onChange={() => set({ timeControl: tc })}
                  className="visually-hidden"
                />
                <span className="num">{timeKey(tc)}</span>
              </label>
            );
          })}
        </div>
        <p className={`${styles.groupHint} num`}>
          {t("timeHint", { min: choice.timeControl.initialSec / 60, inc: choice.timeControl.incrementSec })}
        </p>
      </fieldset>
    </form>
  );
}

/** One line that says what the search will look for: mode · players · clock. */
export function ChoiceSummary({ choice, glyph = true }: { choice: PlayChoice; glyph?: boolean }) {
  const t = useTranslations("Play");
  const tm = useTranslations("Modes");
  const seats = seatsFor(choice.mode, choice.n);
  return (
    <div className={styles.summary}>
      {glyph && <ModeGlyph mode={choice.mode} n={glyphN(choice)} className={styles.summaryGlyph} />}
      <div>
        <p className={styles.summaryMode}>{tm(choice.mode)}</p>
        <p className={`${styles.summaryMeta} num`}>
          {seats ? t("seats", { count: seats }) : t("seatsAny")} · {timeKey(choice.timeControl)}
        </p>
      </div>
    </div>
  );
}
