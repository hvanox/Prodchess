import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import ru from "../../messages/ru.json";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { LOCALES } from "@/i18n/locales";
import { PUBLIC_PAGES } from "./seo";

describe("search engines", () => {
  it("lists every public page in every language, each pointing at its translations", () => {
    const map = sitemap();
    expect(map).toHaveLength(Object.keys(PUBLIC_PAGES).length * LOCALES.length);
    expect(new Set(map.map((e) => e.url)).size).toBe(map.length);
    const play = map.find((e) => e.url.endsWith("/en/play"))!;
    expect(Object.keys(play.alternates!.languages!).sort()).toEqual(["en", "ru", "x-default"]);
    expect(robots().sitemap).toMatch(/\/sitemap\.xml$/);
  });

  it.each([["ru", ru.Meta], ["en", en.Meta]] as const)("%s titles and descriptions fit a search result", (locale, meta) => {
    const pages = [{ title: meta.title, description: meta.description }, meta.play, meta.players, meta.live, meta.rating];
    for (const p of pages) {
      expect(p.title.length, p.title).toBeLessThanOrEqual(65);
      expect(p.description.length, p.description).toBeGreaterThanOrEqual(70);
      expect(p.description.length, p.description).toBeLessThanOrEqual(165);
    }
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    expect(existsSync(join(import.meta.dirname, "../../public/og", `${locale}.png`))).toBe(true);
  });
});
