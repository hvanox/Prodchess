"use client";

import { useFormatter } from "next-intl";
import { useRef } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/** Renders the final number; with motion allowed, rolls up to it once the value first arrives. */
export function CountUp({ value }: { value: number | null }) {
  const format = useFormatter();
  const el = useRef<HTMLSpanElement>(null);
  const text = value == null ? "—" : format.number(Math.round(value));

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
            if (el.current) el.current.textContent = format.number(Math.round(state.v));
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
