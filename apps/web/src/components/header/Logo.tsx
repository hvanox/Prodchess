import { Lotti } from "@/components/lotti/Lotti";
import styles from "./Header.module.css";

/** Wordmark: bold PROD + regular chess, with Lotti's crowned head. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`${styles.wordmark} ${className ?? ""}`}>
      <Lotti variant="head" className={styles.logoMark} />
      <span className={styles.logoText}>
        <b>PROD</b>chess
      </span>
    </span>
  );
}
