package ws

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/prod-chess/server/internal/contracts"
)

func dial(t *testing.T, h *Hub) (*websocket.Conn, context.Context) {
	t.Helper()
	srv := httptest.NewServer(Handler(h))
	t.Cleanup(srv.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(cancel)
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.CloseNow() })
	return c, ctx
}

func roundTrip(t *testing.T, ctx context.Context, c *websocket.Conn, send string) string {
	t.Helper()
	if err := c.Write(ctx, websocket.MessageText, []byte(send)); err != nil {
		t.Fatal(err)
	}
	_, got, err := c.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return string(got)
}

func TestWSPingPong(t *testing.T) {
	c, ctx := dial(t, NewHub())
	if got := roundTrip(t, ctx, c, `{"t":"ping","d":{}}`); got != `{"t":"pong","d":{}}` {
		t.Fatalf("got %s", got)
	}
}

func TestWSRejectsUnknownType(t *testing.T) {
	c, ctx := dial(t, NewHub())
	for _, bad := range []string{`{"t":"nope","d":{}}`, `not json`, `{"t":"ping","d":{},"zzz":1}`} {
		if got := roundTrip(t, ctx, c, bad); got != `{"t":"error","d":{"code":"bad_message"}}` {
			t.Fatalf("%s → %s", bad, got)
		}
	}
	// connection must survive bad frames
	if got := roundTrip(t, ctx, c, `{"t":"ping","d":{}}`); got != `{"t":"pong","d":{}}` {
		t.Fatalf("after bad frames got %s", got)
	}
}

func TestWSEchoesRidOnError(t *testing.T) {
	c, ctx := dial(t, NewHub())
	got := roundTrip(t, ctx, c, `{"t":"nope","d":{},"rid":"r7"}`)
	if got != `{"t":"error","d":{"code":"bad_message"},"rid":"r7"}` {
		t.Fatalf("got %s", got)
	}
}

func TestWSHandlerErrorCode(t *testing.T) {
	h := NewHub()
	h.Register("game.move", func(_ *Conn, _ json.RawMessage) error { return CodeError("not_your_turn") })
	c, ctx := dial(t, h)
	got := roundTrip(t, ctx, c, `{"t":"game.move","d":{},"rid":"r1"}`)
	if got != `{"t":"error","d":{"code":"not_your_turn"},"rid":"r1"}` {
		t.Fatalf("got %s", got)
	}
}

func TestConnUserFromAuth(t *testing.T) {
	h := NewHub()
	h.Auth = func(r *http.Request) *contracts.User {
		if r.Header.Get("X-Test-User") == "" {
			return nil
		}
		return &contracts.User{ID: "u1", Username: r.Header.Get("X-Test-User")}
	}
	h.Register("whoami", func(c *Conn, _ json.RawMessage) error {
		name := ""
		if u := c.User(); u != nil {
			name = u.Username
		}
		return c.Send("whoami", map[string]string{"name": name})
	})
	srv := httptest.NewServer(Handler(h))
	t.Cleanup(srv.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(cancel)
	for header, want := range map[string]string{"lotti": `{"t":"whoami","d":{"name":"lotti"}}`, "": `{"t":"whoami","d":{"name":""}}`} {
		opts := &websocket.DialOptions{HTTPHeader: http.Header{}}
		if header != "" {
			opts.HTTPHeader.Set("X-Test-User", header)
		}
		c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http"), opts)
		if err != nil {
			t.Fatal(err)
		}
		if got := roundTrip(t, ctx, c, `{"t":"whoami","d":{}}`); got != want {
			t.Fatalf("%q: got %s", header, got)
		}
		c.CloseNow()
	}
}

func TestWSRateLimit(t *testing.T) {
	c, ctx := dial(t, NewHub())
	limited := false
	for range rateBurst + 40 {
		if got := roundTrip(t, ctx, c, `{"t":"ping","d":{},"rid":"x"}`); strings.Contains(got, "rate_limited") {
			if got != `{"t":"error","d":{"code":"rate_limited"},"rid":"x"}` {
				t.Fatalf("got %s", got)
			}
			limited = true
			break
		}
	}
	if !limited {
		t.Fatal("a flood of frames was never refused")
	}
	time.Sleep(200 * time.Millisecond)
	if got := roundTrip(t, ctx, c, `{"t":"ping","d":{}}`); got != `{"t":"pong","d":{}}` {
		t.Fatalf("not let back in: %s", got)
	}
}

// A client that stops answering (here: never reads, so never pongs) is dropped.
func TestWSDropsSilentPeer(t *testing.T) {
	closed := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		go keepAlive(r.Context(), c, 10*time.Millisecond, 50*time.Millisecond)
		_, _, _ = c.Read(r.Context())
		close(closed)
	}))
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	select {
	case <-closed:
	case <-ctx.Done():
		t.Fatal("silent peer kept")
	}
}
