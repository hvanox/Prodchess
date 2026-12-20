"use client";

import type { ClientMessage } from "@prod-chess/contracts";
import type { IncomingMessage as ServerMessage } from "./incoming";
import { useCallback, useEffect, useRef, useState } from "react";
import { createGameSocket, defaultSocketUrl, type GameSocket, type SocketStatus } from "./socket";

type Handlers = {
  onMessage: (m: ServerMessage) => void;
  /** every (re)open: re-subscribe here */
  onOpen?: () => void;
  /** last word before the socket closes on unmount (e.g. queue.leave) */
  onBeforeClose?: (send: (m: ClientMessage) => void) => void;
};

/** The real /ws, or the fixture mock when NEXT_PUBLIC_API_MOCK=1. */
export async function openSocket(
  opts: Pick<Handlers, "onMessage" | "onOpen"> & { onStatus: (s: SocketStatus) => void },
): Promise<GameSocket> {
  if (process.env.NEXT_PUBLIC_API_MOCK === "1") {
    const { createMockGameSocket } = await import("./mock-server");
    return createMockGameSocket(opts);
  }
  return createGameSocket({ url: defaultSocketUrl(), ...opts });
}

/**
 * One socket for the component's lifetime (while `enabled`). Handlers may change every render;
 * the latest ones are always called. `send` before the socket exists is dropped: re-send in onOpen.
 */
export function useSocket(handlers: Handlers, enabled = true) {
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const sock = useRef<GameSocket | null>(null);
  const h = useRef(handlers);
  useEffect(() => {
    h.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void openSocket({
      onMessage: (m) => h.current.onMessage(m),
      onOpen: () => h.current.onOpen?.(),
      onStatus: (s) => !cancelled && setStatus(s),
    }).then((s) => {
      if (cancelled) s.close();
      else sock.current = s;
    });
    return () => {
      cancelled = true;
      const s = sock.current;
      if (s) h.current.onBeforeClose?.((m) => s.send(m));
      s?.close();
      sock.current = null;
    };
  }, [enabled]);

  const send = useCallback((m: ClientMessage) => sock.current?.send(m), []);
  return { status, send };
}
