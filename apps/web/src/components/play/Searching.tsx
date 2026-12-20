"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ModeGlyph } from "@/components/home/ModeGlyph";
import { useNow } from "@/lib/game/useGame";
import type { QueueState } from "@/lib/play/state";
import type { SocketStatus } from "@/lib/ws/socket";
import { Button } from "@/components/ui/Button";
import { ChoiceSummary, glyphN } from "./Setup";
import styles from "./Play.module.css";

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Waiting screen: what we look for, how long, and a way out. */
export function Searching({ state, status, onCancel }: { state: QueueState; status: SocketStatus; onCancel: () => void }) {
  const t = useTranslations("Play");
  const now = useNow(state.status === "searching", 1000);
  if (state.status === "idle") return null;
  const matched = state.status === "matched";

  return (
    <section className={`${styles.card} ${styles.searching}`} aria-labelledby="searching-title" aria-busy={!matched}>
      {state.status === "searching" && (
        <ModeGlyph mode={state.choice.mode} n={glyphN(state.choice)} className={styles.spinGlyph} />
      )}
      <h2 id="searching-title" className={styles.searchTitle}>
        {matched ? t("matched") : t("searching")}
      </h2>
      {state.status === "searching" && (
        <>
          <ChoiceSummary choice={state.choice} glyph={false} />
          <p className={styles.waited}>
            <span className={styles.waitedLabel}>{t("waited")}</span>
            <span className={`${styles.waitedTime} num`} role="timer">
              {mmss(now - state.since)}
            </span>
          </p>
          {status === "reconnecting" && <p className={styles.hint}>{t("reconnecting")}</p>}
          <Button variant="dark" className={styles.wide} icon={<X size={18} strokeWidth={2.4} aria-hidden />} onClick={onCancel}>
            {t("cancel")}
          </Button>
        </>
      )}
    </section>
  );
}
