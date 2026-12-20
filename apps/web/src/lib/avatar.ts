/** Pastel avatar tones, as in the PRODнимашки references: soft ground, dark initials. */
export const AVATAR_TONES = [
  { bg: "#D9D4FF", fg: "#1D1A3A" }, // lavender
  { bg: "#CFE3FA", fg: "#14263D" }, // sky
  { bg: "#F4D3BE", fg: "#3B2215" }, // peach
  { bg: "#CDEBD6", fg: "#12301D" }, // mint
  { bg: "#F6D6E6", fg: "#3A1628" }, // rose
  { bg: "#E9E6C9", fg: "#2D2A12" }, // sand
] as const;

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return h >>> 0;
}

export function avatarFor(username: string): { initials: string; bg: string; fg: string } {
  const letters = [...username].filter((c) => /\p{L}/u.test(c));
  const source = letters.length ? letters : [...username].filter((c) => c !== "_");
  const initials = source.slice(0, 2).join("").toLocaleUpperCase();
  const tone = AVATAR_TONES[hash(username.toLowerCase()) % AVATAR_TONES.length];
  return { initials, ...tone };
}
