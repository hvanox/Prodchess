// Package ws serves the single multiplexed WebSocket at /ws (contract: packages/contracts/src/ws.ts).
package ws

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"

	"github.com/prod-chess/server/internal/contracts"
)

const (
	maxMessageBytes = 16 << 10 // 16 KiB
	sendBuffer      = 64
	writeTimeout    = 5 * time.Second
)

// CodeError is returned by handlers to reply with error{code}.
type CodeError contracts.ErrorCode

func (e CodeError) Error() string { return string(e) }

// HandlerFunc handles one message type; d is the raw "d" payload.
type HandlerFunc func(c *Conn, d json.RawMessage) error

// Hub routes incoming frames by their "t" field.
type Hub struct {
	mu       sync.RWMutex
	handlers map[string]HandlerFunc
	// OriginPatterns are host patterns allowed for cross-origin upgrades (e.g. "localhost:3000").
	OriginPatterns []string
	// Auth resolves the socket's user from the upgrade request (session cookie); nil result
	// or nil Auth means an anonymous socket (spectating only).
	Auth func(*http.Request) *contracts.User
}

func NewHub() *Hub {
	h := &Hub{handlers: map[string]HandlerFunc{}}
	h.Register("ping", func(c *Conn, _ json.RawMessage) error { return c.Send("pong", contracts.Empty{}) })
	return h
}

// Register sets the handler for message type t. Not safe to call after serving starts for the same t.
func (h *Hub) Register(t string, fn HandlerFunc) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.handlers[t] = fn
}

func (h *Hub) handler(t string) (HandlerFunc, bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	fn, ok := h.handlers[t]
	return fn, ok
}

// Conn is one client socket. Send is safe for concurrent use.
type Conn struct {
	user *contracts.User
	ctx  context.Context
	out  chan []byte
	once sync.Once
	done chan struct{}
}

type outbound struct {
	T   string  `json:"t"`
	D   any     `json:"d"`
	RID *string `json:"rid,omitempty"`
}

// User is the authenticated user, or nil for an anonymous socket.
func (c *Conn) User() *contracts.User { return c.user }

// Context is cancelled when the socket closes.
func (c *Conn) Context() context.Context { return c.ctx }

// Send queues a frame. A client too slow to drain its buffer is disconnected.
func (c *Conn) Send(t string, d any) error { return c.send(outbound{T: t, D: d}) }

func (c *Conn) sendError(code contracts.ErrorCode, rid *string) {
	_ = c.send(outbound{T: "error", D: contracts.ErrorMsg{Code: code}, RID: rid})
}

func (c *Conn) send(m outbound) error {
	b, err := json.Marshal(m)
	if err != nil {
		return err
	}
	select {
	case c.out <- b:
		return nil
	case <-c.done:
		return errors.New("ws: connection closed")
	default:
		c.close()
		return errors.New("ws: send buffer full")
	}
}

func (c *Conn) close() { c.once.Do(func() { close(c.done) }) }

// Handler upgrades HTTP requests to WebSocket and serves them with h.
func Handler(h *Hub) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: h.OriginPatterns})
		if err != nil {
			return // Accept already wrote the HTTP error
		}
		ws.SetReadLimit(maxMessageBytes)
		ctx, cancel := context.WithCancel(r.Context())
		defer cancel()
		c := &Conn{ctx: ctx, out: make(chan []byte, sendBuffer), done: make(chan struct{})}
		if h.Auth != nil {
			c.user = h.Auth(r)
		}
		go c.writeLoop(ws, cancel)
		h.readLoop(ctx, ws, c)
		c.close()
		ws.CloseNow()
	})
}

func (c *Conn) writeLoop(ws *websocket.Conn, cancel context.CancelFunc) {
	defer cancel()
	for {
		select {
		case b := <-c.out:
			wctx, wcancel := context.WithTimeout(c.ctx, writeTimeout)
			err := ws.Write(wctx, websocket.MessageText, b)
			wcancel()
			if err != nil {
				c.close()
				return
			}
		case <-c.done:
			ws.Close(websocket.StatusPolicyViolation, "closing")
			return
		case <-c.ctx.Done():
			return
		}
	}
}

func (h *Hub) readLoop(ctx context.Context, ws *websocket.Conn, c *Conn) {
	for {
		typ, data, err := ws.Read(ctx)
		if err != nil {
			return
		}
		if typ != websocket.MessageText {
			c.sendError("bad_message", nil)
			continue
		}
		var env contracts.Envelope
		dec := json.NewDecoder(bytes.NewReader(data))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&env); err != nil || env.T == "" {
			c.sendError("bad_message", env.RID)
			continue
		}
		fn, ok := h.handler(env.T)
		if !ok {
			c.sendError("bad_message", env.RID)
			continue
		}
		if err := fn(c, env.D); err != nil {
			var ce CodeError
			if errors.As(err, &ce) {
				c.sendError(contracts.ErrorCode(ce), env.RID)
				continue
			}
			slog.Error("ws handler failed", "t", env.T, "err", err)
			c.sendError("internal", env.RID)
		}
	}
}
