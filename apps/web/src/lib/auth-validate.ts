import type { ErrorCode } from "@prod-chess/contracts";

export type AuthMode = "login" | "register";
export type AuthField = "username" | "password";
export type FieldError = Extract<ErrorCode, "invalid_username" | "weak_password"> | "required";

/** Same rules as the server (contracts/api.ts): username ^[a-zA-Z0-9_]{3,20}$, password ≥ 8. */
export const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
export const PASSWORD_MIN = 8;

export function validateAuth(
  values: { username: string; password: string },
  mode: AuthMode,
): Partial<Record<AuthField, FieldError>> {
  const out: Partial<Record<AuthField, FieldError>> = {};
  const username = values.username.trim();
  if (!username) out.username = "required";
  else if (mode === "register" && !USERNAME_RE.test(username)) out.username = "invalid_username";
  if (!values.password) out.password = "required";
  else if (mode === "register" && values.password.length < PASSWORD_MIN) out.password = "weak_password";
  return out;
}
