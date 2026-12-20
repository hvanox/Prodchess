import { ArrowUpRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import styles from "./Button.module.css";

type Common = { children: React.ReactNode; icon?: React.ReactNode; className?: string };
type Variant = "lime" | "dark" | "ghost" | "lavender";

const cls = (v: Variant, extra?: string) => `${styles.btn} ${styles[v]} ${extra ?? ""}`;

/** Pill link: lime CTA, dark pill with lime icon, or quiet text link with ↗. */
export function ButtonLink({
  href,
  variant = "lime",
  icon,
  children,
  className,
}: Common & { href: string; variant?: Variant }) {
  return (
    <Link href={href} className={cls(variant, className)}>
      {icon}
      <span>{children}</span>
      {variant === "ghost" && <ArrowUpRight size={18} strokeWidth={2.2} aria-hidden className={styles.trail} />}
    </Link>
  );
}

export function Button({
  variant = "lime",
  icon,
  children,
  className,
  ref,
  ...rest
}: Common & { variant?: Variant; ref?: React.Ref<HTMLButtonElement> } & Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    "className"
  >) {
  return (
    <button ref={ref} className={cls(variant, className)} {...rest}>
      {icon}
      <span>{children}</span>
    </button>
  );
}
