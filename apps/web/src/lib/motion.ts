"use client";

import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

export const MOTION_OK = "(prefers-reduced-motion: no-preference)";
export const EASE_OUT = "expo.out";

export { gsap, useGSAP };
