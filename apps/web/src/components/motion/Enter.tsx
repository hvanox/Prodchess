"use client";

import { useRef } from "react";
import { EASE_OUT, gsap, MOTION_OK, useGSAP } from "@/lib/motion";

/**
 * One cinematic entrance for a page's first screen. Children opt in with data attributes:
 *   data-enter="line"   — a heading line rising out of its own mask (wrap it in [data-mask])
 *   data-enter="up"     — fades up
 *   data-enter="card"   — scales in from a slightly lower, softer state
 *   data-enter="pop"    — Lotti's hop
 * Hidden-before-start styles live in globals.css under `@media (scripting: enabled)`, so nothing hides without JS
 * and nothing moves under prefers-reduced-motion.
 */
export function Enter({ children, className }: { children: React.ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(root);
        const tl = gsap.timeline({ defaults: { ease: EASE_OUT } });
        tl.fromTo(q('[data-enter="line"]'), { yPercent: 110 }, { yPercent: 0, duration: 1.1, stagger: 0.09 }, 0.05)
          .fromTo(
            q('[data-enter="up"]'),
            { y: 18, autoAlpha: 0 },
            { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.06 },
            0.35,
          )
          .fromTo(
            q('[data-enter="card"]'),
            { y: 40, scale: 0.96, autoAlpha: 0, filter: "blur(8px)" },
            { y: 0, scale: 1, autoAlpha: 1, filter: "blur(0px)", duration: 1.2, stagger: 0.08, clearProps: "filter" },
            0.2,
          )
          .fromTo(
            q('[data-enter="pop"]'),
            { y: 60, rotation: -6, autoAlpha: 0 },
            { y: 0, rotation: 0, autoAlpha: 1, duration: 1, ease: "back.out(1.6)" },
            0.55,
          );
        document.documentElement.classList.add("motion-ready");
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
