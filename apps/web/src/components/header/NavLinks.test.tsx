import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import ru from "../../../messages/ru.json";

let pathname = "/live";
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { NavLinks } = await import("./NavLinks");

function renderNav() {
  return render(
    <NextIntlClientProvider locale="ru" messages={ru}>
      <NavLinks />
    </NextIntlClientProvider>,
  );
}

describe("NavLinks", () => {
  it("lists the four sections in spec order", () => {
    renderNav();
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["Играть", "Игроки", "Сейчас", "Рейтинг"]);
  });

  it("marks only the current section", () => {
    pathname = "/live";
    renderNav();
    expect(screen.getByRole("link", { name: "Сейчас" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Играть" })).not.toHaveAttribute("aria-current");
  });

  it("keeps a section active on nested pages", () => {
    pathname = "/rating/ffa";
    renderNav();
    expect(screen.getByRole("link", { name: "Рейтинг" })).toHaveAttribute("aria-current", "page");
  });
});
