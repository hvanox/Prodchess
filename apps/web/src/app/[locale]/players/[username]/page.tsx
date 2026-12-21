import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ProfileView } from "@/components/records/ProfileView";

// Static title: reading params here would block prefetching the route.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Players");
  return { title: t("title") };
}

/** The profile is fetched on the client (the session decides "it's you"); the name is read with useParams. */
export default async function Page() {
  const t = await getTranslations("Profile");
  return (
    <Suspense fallback={<p className="wrap" style={{ paddingBlock: 96, color: "var(--ink-2)" }}>{t("loading")}</p>}>
      <ProfileView />
    </Suspense>
  );
}
