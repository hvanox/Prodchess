"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { readNext } from "@/lib/next-path";
import { useSession } from "@/lib/session/SessionProvider";

export function RedirectIfSignedIn() {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "user") router.replace(readNext());
  }, [status, router]);
  return null;
}
