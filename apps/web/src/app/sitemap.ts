import type { MetadataRoute } from "next";
import { LOCALES } from "@/i18n/locales";
import { languagesOf, localizedUrl, PUBLIC_PAGES } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.values(PUBLIC_PAGES).flatMap((path) =>
    LOCALES.map((locale) => ({ url: localizedUrl(locale, path), alternates: { languages: languagesOf(path) } })),
  );
}
