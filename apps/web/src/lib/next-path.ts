import { routing } from "@/i18n/routing";

/**
 * Where to go after signing in. Only a path on this site is accepted, so a
 * crafted ?next= link cannot send someone elsewhere.
 */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return "/";
  if (raw.startsWith("//") || raw.startsWith("/\\") || /%2f|%5c/i.test(raw.slice(0, 4))) return "/";
  if (/[\s\\]/.test(raw)) return "/";
  return raw;
}

/** An auth link that brings the person back to `path` afterwards. */
export function withNext(href: string, path: string): string {
  const next = safeNext(path);
  // From the sign-in pages themselves there is nothing to come back to.
  const auth = /^\/(login|register)(\/|\?|$)/.test(next);
  return next === "/" || auth ? href : `${href}?next=${encodeURIComponent(next)}`;
}

/** The safe return path from the current address bar (client only). */
export function readNext(): string {
  if (typeof window === "undefined") return "/";
  return safeNext(new URLSearchParams(window.location.search).get("next"));
}

/** This page's path without the locale prefix and with its query, for a ?next= link. */
export function herePath(pathname: string, search = ""): string {
  const parts = pathname.split("/");
  const rest = (routing.locales as readonly string[]).includes(parts[1]) ? "/" + parts.slice(2).join("/") : pathname;
  return safeNext(rest + search);
}

