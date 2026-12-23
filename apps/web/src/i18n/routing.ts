import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALES } from "./locales";

export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  // hreflang is in the pages themselves (lib/seo.ts), with the public address instead of the request host
  alternateLinks: false,
});
