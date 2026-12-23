import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pong from "@prod-chess/contracts/fixtures/ws/s2c/pong.json";
import chat from "@prod-chess/contracts/fixtures/ws/s2c/game.chat.json";
import { backoffMs, createGameSocket, type SocketStatus } from "./socket";

class FakeWS {
  static instances: FakeWS[] = [];
  static OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeWS.instances.push(this);
  }
  send(s: string) {
    this.sent.push(s);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  recv(data: unknown) {
    this.onmessage?.({ data: typeof data === "string" ? data : JSON.stringify(data) });
  }
}

beforeEach(() => {
  FakeWS.instances = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

function setup() {
  const onMessage = vi.fn();
  const onOpen = vi.fn();
  const statuses: SocketStatus[] = [];
  const sock = createGameSocket({
    url: "ws://x/ws",
    onMessage,
    onOpen,
    onStatus: (s) => statuses.push(s),
    WebSocketImpl: FakeWS as unknown as typeof WebSocket,
    rand: () => 0.5,
  });
  return { sock, onMessage, onOpen, statuses, ws: () => FakeWS.instances.at(-1)! };
}

describe("createGameSocket", () => {
  it("queues messages until the socket opens", () => {
    const { sock, ws } = setup();
    sock.send({ t: "game.watch", d: { gameId: "g1" } });
    expect(ws().sent).toEqual([]);
    ws().open();
    expect(ws().sent.map((s) => JSON.parse(s).t)).toEqual(["game.watch"]);
  });

  it("drops malformed and unknown frames but keeps valid ones", () => {
    const { ws, onMessage } = setup();
    ws().open();
    ws().recv("not json");
    ws().recv({ t: "nope", d: {} });
    ws().recv({ t: "game.moved", d: { gameId: "g" } });
    ws().recv(chat);
    ws().recv(pong);
    expect(onMessage).toHaveBeenCalledTimes(1); // pong is handled inside the socket
    expect(onMessage.mock.calls[0][0].t).toBe("game.chat");
  });

  it("reconnects after a drop and calls onOpen again for re-subscription", () => {
    const { ws, onOpen, statuses } = setup();
    ws().open();
    ws().close();
    expect(statuses.at(-1)).toBe("reconnecting");
    expect(FakeWS.instances).toHaveLength(1);
    vi.advanceTimersByTime(backoffMs(0, () => 0.5));
    expect(FakeWS.instances).toHaveLength(2);
    ws().open();
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toBe("open");
  });

  it("does not reconnect after close()", () => {
    const { sock, ws, statuses } = setup();
    ws().open();
    sock.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeWS.instances).toHaveLength(1);
    expect(statuses.at(-1)).toBe("closed");
  });

  it("pings every 20 s while open", () => {
    const { ws } = setup();
    ws().open();
    vi.advanceTimersByTime(20_000);
    expect(ws().sent.map((s) => JSON.parse(s).t)).toContain("ping");
  });
});

describe("a connection that died without closing", () => {
  it("dials again when a ping goes unanswered", () => {
    const { ws, onOpen } = setup();
    ws().open();
    vi.advanceTimersByTime(20_000);
    ws().recv(pong);
    vi.advanceTimersByTime(20_000);
    expect(FakeWS.instances).toHaveLength(1); // the first ping was answered
    vi.advanceTimersByTime(20_001);
    expect(FakeWS.instances).toHaveLength(2);
    ws().open();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("dials at once when the browser is back online, instead of waiting out the backoff", () => {
    const { sock, ws } = setup();
    ws().open();
    ws().close();
    window.dispatchEvent(new Event("online"));
    vi.advanceTimersByTime(0);
    expect(FakeWS.instances).toHaveLength(2);
    sock.close();
    window.dispatchEvent(new Event("online"));
    vi.advanceTimersByTime(60_000);
    expect(FakeWS.instances).toHaveLength(2);
  });
});

describe("backoffMs", () => {
  it("grows and is capped at 8 s", () => {
    const r = () => 0.5;
    expect(backoffMs(0, r)).toBeLessThan(backoffMs(3, r));
    expect(backoffMs(20, r)).toBeLessThanOrEqual(8000);
    expect(backoffMs(0, r)).toBeGreaterThanOrEqual(250);
  });
});
