"use client";

import { User, type User as UserT } from "@prod-chess/contracts";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiFailure } from "@/lib/api";

export type Session =
  | { status: "loading"; user: null }
  | { status: "guest"; user: null }
  | { status: "user"; user: UserT };

type Ctx = Session & {
  setUser: (u: UserT | null) => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Ctx | null>(null);

/** Client-side session from GET /me, so every page keeps a static shell. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading", user: null });

  useEffect(() => {
    const ctrl = new AbortController();
    api("/me", User, { signal: ctrl.signal })
      .then((user) => setSession({ status: "user", user }))
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        // 401 and an unreachable server both read as signed out; pages show their own offline state.
        if (e instanceof ApiFailure) setSession({ status: "guest", user: null });
      });
    return () => ctrl.abort();
  }, []);

  const setUser = useCallback(
    (u: UserT | null) => setSession(u ? { status: "user", user: u } : { status: "guest", user: null }),
    [],
  );
  const signOut = useCallback(async () => {
    await api("/auth/logout", null, { method: "POST" }).catch(() => undefined);
    setSession({ status: "guest", user: null });
  }, []);

  const value = useMemo(() => ({ ...session, setUser, signOut }), [session, setUser, signOut]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Ctx {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
