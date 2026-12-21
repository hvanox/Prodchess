"use client";

import { SendHorizontal } from "lucide-react";
import type { ErrorCode } from "@prod-chess/contracts";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { ChatEntry } from "@/lib/game/reducer";
import { seatTextColor } from "@/lib/players";
import styles from "./Game.module.css";

const MAX = 300;

export function Chat({
  entries,
  colors,
  canWrite,
  error = null,
  onSend,
}: {
  entries: ChatEntry[];
  colors: readonly string[];
  canWrite: boolean;
  /** last chat send the server refused; bad_message means the server has no chat yet */
  error?: ErrorCode | null;
  onSend: (text: string) => void;
}) {
  const t = useTranslations("Game.chat");
  const te = useTranslations("Errors");
  const down = error === "bad_message";
  const [text, setText] = useState("");
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight; // scroll the list only, never the page
  }, [entries.length]);

  return (
    <section className={styles.panel} aria-labelledby="chat-title">
      <h2 id="chat-title" className={styles.panelTitle}>
        {t("title")}
      </h2>
      {entries.length === 0 ? (
        <p className={styles.empty}>{t("empty")}</p>
      ) : (
        <ol ref={list} className={styles.chatList}>
          {entries.map((m) => (
            <li key={m.id}>
              <b style={{ color: m.seat != null ? seatTextColor(colors[m.seat]) : undefined }}>{m.username}</b> {m.text}
            </li>
          ))}
        </ol>
      )}
      {canWrite && down ? (
        <p className={styles.empty} role="status">
          {t("unavailable")}
        </p>
      ) : canWrite ? (
        <form
          className={styles.chatForm}
          onSubmit={(e) => {
            e.preventDefault();
            const v = text.trim();
            if (!v) return;
            onSend(v.slice(0, MAX));
            setText("");
          }}
        >
          <input
            className={styles.chatInput}
            value={text}
            maxLength={MAX}
            placeholder={t("placeholder")}
            aria-label={t("placeholder")}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className={styles.chatSend} aria-label={t("send")} disabled={!text.trim()}>
            <SendHorizontal size={18} strokeWidth={2.2} aria-hidden />
          </button>
          {error && (
            <p className={styles.chatError} role="status">
              {te(error)}
            </p>
          )}
        </form>
      ) : (
        <p className={styles.empty}>{t("spectatorHint")}</p>
      )}
    </section>
  );
}
