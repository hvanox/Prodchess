import { getLocale, getTranslations } from "next-intl/server";
import { LOCALES } from "@/i18n/locales";
import { SITE_URL } from "@/lib/seo";

/** What the site is, for search engines: a free browser game for two to eight players. */
export async function JsonLd() {
  const t = await getTranslations("Meta");
  const data = {
    "@context": "https://schema.org",
    "@type": ["WebApplication", "VideoGame"],
    name: "PRODchess",
    url: `${SITE_URL}/${await getLocale()}`,
    description: t("description"),
    image: `${SITE_URL}/og/${await getLocale()}.png`,
    inLanguage: [...LOCALES],
    applicationCategory: "GameApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    gamePlatform: "Web browser",
    playMode: "MultiPlayer",
    numberOfPlayers: { "@type": "QuantitativeValue", minValue: 2, maxValue: 8 },
    offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
