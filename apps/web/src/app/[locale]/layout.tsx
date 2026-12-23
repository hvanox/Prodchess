import type { Metadata, Viewport } from "next";
import { Martian_Mono, Onest } from "next/font/google";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Header } from "@/components/header/Header";
import { SessionProvider } from "@/lib/session/SessionProvider";
import { isLocale, LOCALES } from "@/i18n/locales";
import { preview, SITE_URL } from "@/lib/seo";
import "../globals.css";

const onest = Onest({ subsets: ["latin", "cyrillic"], variable: "--font-onest", display: "swap" });
const martian = Martian_Mono({ subsets: ["latin", "cyrillic"], variable: "--font-martian", display: "swap" });

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Meta");
  const locale = await rootLocale();
  return {
    metadataBase: new URL(SITE_URL),
    applicationName: "PRODchess",
    title: { default: t("title"), template: "%s · PRODchess" },
    description: t("description"),
    // pages without an address of their own to promote (a lobby link in a messenger) still get a picture
    ...(isLocale(locale) ? preview(locale, t("title"), t("description")) : {}),
  };
}

export const viewport: Viewport = { themeColor: "#0b0b0c", colorScheme: "dark" };

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await rootLocale();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations("Nav");

  return (
    <html lang={locale} className={`${onest.variable} ${martian.variable}`} suppressHydrationWarning>
      <body>
        <a className="skip-link" href="#main">
          {t("skip")}
        </a>
        <NextIntlClientProvider>
          <SessionProvider>
            <Header />
            <main id="main">{children}</main>
          </SessionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
