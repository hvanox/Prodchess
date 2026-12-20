import { ArrowUpRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import styles from "@/components/ui/Soon.module.css";

const DEMOS = [
  { id: "mock-ffa8", mode: "ffa" },
  { id: "mock-2v2", mode: "2v2" },
  { id: "mock-1v1", mode: "1v1" },
  { id: "mock-watch", mode: "1v1" },
] as const;

/** Links to the fixture-driven mock games; rendered only when NEXT_PUBLIC_API_MOCK=1. */
export async function DemoGames() {
  if (process.env.NEXT_PUBLIC_API_MOCK !== "1") return null;
  const t = await getTranslations("Game");
  const tm = await getTranslations("Modes");
  return (
    <nav className={styles.demos} aria-label={t("demoTitle")}>
      <p className={styles.text}>
        {t("demoTitle")} · {t("demoNote")}
      </p>
      <ul>
        {DEMOS.map((d) => (
          <li key={d.id}>
            <Link href={`/game/${d.id}`}>
              {d.id === "mock-watch" ? `${tm(d.mode)} · ${t("spectating")}` : tm(d.mode)}
              <ArrowUpRight size={16} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
