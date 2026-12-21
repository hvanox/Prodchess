"use client";

import { User } from "@prod-chess/contracts";
import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { Link, useRouter } from "@/i18n/navigation";
import { api, errorKey, type FailureCode } from "@/lib/api";
import { validateAuth, type AuthField, type AuthMode, type FieldError } from "@/lib/auth-validate";
import { readNext, withNext } from "@/lib/next-path";
import { useSession } from "@/lib/session/SessionProvider";
import styles from "./Auth.module.css";

/** Server codes that belong to one field rather than the whole form. */
const FIELD_OF: Partial<Record<FailureCode, AuthField>> = {
  username_taken: "username",
  invalid_username: "username",
  weak_password: "password",
};

const noSubscribe = () => () => {};

export function AuthForm({ mode }: { mode: AuthMode }) {
  const t = useTranslations("Auth");
  const te = useTranslations("Errors");
  const router = useRouter();
  const { setUser } = useSession();
  const id = useId();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AuthField, FieldError | FailureCode>>>({});
  const [formError, setFormError] = useState<FailureCode | null>(null);
  // The page that sent the person here (an invite link), kept across login ⇄ register.
  const next = useSyncExternalStore(noSubscribe, readNext, () => "/");

  const message = (code: FieldError | FailureCode) => (code === "required" ? t("required") : te(code));

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    const data = new FormData(e.currentTarget);
    const values = { username: String(data.get("username") ?? "").trim(), password: String(data.get("password") ?? "") };
    const errors = validateAuth(values, mode);
    setFormError(null);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      const first = errors.username ? "username" : "password";
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const user = await api(`/auth/${mode}`, User, { method: "POST", body: values });
      setUser(user);
      router.replace(readNext());
    } catch (err) {
      const code = errorKey(err);
      const field = FIELD_OF[code];
      if (field) setFieldErrors({ [field]: code });
      else setFormError(code);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const field = (name: AuthField, label: string, hint: string, input: React.InputHTMLAttributes<HTMLInputElement>) => {
    const err = fieldErrors[name];
    const inputId = `${id}-${name}`;
    return (
      <div className={styles.field} data-invalid={err ? "" : undefined}>
        <label htmlFor={inputId} className={styles.label}>
          {label}
        </label>
        <div className={styles.control}>
          <input
            id={inputId}
            name={name}
            className={styles.input}
            aria-invalid={err ? true : undefined}
            aria-describedby={`${inputId}-msg`}
            onChange={() => err && setFieldErrors((f) => ({ ...f, [name]: undefined }))}
            {...input}
          />
          {name === "password" && (
            <button
              type="button"
              className={styles.reveal}
              aria-label={showPassword ? t("hidePassword") : t("showPassword")}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          )}
        </div>
        <p id={`${inputId}-msg`} className={err ? styles.error : styles.hint}>
          {err ? message(err) : hint}
        </p>
      </div>
    );
  };

  const isLogin = mode === "login";
  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate aria-busy={pending || undefined}>
      {field("username", t("username"), isLogin ? " " : t("usernameHint"), {
        type: "text",
        autoComplete: "username",
        autoCapitalize: "none",
        spellCheck: false,
        maxLength: 40,
        required: true,
      })}
      {field("password", t("password"), isLogin ? " " : t("passwordHint"), {
        type: showPassword ? "text" : "password",
        autoComplete: isLogin ? "current-password" : "new-password",
        required: true,
      })}
      <div className={styles.alertSlot} role="alert">
        {formError && te(formError)}
      </div>
      <Button type="submit" disabled={pending} className={styles.submit}>
        {pending ? t("pending") : isLogin ? t("submitLogin") : t("submitRegister")}
      </Button>
      <p className={styles.switch}>
        {isLogin ? t("noAccount") : t("haveAccount")}{" "}
        <Link href={withNext(isLogin ? "/register" : "/login", next)}>{isLogin ? t("toRegister") : t("toLogin")}</Link>
      </p>
    </form>
  );
}
