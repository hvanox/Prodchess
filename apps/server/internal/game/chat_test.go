package game

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/prod-chess/server/internal/contracts"
)

func (e *env) chat(u *contracts.User, text string) error {
	return e.m.Chat(u, contracts.GameChatSend{GameID: e.id, Text: text})
}

func TestChatBroadcast(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	w, spec := e.watch(t, 0), e.watch(t, -1)
	if err := e.chat(&e.users[1], "  gl hf  "); err != nil {
		t.Fatal(err)
	}
	for _, s := range []*fakeSink{w, spec} {
		m := last[contracts.GameChatRecv](t, s, "game.chat")
		if m.GameID != e.id || m.Seat == nil || *m.Seat != 1 || m.Username != "player1" || m.Text != "gl hf" {
			t.Fatalf("chat %+v", m)
		}
		if _, err := time.Parse(time.RFC3339, m.At); err != nil {
			t.Fatalf("at %q", m.At)
		}
	}
	watcher := contracts.User{ID: "w", Username: "watcher"}
	if err := e.chat(&watcher, "nice"); err != nil {
		t.Fatal(err)
	}
	if m := last[contracts.GameChatRecv](t, w, "game.chat"); m.Seat != nil || m.Username != "watcher" {
		t.Fatalf("spectator chat %+v", m)
	}
}

func TestChatValidation(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	if err := e.chat(nil, "hi"); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("anonymous: %v", err)
	}
	for _, text := range []string{"", "   ", strings.Repeat("я", 301)} {
		if err := e.chat(&e.users[0], text); !errors.Is(err, errBadMessage) {
			t.Fatalf("%q: %v", text[:min(len(text), 10)], err)
		}
	}
	if err := e.chat(&e.users[0], strings.Repeat("я", 300)); err != nil {
		t.Fatalf("300 chars: %v", err)
	}
	if err := e.m.Chat(&e.users[0], contracts.GameChatSend{GameID: "g_none", Text: "hi"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("no game: %v", err)
	}
}

func TestChatRateLimit(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	for i := range 5 {
		if err := e.chat(&e.users[0], "spam"); err != nil {
			t.Fatalf("message %d: %v", i, err)
		}
	}
	if err := e.chat(&e.users[0], "spam"); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("6th message: %v", err)
	}
	if err := e.chat(&e.users[1], "ok"); err != nil {
		t.Fatalf("other player limited too: %v", err)
	}
	e.clock.Advance(11 * time.Second)
	if err := e.chat(&e.users[0], "again"); err != nil {
		t.Fatalf("after the window: %v", err)
	}
}
