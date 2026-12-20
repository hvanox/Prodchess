"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { useSession } from "@/lib/session/SessionProvider";

export function RedirectIfSignedIn() {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "user") router.replace("/");
  }, [status, router]);
  return null;
}
