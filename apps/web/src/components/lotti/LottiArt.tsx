import Image from "next/image";
import knight from "@/assets/lotti/lotti-knight.webp";
import queen from "@/assets/lotti/lotti-queen.webp";
import thinking from "@/assets/lotti/lotti-thinking.webp";

/** Full-body Lotti art (Nano Banana 3, prompts in docs/design/lotti/PROMPTS.md, provenance beside them). */
const ART = { queen, knight, thinking } as const;
export type LottiPose = keyof typeof ART;

export function LottiArt({
  pose,
  className,
  sizes = "(max-width: 600px) 60vw, 320px",
  priority = false,
}: {
  pose: LottiPose;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  // Decorative: every surface that shows Lotti already says what it means in text.
  return <Image src={ART[pose]} alt="" className={className} sizes={sizes} priority={priority} draggable={false} />;
}
