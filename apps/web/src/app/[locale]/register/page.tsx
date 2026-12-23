import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthPage } from "@/components/auth/AuthPage";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("submitRegister"), robots: { index: false } };
}

export default function Page() {
  return <AuthPage mode="register" />;
}
