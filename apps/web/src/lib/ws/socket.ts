import type { ClientMessage } from "@prod-chess/contracts";
import { ServerMessage as IncomingMessage } from "@prod-chess/contracts";

export type SocketStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface GameSocket {
  send(m: ClientMessage): void;
  close(): void;
}

export type SocketOptions = {
  url: string;
  onMessage(m: IncomingMessage): void;
  onStatus?(s: SocketStatus): void;
  /** called on every (re)open — re-subscribe here; the server answers with a fresh snapshot */
  onOpen?(): void;
  WebSocketImpl?: typeof WebSocket;
  rand?: () => number;
};

const PING_MS = 20_000;
const MAX_BACKOFF = 8000;

/** 500 ms doubling to 8 s, ±50% jitter so a server restart is not hit by every tab at once. */
export function backoffMs(attempt: number, rand: () => number = Math.random): number {
  const base = Math.min(MAX_BACKOFF, 500 * 2 ** attempt);
  return Math.round(Math.min(MAX_BACKOFF, base * (0.5 + rand())));
}

/** Same-origin /ws (proxied to the Go server). */
export function defaultSocketUrl(): string {
  const { protocol, host } = window.location;
  return `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`;
}

export function createGameSocket(opts: SocketOptions): GameSocket {
  const Impl = opts.WebSocketImpl ?? WebSocket;
  const rand = opts.rand ?? Math.random;
  let ws: WebSocket | null = null;
  let attempt = 0;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  const queue: string[] = [];

  const status = (s: SocketStatus) => opts.onStatus?.(s);

  function connect() {
    status(attempt === 0 ? "connecting" : "reconnecting");
    const sock = new Impl(opts.url);
    ws = sock;
    sock.onopen = () => {
      attempt = 0;
      status("open");
      opts.onOpen?.();
      while (queue.length && sock.readyState === 1) sock.send(queue.shift()!);
      ping = setInterval(() => sock.readyState === 1 && sock.send(JSON.stringify({ t: "ping", d: {} })), PING_MS);
    };
    sock.onmessage = (e: MessageEvent | { data: string }) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(e.data));
      } catch {
        return;
      }
      const parsed = IncomingMessage.safeParse(raw);
      if (!parsed.success) {
        if (process.env.NODE_ENV !== "production") console.warn("ws: dropped frame", raw);
        return;
      }
      if (parsed.data.t !== "pong") opts.onMessage(parsed.data);
    };
    sock.onclose = () => {
      if (ping) clearInterval(ping);
      ping = null;
      if (closed) return status("closed");
      status("reconnecting");
      retry = setTimeout(connect, backoffMs(attempt++, rand));
    };
    sock.onerror = () => {
      /* onclose follows */
    };
  }

  connect();

  return {
    send(m) {
      const s = JSON.stringify(m);
      if (ws && ws.readyState === 1) ws.send(s);
      else queue.push(s);
    },
    close() {
      closed = true;
      if (retry) clearTimeout(retry);
      if (ping) clearInterval(ping);
      ws?.close();
      status("closed");
    },
  };
}
