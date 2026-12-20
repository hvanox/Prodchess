package game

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
	"github.com/prod-chess/server/internal/ws"
)

func TestWSGameFlow(t *testing.T) {
	us := users(2)
	m := NewManager(newMemStore(), nil)
	id, err := m.Create(context.Background(), Spec{Mode: "1v1", TimeControl: blitz, Players: us})
	if err != nil {
		t.Fatal(err)
	}
	hub := ws.NewHub()
	hub.Auth = func(r *http.Request) *contracts.User {
		for i := range us {
			if r.Header.Get("X-User") == us[i].ID {
				return &us[i]
			}
		}
		return nil
	}
	m.Register(hub)
	srv := httptest.NewServer(ws.Handler(hub))
	t.Cleanup(srv.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(cancel)
	dial := func(user string) *websocket.Conn {
		h := http.Header{}
		h.Set("X-User", user)
		c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http"), &websocket.DialOptions{HTTPHeader: h})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { c.CloseNow() })
		return c
	}
	send := func(c *websocket.Conn, s string) {
		if err := c.Write(ctx, websocket.MessageText, []byte(s)); err != nil {
			t.Fatal(err)
		}
	}
	read := func(c *websocket.Conn) contracts.Envelope {
		_, b, err := c.Read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var e contracts.Envelope
		_ = json.Unmarshal(b, &e)
		return e
	}
	white, black := dial("u0"), dial("u1")
	send(white, `{"t":"game.watch","d":{"gameId":"`+id+`"}}`)
	send(black, `{"t":"game.watch","d":{"gameId":"`+id+`"}}`)
	if e := read(white); e.T != "game.snapshot" {
		t.Fatalf("white got %s", e.T)
	}
	if e := read(black); e.T != "game.snapshot" {
		t.Fatalf("black got %s", e.T)
	}
	send(black, `{"t":"game.move","d":{"gameId":"`+id+`","from":"e7","to":"e5","ply":0},"rid":"r1"}`)
	if e := read(black); e.T != "error" || string(e.D) != `{"code":"not_your_turn"}` || *e.RID != "r1" {
		t.Fatalf("black early move: %s %s", e.T, e.D)
	}
	send(white, `{"t":"game.move","d":{"gameId":"`+id+`","from":"e2","to":"e4","ply":0}}`)
	for _, c := range []*websocket.Conn{white, black} {
		e := read(c)
		var mv contracts.GameMoved
		_ = json.Unmarshal(e.D, &mv)
		if e.T != "game.moved" || mv.Ply != 1 || mv.Move.To != "e4" {
			t.Fatalf("got %s %s", e.T, e.D)
		}
	}
	send(white, `{"t":"game.watch","d":{"gameId":"g_missing"}}`)
	if e := read(white); string(e.D) != `{"code":"game_not_found"}` {
		t.Fatalf("missing game: %s", e.D)
	}
	send(white, `{"t":"game.move","d":{"gameId":"`+id+`","from":"e2"}}`)
	if e := read(white); string(e.D) != `{"code":"bad_message"}` {
		t.Fatalf("bad payload: %s", e.D)
	}
}
