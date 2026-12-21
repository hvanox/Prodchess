package game

import (
	"context"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/ws"
)

// Chat limits (contract: 1..300 characters; spam guard: 5 messages per 10 s per user).
const (
	chatMaxLen     = 300
	chatBurst      = 5
	chatWindow     = 10 * time.Second
	chatTimeFormat = "2006-01-02T15:04:05.000Z"
)

var (
	ErrRateLimited = ws.CodeError("rate_limited")
	errBadMessage  = ws.CodeError("bad_message")
)

// Chat sends a message to everyone watching the game. Players and signed-in spectators may
// write (spectators with seat null). Messages are not stored yet.
func (m *Manager) Chat(user *contracts.User, msg contracts.GameChatSend) error {
	if user == nil {
		return ErrUnauthorized
	}
	text := strings.TrimSpace(msg.Text)
	if text == "" || utf8.RuneCountInString(text) > chatMaxLen {
		return errBadMessage
	}
	a, err := m.get(msg.GameID)
	if err != nil {
		return err
	}
	return a.call(func() error { return a.chat(*user, text) })
}

func (a *actor) chat(u contracts.User, text string) error {
	now := a.m.clock.Now()
	if a.chatLog == nil {
		a.chatLog = map[string][]time.Time{}
	}
	recent := a.chatLog[u.ID][:0]
	for _, t := range a.chatLog[u.ID] {
		if now.Sub(t) < chatWindow {
			recent = append(recent, t)
		}
	}
	if len(recent) >= chatBurst {
		a.chatLog[u.ID] = recent
		return ErrRateLimited
	}
	a.chatLog[u.ID] = append(recent, now)
	out := contracts.GameChatRecv{GameID: a.id, Username: u.Username, Text: text, At: now.UTC().Format(chatTimeFormat)}
	if seat := a.seatOf(&u); seat >= 0 {
		out.Seat = ptr(seat)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := a.m.store.AppendChat(ctx, a.id, contracts.ChatLine{Seat: out.Seat, Username: u.Username, Text: text, AtMs: ms(now.Sub(a.started))}); err != nil {
		slog.Error("game chat write failed", "game", a.id, "err", err)
	}
	for s := range a.subs {
		_ = s.Send("game.chat", out)
	}
	return nil
}
