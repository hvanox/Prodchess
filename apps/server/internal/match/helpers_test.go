package match

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/game"
)

type fakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *fakeClock) Now() time.Time                       { c.mu.Lock(); defer c.mu.Unlock(); return c.now }
func (c *fakeClock) After(time.Duration) <-chan time.Time { return nil }
func (c *fakeClock) Advance(d time.Duration)              { c.mu.Lock(); c.now = c.now.Add(d); c.mu.Unlock() }

type frame struct {
	T string
	D json.RawMessage
}

type sink struct {
	mu     sync.Mutex
	ctx    context.Context
	cancel context.CancelFunc
	frames []frame
}

func newSink() *sink {
	ctx, cancel := context.WithCancel(context.Background())
	return &sink{ctx: ctx, cancel: cancel}
}

func (s *sink) Context() context.Context { return s.ctx }
func (s *sink) Send(t string, d any) error {
	b, _ := json.Marshal(d)
	s.mu.Lock()
	s.frames = append(s.frames, frame{t, b})
	s.mu.Unlock()
	return nil
}

// matched returns the game id of the last queue.matched frame, or "".
func (s *sink) matched() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := len(s.frames) - 1; i >= 0; i-- {
		if s.frames[i].T == "queue.matched" {
			var m contracts.QueueMatched
			_ = json.Unmarshal(s.frames[i].D, &m)
			return m.GameID
		}
	}
	return ""
}

func lastFrame[T any](t *testing.T, s *sink, typ string) T {
	t.Helper()
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := len(s.frames) - 1; i >= 0; i-- {
		if s.frames[i].T == typ {
			var v T
			if err := json.Unmarshal(s.frames[i].D, &v); err != nil {
				t.Fatal(err)
			}
			return v
		}
	}
	t.Fatalf("no %s frame", typ)
	var zero T
	return zero
}

type fakeGames struct {
	mu    sync.Mutex
	specs []game.Spec
}

func (f *fakeGames) Create(_ context.Context, s game.Spec) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.specs = append(f.specs, s)
	return fmt.Sprintf("g_%d", len(f.specs)), nil
}

type fixedRatings map[string]float64

func (r fixedRatings) Rating(_ context.Context, userID string, _ contracts.Mode) (float64, error) {
	if v, ok := r[userID]; ok {
		return v, nil
	}
	return 1500, nil
}

func users(n int) []contracts.User {
	out := make([]contracts.User, n)
	for i := range out {
		out[i] = contracts.User{ID: fmt.Sprintf("u%d", i), Username: fmt.Sprintf("p%d", i), CreatedAt: "2026-12-01T10:00:00.000Z"}
	}
	return out
}

func newRedis(t *testing.T) *redis.Client {
	t.Helper()
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })
	return rdb
}

var blitz = contracts.TimeControl{InitialSec: 180, IncrementSec: 5}

func qj(mode contracts.Mode, n string) contracts.QueueJoin {
	q := contracts.QueueJoin{Mode: mode, TimeControl: blitz}
	if n != "" {
		q.N = json.RawMessage(n)
	}
	return q
}

func toLower(s string) string { return strings.ToLower(s) }
