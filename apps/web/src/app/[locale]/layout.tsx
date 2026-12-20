import type { Metadata, Viewport } from "next";
import { Martian_Mono, Onest } from "next/font/google";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Header } from "@/components/header/Header";
import { SessionProvider } from "@/lib/session/SessionProvider";
import { isLocale, LOCALES } from "@/i18n/locales";
import "../globals.css";

const onest = Onest({ subsets: ["latin", "cyrillic"], variable: "--font-onest", display: "swap" });
const martian = Martian_Mono({ subsets: ["latin", "cyrillic"], variable: "--font-martian", display: "swap" });

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Meta");
  return { title: { default: t("title"), template: "%s · PRODchess" }, description: t("description") };
}

/** Marks the document before first paint so entrance pre-states apply only when JS runs. */
const MOTION_FLAG = "document.documentElement.classList.add('js-motion')";

export const viewport: Viewport = { themeColor: "#0b0b0c", colorScheme: "dark" };

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await rootLocale();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations("Nav");

  return (
    <html lang={locale} className={`${onest.variable} ${martian.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_FLAG }} />
      </head>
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
