package auth

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/prod-chess/server/internal/db/dbtest"
)

func newService(t *testing.T) *Service {
	t.Helper()
	return &Service{DB: dbtest.New(t)}
}

func wantCode(t *testing.T, err error, code string) {
	t.Helper()
	var ce CodeError
	if !errors.As(err, &ce) || string(ce) != code {
		t.Fatalf("err = %v, want %s", err, code)
	}
}

func TestRegisterValidates(t *testing.T) {
	s := newService(t)
	ctx := context.Background()
	for _, u := range []string{"", "ab", "with space", "кириллица", "abcdefghijklmnopqrstu"} {
		_, _, err := s.Register(ctx, u, "longenough")
		wantCode(t, err, "invalid_username")
	}
	_, _, err := s.Register(ctx, "alice", "short")
	wantCode(t, err, "weak_password")
	long := make([]byte, 129)
	for i := range long {
		long[i] = 'a'
	}
	_, _, err = s.Register(ctx, "alice", string(long))
	wantCode(t, err, "bad_message")
}

func TestRegisterCaseInsensitive(t *testing.T) {
	s := newService(t)
	ctx := context.Background()
	u, tok, err := s.Register(ctx, "Alice_1", "password1")
	if err != nil || tok == "" || u.Username != "Alice_1" || u.ID == "" {
		t.Fatalf("register: %+v %q %v", u, tok, err)
	}
	if _, err := time.Parse(time.RFC3339, u.CreatedAt); err != nil {
		t.Fatalf("createdAt %q: %v", u.CreatedAt, err)
	}
	_, _, err = s.Register(ctx, "alice_1", "password2")
	wantCode(t, err, "username_taken")
	got, _, err := s.Login(ctx, "ALICE_1", "password1")
	if err != nil || got.ID != u.ID || got.Username != "Alice_1" {
		t.Fatalf("login: %+v %v", got, err)
	}
}

func TestLoginBadCredentials(t *testing.T) {
	s := newService(t)
	ctx := context.Background()
	if _, _, err := s.Register(ctx, "bob", "password1"); err != nil {
		t.Fatal(err)
	}
	_, _, err := s.Login(ctx, "bob", "wrongpass")
	wantCode(t, err, "bad_credentials")
	_, _, err = s.Login(ctx, "nobody", "password1")
	wantCode(t, err, "bad_credentials")
	_, _, err = s.Login(ctx, "", "")
	wantCode(t, err, "bad_credentials")
}

func TestSessionLifecycle(t *testing.T) {
	s := newService(t)
	ctx := context.Background()
	u, tok, _ := s.Register(ctx, "carol", "password1")
	got, err := s.UserBySession(ctx, tok)
	if err != nil || got.ID != u.ID {
		t.Fatalf("session user: %+v %v", got, err)
	}
	if err := s.Logout(ctx, tok); err != nil {
		t.Fatal(err)
	}
	_, err = s.UserBySession(ctx, tok)
	wantCode(t, err, "unauthorized")
	_, err = s.UserBySession(ctx, "not-a-token")
	wantCode(t, err, "unauthorized")
}

func TestExpiredSession(t *testing.T) {
	s := newService(t)
	ctx := context.Background()
	_, tok, _ := s.Register(ctx, "dave", "password1")
	s.Now = func() time.Time { return time.Now().Add(SessionTTL + time.Minute) }
	_, err := s.UserBySession(ctx, tok)
	wantCode(t, err, "unauthorized")
}

func TestProfileDefaults(t *testing.T) {
	s := newService(t)
	ctx := context.Background()
	u, _, _ := s.Register(ctx, "Erin", "password1")
	p, err := s.Profile(ctx, "erin")
	if err != nil || p.User.ID != u.ID {
		t.Fatalf("profile: %+v %v", p, err)
	}
	if len(p.Ratings) != 4 || p.Ratings[0].Mode != "1v1" || p.Ratings[0].Rating != 1500 || p.Ratings[0].RD != 350 {
		t.Fatalf("ratings %+v", p.Ratings)
	}
	if p.Stats.Played != 0 || p.Stats.Won != 0 {
		t.Fatalf("stats %+v", p.Stats)
	}
	_, err = s.Profile(ctx, "ghost")
	wantCode(t, err, "user_not_found")
}

func TestSignInSweepsExpiredSessions(t *testing.T) {
	s := newService(t)
	ctx := context.Background()
	if _, _, err := s.Register(ctx, "frank", "password1"); err != nil {
		t.Fatal(err)
	}
	s.Now = func() time.Time { return time.Now().Add(SessionTTL + time.Minute) }
	if _, _, err := s.Login(ctx, "frank", "password1"); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM sessions`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("%d sessions kept, %v", n, err)
	}
}
