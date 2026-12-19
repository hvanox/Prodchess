"use client";

import { useTranslations } from "next-intl";
import { useSession } from "@/lib/session/SessionProvider";
import styles from "./Home.module.css";

export function Greeting() {
  const t = useTranslations("Home");
  const s = useSession();
  return (
    <p className={styles.greeting} data-enter="up">
      {s.status === "user"
        ? t.rich("hello", { username: s.user.username, b: (c) => <b>{c}</b> })
        : s.status === "guest"
          ? t("guestHello")
          : " "}
    </p>
  );
}
