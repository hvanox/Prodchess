"use client";

import { useFormatter } from "next-intl";
import { useRef } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/** Renders the final number; with motion allowed, rolls up to it once the value first arrives. */
export function CountUp({ value, grouping = true }: { value: number | null; grouping?: boolean }) {
  const format = useFormatter();
  const el = useRef<HTMLSpanElement>(null);
  const fmt = (v: number) => format.number(Math.round(v), { useGrouping: grouping });
  const text = value == null ? "—" : fmt(value);

  useGSAP(
    () => {
      if (value == null || !el.current) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const state = { v: 0 };
        gsap.to(state, {
          v: value,
          duration: 1.2,
          ease: "power3.out",
          onUpdate: () => {
            if (el.current) el.current.textContent = fmt(state.v);
          },
          onComplete: () => {
            if (el.current) el.current.textContent = text;
          },
        });
      });
      return () => mm.revert();
    },
    { dependencies: [value] },
  );

  return <span ref={el}>{text}</span>;
}
