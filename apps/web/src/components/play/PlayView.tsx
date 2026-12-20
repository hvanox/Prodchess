"use client";

import { CreateLobbyResponse } from "@prod-chess/contracts";
import { DoorOpen, Search, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { api, errorKey, type FailureCode } from "@/lib/api";
import { lobbyPayload, normalizeCode, parsePlayParams, timeKey, type PlayChoice } from "@/lib/play/options";
import { useQueue } from "@/lib/play/hooks";
import { useSession } from "@/lib/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { GuestGate } from "./GuestGate";
import { Searching } from "./Searching";
import { Setup, ChoiceSummary } from "./Setup";
import styles from "./Play.module.css";

export function PlayView() {
  const t = useTranslations("Play");
  const te = useTranslations("Errors");
  const session = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const [choice, setChoice] = useState<PlayChoice>(() => parsePlayParams(params));
  const [rated, setRated] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<FailureCode | null>(null);
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);

  const signedIn = session.status === "user";
  const queue = useQueue(signedIn);
  const busy = queue.state.status !== "idle";

  // keep the choice in the URL so it can be shared and survives a reload
  useEffect(() => {
    const q = new URLSearchParams({ mode: choice.mode, tc: timeKey(choice.timeControl) });
    if (choice.mode === "ffa") q.set("n", String(choice.n));
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${q}`);
  }, [choice]);

  if (session.status === "guest") return <GuestGate />;

  const normalized = normalizeCode(code);
  const codeError = codeTouched && code.trim() !== "" && !normalized;

  async function createLobby() {
    setCreating(true);
    setCreateError(null);
    try {
      const res = await api("/lobbies", CreateLobbyResponse, { method: "POST", body: lobbyPayload(choice, rated) });
      router.push(`/lobby/${res.code}`);
    } catch (e) {
      setCreateError(errorKey(e));
      setCreating(false);
    }
  }

  return (
    <div className={`wrap ${styles.page}`}>
      <header className={styles.head}>
        <h1 className={styles.title}>{t("title")}</h1>
        <p className={styles.lead}>{t("lead")}</p>
      </header>

      <div className={styles.layout}>
        <Setup choice={choice} onChange={setChoice} disabled={busy || !signedIn} />

        <aside className={styles.side} aria-live="polite">
          {busy ? (
            <Searching state={queue.state} status={queue.status} onCancel={queue.leave} />
          ) : (
            <>
              <section className={`${styles.card} ${styles.findCard}`} aria-labelledby="find-title">
                <h2 id="find-title" className="visually-hidden">
                  {t("find")}
                </h2>
                <ChoiceSummary choice={choice} />
                <Button
                  className={styles.wide}
                  icon={<Search size={18} strokeWidth={2.4} aria-hidden />}
                  onClick={() => queue.join(choice)}
                  disabled={!signedIn}
                >
                  {t("find")}
                </Button>
                <p className={styles.hint}>
                  {queue.state.status === "idle" && queue.state.error ? te(queue.state.error) : t("findHint")}
                </p>
              </section>

              <section className={styles.card} aria-labelledby="private-title">
                <h2 id="private-title" className={styles.cardTitle}>
                  <Users size={18} strokeWidth={2.2} aria-hidden className={styles.cardIcon} />
                  {t("privateTitle")}
                </h2>
                <p className={styles.cardText}>{t("privateText")}</p>
                <label className={styles.toggle}>
                  <input type="checkbox" role="switch" checked={rated} onChange={(e) => setRated(e.target.checked)} />
                  <span className={styles.toggleTrack} aria-hidden />
                  <span>
                    <span className={styles.toggleLabel}>{t("rated")}</span>
                    <span className={styles.toggleHint}>{t("ratedHint")}</span>
                  </span>
                </label>
                <Button variant="dark" className={styles.wide} onClick={createLobby} disabled={!signedIn || creating}>
                  {t("createLobby")}
                </Button>
                {createError && (
                  <p className={styles.error} role="alert">
                    {te(createError)}
                  </p>
                )}

                <form
                  className={styles.codeForm}
                  onSubmit={(e) => {
                    e.preventDefault();
                    setCodeTouched(true);
                    if (normalized) router.push(`/lobby/${normalized}`);
                  }}
                  noValidate
                >
                  <label htmlFor="lobby-code" className={styles.codeLabel}>
                    {t("codeLabel")}
                  </label>
                  <div className={styles.codeRow}>
                    <input
                      id="lobby-code"
                      className={`${styles.codeInput} num`}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      onBlur={() => setCodeTouched(true)}
                      placeholder={t("codePlaceholder")}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      aria-invalid={codeError || undefined}
                      aria-describedby="lobby-code-msg"
                    />
                    <Button
                      variant="dark"
                      type="submit"
                      aria-label={t("join")}
                      title={t("join")}
                      icon={<DoorOpen size={18} strokeWidth={2.2} aria-hidden />}
                      className={styles.codeGo}
                      disabled={!signedIn || !normalized}
                    >
                      <span className="visually-hidden">{t("join")}</span>
                    </Button>
                  </div>
                  <p id="lobby-code-msg" className={`${styles.codeMsg} ${styles.error}`}>
                    {codeError ? t("codeInvalid") : null}
                  </p>
                </form>
              </section>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
