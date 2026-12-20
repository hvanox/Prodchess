import { avatarFor } from "@/lib/avatar";
import styles from "./Avatar.module.css";

export function Avatar({ username, size = 40, className }: { username: string; size?: number; className?: string }) {
  const { initials, bg, fg } = avatarFor(username);
  return (
    <span
      className={`${styles.avatar} ${className ?? ""}`}
      style={{ "--size": `${size}px`, background: bg, color: fg } as React.CSSProperties}
      aria-hidden
    >
      {initials}
    </span>
  );
}
