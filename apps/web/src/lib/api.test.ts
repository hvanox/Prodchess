import { afterEach, describe, expect, it, vi } from "vitest";
import { User } from "@prod-chess/contracts";
import { api, ApiFailure, errorKey } from "./api";

const user = { id: "u0", username: "hqyoto", createdAt: "2026-12-01T10:00:00Z" };

function respond(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("api()", () => {
  it("parses a 2xx body with the contract schema", async () => {
    respond(200, user);
    await expect(api("/me", User)).resolves.toEqual(user);
    expect(fetch).toHaveBeenCalledWith("/api/v1/me", expect.objectContaining({ credentials: "same-origin" }));
  });

  it("sends JSON bodies for POST", async () => {
    respond(201, user);
    await api("/auth/register", User, { method: "POST", body: { username: "hqyoto", password: "12345678" } });
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ username: "hqyoto", password: "12345678" }));
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("turns a contract error body into ApiFailure with its code", async () => {
    respond(409, { error: "username_taken" });
    const err = await api("/auth/register", User, { method: "POST", body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect(err.code).toBe("username_taken");
    expect(err.status).toBe(409);
  });

  it("maps a non-contract error body (e.g. proxy 502) to unknown", async () => {
    respond(502, "Bad Gateway");
    const err = await api("/me", User).catch((e) => e);
    expect(err.code).toBe("unknown");
    expect(err.status).toBe(502);
  });

  it("maps a network failure to network", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const err = await api("/me", User).catch((e) => e);
    expect(err.code).toBe("network");
  });

  it("rejects a 2xx body that breaks the contract as bad_message", async () => {
    respond(200, { id: "u0" });
    const err = await api("/me", User).catch((e) => e);
    expect(err.code).toBe("bad_message");
  });

  it("returns undefined for 204", async () => {
    respond(204, undefined);
    await expect(api("/auth/logout", null, { method: "POST" })).resolves.toBeUndefined();
  });
});

describe("errorKey()", () => {
  it("gives the Errors.* message key for any failure", () => {
    expect(errorKey(new ApiFailure("bad_credentials", 401))).toBe("bad_credentials");
    expect(errorKey(new Error("boom"))).toBe("unknown");
  });
});
