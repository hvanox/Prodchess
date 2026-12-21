"use client";

import { ArrowLeft, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { LottiArt } from "@/components/lotti/LottiArt";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { FailureCode } from "@/lib/api";
import styles from "./Records.module.css";

/** Placeholder rows while a list loads. */
export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className={styles.skeletonList} aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.skeleton} />
      ))}
    </div>
  );
}

/** A failed request: what failed, why, and a retry. */
export function LoadError({ title, error, onRetry, retryLabel }: { title: string; error: FailureCode; onRetry: () => void; retryLabel: string }) {
  const te = useTranslations("Errors");
  return (
    <div className={styles.status} role="status">
      <p className={styles.statusText}>
        {title}. {te(error)}
      </p>
      <Button variant="dark" onClick={onRetry} icon={<RotateCw size={16} strokeWidth={2.2} aria-hidden />}>
        {retryLabel}
      </Button>
    </div>
  );
}

/** Not-found page body: headline, one line, a way back, and Lotti thinking. */
export function Gone({ title, text, back }: { title: string; text: string; back: { href: string; label: string } }) {
  return (
    <section className={`wrap ${styles.page} ${styles.gone}`} aria-labelledby="gone-title">
      <div>
        <h1 id="gone-title" className={styles.title}>
          {title}
        </h1>
        <p className={styles.lead}>{text}</p>
        <div style={{ marginTop: 28 }}>
          <ButtonLink href={back.href} variant="dark" icon={<ArrowLeft size={18} strokeWidth={2.4} aria-hidden />}>
            {back.label}
          </ButtonLink>
        </div>
      </div>
      <LottiArt pose="thinking" className={styles.goneLotti} sizes="220px" />
    </section>
  );
}
