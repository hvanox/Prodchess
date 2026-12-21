package game

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/prod-chess/server/internal/contracts"
)

// ---- manual clock ----

type fakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func newFakeClock() *fakeClock {
	return &fakeClock{now: time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)}
}

func (c *fakeClock) Now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.now }

// After never fires on its own: the actor also checks deadlines on every command.
func (c *fakeClock) After(time.Duration) <-chan time.Time { return nil }

func (c *fakeClock) Advance(d time.Duration) { c.mu.Lock(); c.now = c.now.Add(d); c.mu.Unlock() }

// ---- recording sink ----

type frame struct {
	T string          `json:"t"`
	D json.RawMessage `json:"d"`
}

type fakeSink struct {
	mu     sync.Mutex
	ctx    context.Context
	cancel context.CancelFunc
	frames []frame
}

func newSink() *fakeSink {
	ctx, cancel := context.WithCancel(context.Background())
	return &fakeSink{ctx: ctx, cancel: cancel}
}

func (s *fakeSink) Context() context.Context { return s.ctx }

func (s *fakeSink) Send(t string, d any) error {
	b, err := json.Marshal(d)
	if err != nil {
		return err
	}
	s.mu.Lock()
	s.frames = append(s.frames, frame{T: t, D: b})
	s.mu.Unlock()
	return nil
}

// take returns and clears frames of type t (all types if t == "").
func (s *fakeSink) take(t string) []frame {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out, keep []frame
	for _, f := range s.frames {
		if t == "" || f.T == t {
			out = append(out, f)
		} else {
			keep = append(keep, f)
		}
	}
	s.frames = keep
	return out
}

func last[T any](t *testing.T, s *fakeSink, typ string) T {
	t.Helper()
	fs := s.take(typ)
	if len(fs) == 0 {
		t.Fatalf("no %s frame", typ)
	}
	var v T
	if err := json.Unmarshal(fs[len(fs)-1].D, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

// ---- in-memory store ----

type memStore struct {
	mu       sync.Mutex
	games    map[string]*SavedGame
	finished map[string][]contracts.SeatResult
	aborted  map[string]bool
}

func newMemStore() *memStore {
	return &memStore{games: map[string]*SavedGame{}, finished: map[string][]contracts.SeatResult{}, aborted: map[string]bool{}}
}

func (m *memStore) CreateGame(_ context.Context, g SavedGame) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cp := g
	m.games[g.ID] = &cp
	return nil
}

func (m *memStore) Append(_ context.Context, id string, r LogRecord) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	g, ok := m.games[id]
	if !ok {
		return errors.New("no game")
	}
	g.Log = append(g.Log, r)
	return nil
}

func (m *memStore) Finish(_ context.Context, id string, res []contracts.SeatResult, _ time.Time, aborted bool) ([]contracts.SeatResult, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.finished[id] = res
	m.aborted[id] = aborted
	return res, nil
}

func (m *memStore) AppendChat(context.Context, string, contracts.ChatLine) error { return nil }

func (m *memStore) LoadLive(context.Context) ([]SavedGame, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []SavedGame
	for id, g := range m.games {
		if _, done := m.finished[id]; !done {
			cp := *g
			cp.Log = append([]LogRecord(nil), g.Log...)
			out = append(out, cp)
		}
	}
	return out, nil
}

// ---- fixtures ----

func users(n int) []contracts.User {
	out := make([]contracts.User, n)
	for i := range out {
		out[i] = contracts.User{ID: fmt.Sprintf("u%d", i), Username: fmt.Sprintf("player%d", i), CreatedAt: "2026-12-01T10:00:00.000Z"}
	}
	return out
}

type env struct {
	m     *Manager
	clock *fakeClock
	store *memStore
	id    string
	users []contracts.User
}

func newEnv(t *testing.T, mode contracts.Mode, n int, tc contracts.TimeControl) *env {
	t.Helper()
	e := &env{clock: newFakeClock(), store: newMemStore(), users: users(n)}
	e.m = NewManager(e.store, e.clock)
	id, err := e.m.Create(context.Background(), Spec{Mode: mode, N: n, TimeControl: tc, Rated: true, Players: e.users})
	if err != nil {
		t.Fatal(err)
	}
	e.id = id
	return e
}

func (e *env) watch(t *testing.T, seat int) *fakeSink {
	t.Helper()
	s := newSink()
	var u *contracts.User
	if seat >= 0 {
		u = &e.users[seat]
	}
	if err := e.m.Watch(s, u, e.id); err != nil {
		t.Fatal(err)
	}
	return s
}

func (e *env) move(seat, ply int, from, to string) error {
	return e.m.Move(&e.users[seat], contracts.GameMove{GameID: e.id, From: contracts.CellID(from), To: contracts.CellID(to), Ply: ply})
}

var blitz = contracts.TimeControl{InitialSec: 180, IncrementSec: 5}

// online reports open sockets of seat (test helper).
func (m *Manager) online(id string, seat int) int {
	a, err := m.get(id)
	if err != nil {
		return -1
	}
	n := 0
	_ = a.call(func() error { n = a.online[seat]; return nil })
	return n
}
