"use client";

import type { LobbyState } from "@prod-chess/contracts";
import { ArrowLeft, Check, Copy, Crown, Link2, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { GuestGate } from "@/components/play/GuestGate";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useLobby } from "@/lib/play/hooks";
import { normalizeCode, timeKey } from "@/lib/play/options";
import { canStart, filled, isFull } from "@/lib/play/state";
import { CLASSIC_COLORS, PLAYER_COLORS, seatChipStyle, seatTextColor } from "@/lib/players";
import { useSession } from "@/lib/session/SessionProvider";
import styles from "./Lobby.module.css";

const isTeam = (l: LobbyState) => l.mode === "2v2" || l.mode === "4v4";

export function LobbyView() {
  const params = useParams<{ code: string }>();
  const code = normalizeCode(params.code ?? "") ?? "";
  const session = useSession();
  const signedIn = session.status === "user";
  const { view, status, seat, start } = useLobby(code, signedIn && code !== "");
  const t = useTranslations("Lobby");

  if (session.status === "guest") return <GuestGate />;
  if (!code || (!view.lobby && view.error === "lobby_not_found")) {
    return <Gone title={t("notFoundTitle")} text={t("notFoundText")} />;
  }
  if (!view.lobby && view.error === "lobby_full") return <Gone title={t("fullTitle")} text={t("fullText")} />;
  if (!view.lobby || !session.user) {
    return (
      <p className={`wrap ${styles.loading}`} role="status">
        {t("loading")}
      </p>
    );
  }
  return <Room lobby={view.lobby} meId={session.user.id} error={view.error} online={status === "open"} matched={!!view.matched} onSeat={seat} onStart={start} />;
}

function Gone({ title, text }: { title: string; text: string }) {
  const t = useTranslations("Lobby");
  return (
    <section className={`wrap ${styles.gone}`} aria-labelledby="gone-title">
      <h1 id="gone-title" className={styles.title}>
        {title}
      </h1>
      <p className={styles.lead}>{text}</p>
      <ButtonLink href="/play" variant="dark" icon={<ArrowLeft size={18} strokeWidth={2.2} aria-hidden />}>
        {t("back")}
      </ButtonLink>
    </section>
  );
}

function Room({
  lobby,
  meId,
  error,
  online,
  matched,
  onSeat,
  onStart,
}: {
  lobby: LobbyState;
  meId: string;
  error: string | null;
  online: boolean;
  matched: boolean;
  onSeat: (seat: number, team?: number) => void;
  onStart: () => void;
}) {
  const t = useTranslations("Lobby");
  const tm = useTranslations("Modes");
  const tp = useTranslations("Play");
  const te = useTranslations("Errors");
  const host = lobby.hostId === meId;
  const team = isTeam(lobby);
  const colors = lobby.mode === "1v1" ? CLASSIC_COLORS : PLAYER_COLORS;
  const ready = isFull(lobby);

  const seatTile = (s: LobbyState["seats"][number]) => {
    const color = colors[s.seat % colors.length];
    const chip = (
      <span
        className={`${styles.seatNo} num`}
        // A free seat shows its colour as an outline, with the number at full contrast.
        style={s.user ? seatChipStyle(color) : { boxShadow: `inset 0 0 0 2px ${color}`, color: seatTextColor(color) }}
        aria-hidden
      >
        {s.seat + 1}
      </span>
    );
    if (!s.user) {
      return (
        <li key={s.seat}>
          <button
            type="button"
            className={`${styles.seat} ${styles.free}`}
            onClick={() => onSeat(s.seat, team ? s.seat % 2 : undefined)}
            aria-label={t("sitAt", { n: s.seat + 1 })}
            disabled={matched}
          >
            {chip}
            <span className={styles.freeText}>{t("seatFree")}</span>
            <span className={styles.sit}>{t("sitHere")}</span>
          </button>
        </li>
      );
    }
    const me = s.user.id === meId;
    return (
      <li key={s.seat}>
        <div className={styles.seat} data-me={me || undefined}>
          {chip}
          <Avatar username={s.user.username} size={32} />
          <span className={styles.name}>{s.user.username}</span>
          <span className={styles.tags}>
            {me && <span className={styles.you}>{t("you")}</span>}
            {s.user.id === lobby.hostId && (
              <span className={styles.hostTag}>
                <Crown size={14} strokeWidth={2.4} aria-hidden />
                {t("host")}
              </span>
            )}
          </span>
        </div>
      </li>
    );
  };

  const groups = team
    ? [0, 1].map((k) => ({ key: k, title: t("team", { n: k + 1 }), seats: lobby.seats.filter((s) => s.seat % 2 === k) }))
    : [{ key: 0, title: null, seats: lobby.seats }];

  return (
    <div className={`wrap ${styles.page}`}>
      <header className={styles.head}>
        <h1 className={styles.title}>{t("title")}</h1>
        <p className={`${styles.meta} num`}>
          <span className={styles.metaMode}>{tm(lobby.mode)}</span>
          <span>{tp("seats", { count: lobby.n })}</span>
          <span>{timeKey(lobby.timeControl)}</span>
          <span className={styles.badge} data-rated={lobby.rated || undefined}>
            {lobby.rated ? t("rated") : t("casual")}
          </span>
        </p>
      </header>

      <div className={styles.layout}>
        <section aria-labelledby="seats-title">
          <h2 id="seats-title" className={styles.sectionTitle}>
            {t("seatsTitle")}
            <span className={`${styles.count} num`}>{t("filled", { filled: filled(lobby), total: lobby.n })}</span>
          </h2>
          <div className={styles.groups} data-team={team || undefined}>
            {groups.map((g) => (
              <div key={g.key} className={styles.group}>
                {g.title && <h3 className={styles.groupTitle}>{g.title}</h3>}
                <ol className={styles.seats} data-wide={!team && lobby.n > 2 ? "" : undefined}>
                  {g.seats.map(seatTile)}
                </ol>
              </div>
            ))}
          </div>
          {error && (
            <p className={styles.error} role="alert">
              {te(error)}
            </p>
          )}
        </section>

        <aside className={styles.side}>
          <CodeCard code={lobby.code} />
          <section className={styles.card} aria-live="polite">
            {matched ? (
              <p className={styles.status}>{t("starting")}</p>
            ) : host ? (
              <>
                <Button
                  className={styles.wide}
                  icon={<Play size={18} strokeWidth={2.4} aria-hidden />}
                  onClick={onStart}
                  disabled={!canStart(lobby, meId) || !online}
                >
                  {t("start")}
                </Button>
                <p className={styles.hint}>{!online ? t("offlineHint") : ready ? t("readyHint") : t("startHint")}</p>
              </>
            ) : (
              <p className={styles.status}>{t("waitHost")}</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function CodeCard({ code }: { code: string }) {
  const t = useTranslations("Lobby");
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = (what: "link" | "code") => {
    const text = what === "code" ? code : window.location.href;
    // A refused or missing clipboard (no permission, insecure page) says so, instead of silently doing nothing.
    const done = () => {
      setFailed(false);
      setCopied(what);
    };
    const fail = () => {
      setCopied(null);
      setFailed(true);
    };
    if (!navigator.clipboard) return fail();
    navigator.clipboard.writeText(text).then(done, fail);
  };

  return (
    <section className={styles.card} aria-labelledby="code-title">
      <h2 id="code-title" className={styles.codeLabel}>
        {t("codeLabel")}
      </h2>
      <p className={`${styles.code} num`}>{code}</p>
      <div className={styles.copyRow}>
        <Button
          variant="dark"
          onClick={() => copy("link")}
          icon={copied === "link" ? <Check size={18} strokeWidth={2.4} aria-hidden /> : <Link2 size={18} strokeWidth={2.2} aria-hidden />}
        >
          {copied === "link" ? t("copied") : t("copyLink")}
        </Button>
        <Button
          variant="dark"
          onClick={() => copy("code")}
          icon={copied === "code" ? <Check size={18} strokeWidth={2.4} aria-hidden /> : <Copy size={18} strokeWidth={2.2} aria-hidden />}
        >
          {copied === "code" ? t("copied") : t("copyCode")}
        </Button>
      </div>
      <p className={`${styles.hint} ${styles.copyNote}`} role="status">
        {failed ? t("copyFailed") : null}
      </p>
    </section>
  );
}
