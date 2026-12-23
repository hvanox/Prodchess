import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { useApi } from "./useApi";

const Name = z.object({ name: z.string() });
afterEach(() => vi.unstubAllGlobals());

it("never shows the previous path's data under a new path", async () => {
  const pending = new Map<string, (r: Response) => void>();
  vi.stubGlobal("fetch", (url: string) => new Promise<Response>((res) => pending.set(url, res)));
  const answer = (path: string, name: string) => act(async () => pending.get(`/api/v1${path}`)!(new Response(JSON.stringify({ name }))));

  const { result, rerender } = renderHook(({ path }) => useApi(path, Name), { initialProps: { path: "/a" } });
  await answer("/a", "A");
  await waitFor(() => expect(result.current.data).toEqual({ name: "A" }));
  rerender({ path: "/b" });
  expect(result.current).toMatchObject({ status: "loading", data: null });
  await answer("/b", "B");
  await waitFor(() => expect(result.current.data).toEqual({ name: "B" }));
});
