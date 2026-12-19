"use client";

import { useCallback, useEffect, useState } from "react";
import type { z } from "zod";
import { api, errorKey, type FailureCode } from "./api";

export type ApiState<T> =
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: null; error: FailureCode };

/** Fetch a contract resource on the client; `path: null` waits (e.g. until the session is known). */
export function useApi<S extends z.ZodType>(path: string | null, schema: S) {
  const [state, setState] = useState<ApiState<z.infer<S>>>({ status: "loading", data: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    api(path, schema, { signal: ctrl.signal })
      .then((data) => setState({ status: "ready", data, error: null }))
      .catch((e) => !ctrl.signal.aborted && setState({ status: "error", data: null, error: errorKey(e) }));
    return () => ctrl.abort();
  }, [path, schema, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading", data: null, error: null });
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
