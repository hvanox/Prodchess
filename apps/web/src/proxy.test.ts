import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/middleware", () => ({ default: () => () => undefined }));

const { config } = await import("./proxy");

const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

describe("proxy matcher", () => {
  it.each(["/api/v1/health", "/api", "/ws", "/_next/static/chunk.js", "/favicon.ico", "/lotti.svg"])(
    "leaves %s alone",
    (path) => expect(matches(path)).toBe(false),
  );
  it.each(["/", "/ru", "/en/play", "/ru/players", "/wsx"])("handles %s", (path) =>
    expect(matches(path)).toBe(true),
  );
});
