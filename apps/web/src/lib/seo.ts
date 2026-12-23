import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/i18n/locales";

/** Public address of the site, for canonical links, the sitemap and link previews. Read at build time. */
export const SITE_URL = (process.env.SITE_URL || "http://localhost:3000").replace(/\/+$/, "");

/** Pages worth finding in a search engine. The rest (sign-in, lobbies, single games) say noindex. */
export const PUBLIC_PAGES = {
  home: "",
  play: "/play",
  players: "/players",
  live: "/live",
  rating: "/rating",
} as const;
export type PublicPage = keyof typeof PUBLIC_PAGES;

export const localizedUrl = (locale: Locale, path: string) => `${SITE_URL}/${locale}${path}`;

/** hreflang map of one page: every language, and the default for everyone else. */
export function languagesOf(path: string): Record<string, string> {
  return {
    ...Object.fromEntries(LOCALES.map((l) => [l, localizedUrl(l, path)])),
    "x-default": localizedUrl(DEFAULT_LOCALE, path),
  };
}

const OG_LOCALE: Record<Locale, string> = { ru: "ru_RU", en: "en_US" };

/** Title, description, canonical address, translations and link preview of a public page. */
export async function publicMetadata(page: PublicPage): Promise<Metadata> {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("Meta");
  const path = PUBLIC_PAGES[page];
  const home = page === "home";
  const title = home ? t("title") : t(`${page}.title`);
  const description = home ? t("description") : t(`${page}.description`);
  return {
    // the home title already carries the name of the site
    title: home ? { absolute: title } : title,
    description,
    alternates: { canonical: localizedUrl(locale, path), languages: languagesOf(path) },
    ...preview(locale, title, description, localizedUrl(locale, path)),
  };
}

/** Open Graph and Twitter card; the picture carries the slogan in the page's language. */
export function preview(locale: Locale, title: string, description: string, url?: string): Metadata {
  const images = [{ url: `${SITE_URL}/og/${locale}.png`, width: 1200, height: 630, alt: title }];
  return {
    openGraph: {
      type: "website",
      siteName: "PRODchess",
      title,
      description,
      ...(url ? { url } : {}),
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      images,
    },
    twitter: { card: "summary_large_image", title, description, images: images.map((i) => i.url) },
  };
}
