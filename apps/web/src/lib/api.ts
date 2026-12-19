import { ApiError, type ErrorCode } from "@prod-chess/contracts";
import type { z } from "zod";

/** Every failure the UI can name: a contract code, or a client-side condition. */
export type FailureCode = ErrorCode | "network" | "unknown";

export class ApiFailure extends Error {
  constructor(
    readonly code: FailureCode,
    readonly status: number | null = null,
  ) {
    super(code);
    this.name = "ApiFailure";
  }
}

export type ApiInit = { method?: "GET" | "POST" | "DELETE"; body?: unknown; signal?: AbortSignal };

export const API_BASE = "/api/v1";

/**
 * Call the REST contract (packages/contracts/src/api.ts). 2xx bodies are validated by `schema`;
 * pass `null` for empty responses. Non-2xx bodies become ApiFailure with the contract error code.
 */
export async function api<S extends z.ZodType>(path: string, schema: S, init?: ApiInit): Promise<z.infer<S>>;
export async function api(path: string, schema: null, init?: ApiInit): Promise<undefined>;
export async function api(path: string, schema: z.ZodType | null, init: ApiInit = {}): Promise<unknown> {
  if (process.env.NEXT_PUBLIC_API_MOCK === "1") {
    const { mockApi } = await import("./mock-api");
    return mockApi(path, schema, init);
  }

  const headers = new Headers({ accept: "application/json" });
  if (init.body !== undefined) headers.set("content-type", "application/json");

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
      signal: init.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiFailure("network");
  }

  const text = await res.text();
  const json = text ? safeJson(text) : undefined;

  if (!res.ok) {
    const parsed = ApiError.safeParse(json);
    throw new ApiFailure(parsed.success ? parsed.data.error : "unknown", res.status);
  }
  if (schema === null || res.status === 204) return undefined;

  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiFailure("bad_message", res.status);
  return parsed.data;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Key under `Errors.*` in the message dictionaries. */
export function errorKey(e: unknown): FailureCode {
  return e instanceof ApiFailure ? e.code : "unknown";
}
