"use client";

import { SendHorizontal } from "lucide-react";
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
  onSend,
}: {
  entries: ChatEntry[];
  colors: readonly string[];
  canWrite: boolean;
  onSend: (text: string) => void;
}) {
  const t = useTranslations("Game.chat");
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
      {canWrite ? (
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
        </form>
      ) : (
        <p className={styles.empty}>{t("spectatorHint")}</p>
      )}
    </section>
  );
}
