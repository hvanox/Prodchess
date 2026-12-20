/** 3:05 · 0:42 · 9.4 (tenths under ten seconds, so the last moments read as urgent). */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000) return (Math.floor(safe / 100) / 10).toFixed(1);
  const total = Math.ceil(safe / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
