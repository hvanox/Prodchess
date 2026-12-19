import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ru from "../../../messages/ru.json";
import { ApiFailure } from "@/lib/api";

const replace = vi.fn();
const setUser = vi.fn();
const apiMock = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/session/SessionProvider", () => ({ useSession: () => ({ status: "guest", user: null, setUser }) }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: (...a: unknown[]) => apiMock(...a) }));

const { AuthForm } = await import("./AuthForm");

const user = { id: "u9", username: "newbie", createdAt: "2026-12-20T10:00:00Z" };

function setup(mode: "login" | "register") {
  render(
    <NextIntlClientProvider locale="ru" messages={ru}>
      <AuthForm mode={mode} />
    </NextIntlClientProvider>,
  );
  const fill = (u: string, p: string) => {
    fireEvent.change(screen.getByLabelText("Имя игрока"), { target: { value: u } });
    fireEvent.change(screen.getByLabelText("Пароль"), { target: { value: p } });
  };
  const submit = () => fireEvent.click(screen.getByRole("button", { name: mode === "login" ? "Войти" : "Создать аккаунт" }));
  return { fill, submit };
}

beforeEach(() => {
  replace.mockReset();
  setUser.mockReset();
  apiMock.mockReset();
});

describe("AuthForm", () => {
  it("shows field errors without calling the server", async () => {
    const { fill, submit } = setup("register");
    fill("ab", "123");
    submit();
    expect(await screen.findByText(ru.Errors.invalid_username)).toBeInTheDocument();
    expect(screen.getByText(ru.Errors.weak_password)).toBeInTheDocument();
    expect(screen.getByLabelText("Имя игрока")).toHaveAttribute("aria-invalid", "true");
    expect(apiMock).not.toHaveBeenCalled();
  });

  it("puts username_taken under the username field", async () => {
    apiMock.mockRejectedValueOnce(new ApiFailure("username_taken", 409));
    const { fill, submit } = setup("register");
    fill("hqyoto", "12345678");
    submit();
    const msg = await screen.findByText(ru.Errors.username_taken);
    expect(screen.getByLabelText("Имя игрока")).toHaveAccessibleDescription(expect.stringContaining(msg.textContent!));
  });

  it("shows bad_credentials as a form-level alert", async () => {
    apiMock.mockRejectedValueOnce(new ApiFailure("bad_credentials", 401));
    const { fill, submit } = setup("login");
    fill("hqyoto", "wrongpass");
    submit();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(ru.Errors.bad_credentials));
  });

  it("shows the offline message when the server is unreachable", async () => {
    apiMock.mockRejectedValueOnce(new ApiFailure("network"));
    const { fill, submit } = setup("login");
    fill("hqyoto", "12345678");
    submit();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(ru.Errors.network));
  });

  it("blocks a second submit while the request is in flight", async () => {
    let resolve!: (u: typeof user) => void;
    apiMock.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { fill, submit } = setup("login");
    fill("newbie", "12345678");
    submit();
    const button = screen.getByRole("button", { name: /Секунду|Войти/ });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest("form")!);
    expect(apiMock).toHaveBeenCalledTimes(1);
    resolve(user);
    await waitFor(() => expect(setUser).toHaveBeenCalledWith(user));
  });

  it("signs in and goes home on success", async () => {
    apiMock.mockResolvedValueOnce(user);
    const { fill, submit } = setup("register");
    fill("newbie", "12345678");
    submit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(apiMock).toHaveBeenCalledWith(
      "/auth/register",
      expect.anything(),
      expect.objectContaining({ method: "POST", body: { username: "newbie", password: "12345678" } }),
    );
    expect(setUser).toHaveBeenCalledWith(user);
  });
});
