import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@prod-chess/contracts";
import ru from "../../messages/ru.json";
import en from "../../messages/en.json";
import { isLocale, LOCALES } from "./locales";

type Tree = { [k: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [kk, vv] of flatten(v, key)) out.set(kk, vv);
  }
  return out;
}

const dicts = { ru: flatten(ru as Tree), en: flatten(en as Tree) };

describe("messages parity", () => {
  it("ru and en have exactly the same keys", () => {
    const ruKeys = [...dicts.ru.keys()].sort();
    const enKeys = [...dicts.en.keys()].sort();
    expect(enKeys.filter((k) => !dicts.ru.has(k))).toEqual([]);
    expect(ruKeys.filter((k) => !dicts.en.has(k))).toEqual([]);
  });

  it.each(LOCALES)("%s translates every contract error code", (locale) => {
    for (const code of ERROR_CODES) {
      expect(dicts[locale].get(`Errors.${code}`), `Errors.${code}`).toBeTruthy();
    }
  });

  it.each(LOCALES)("%s has no empty strings", (locale) => {
    for (const [k, v] of dicts[locale]) expect(v.trim(), k).not.toBe("");
  });

  it("recognises only supported locales", () => {
    expect(isLocale("ru")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("de")).toBe(false);
    expect(isLocale("favicon.ico")).toBe(false);
  });
});
