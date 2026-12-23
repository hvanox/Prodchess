"use client";

import { useCallback, useEffect, useState } from "react";
import type { z } from "zod";
import { api, errorKey, type FailureCode } from "./api";

export type ApiState<T> =
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: null; error: FailureCode };

const LOADING = { status: "loading", data: null, error: null } as const;

/** Fetch a contract resource on the client; `path: null` waits (e.g. until the session is known). */
export function useApi<S extends z.ZodType>(path: string | null, schema: S) {
  const [state, setState] = useState<ApiState<z.infer<S>> & { path: string | null }>({ ...LOADING, path });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    api(path, schema, { signal: ctrl.signal })
      .then((data) => setState({ status: "ready", data, error: null, path }))
      .catch((e) => !ctrl.signal.aborted && setState({ status: "error", data: null, error: errorKey(e), path }));
    return () => ctrl.abort();
  }, [path, schema, attempt]);

  const retry = useCallback(() => {
    setState({ ...LOADING, path });
    setAttempt((n) => n + 1);
  }, [path]);

  // What was fetched for another path (the previous rating tab, the previous player) is not an answer to this one.
  const current: ApiState<z.infer<S>> = state.path === path ? state : LOADING;
  return { ...current, retry };
}
