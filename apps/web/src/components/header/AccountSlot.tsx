"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Link } from "@/i18n/navigation";
import { useSession } from "@/lib/session/SessionProvider";
import styles from "./Header.module.css";

export function AccountSlot() {
  const t = useTranslations("Header");
  const session = useSession();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (session.status === "loading") return <span className={styles.avatarGhost} aria-hidden />;
  if (session.status === "guest")
    return (
      <Link href="/login" className={styles.signIn}>
        {t("signIn")}
      </Link>
    );

  const { username } = session.user;
  return (
    <div className={styles.account} ref={root}>
      <button
        type="button"
        className={styles.avatarBtn}
        aria-label={t("account", { username })}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        <Avatar username={username} size={40} />
      </button>
      {open && (
        <div id={menuId} className={styles.menu}>
          <p className={styles.menuName}>@{username}</p>
          <button
            type="button"
            className={styles.menuItem}
            onClick={() => {
              setOpen(false);
              void session.signOut();
            }}
          >
            <LogOut size={16} strokeWidth={2.2} aria-hidden />
            {t("signOut")}
          </button>
        </div>
      )}
    </div>
  );
}
