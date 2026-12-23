package game

import (
	"context"
	"crypto/rand"
	"encoding/base32"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/prod-chess/server/internal/contracts"
)

// Sink is a subscriber socket (ws.Conn satisfies it). Send must not block.
type Sink interface {
	Send(t string, d any) error
	Context() context.Context
}

// Manager owns the live games.
type Manager struct {
	store Store
	clock Clock
	// DisconnectTimeout knocks out a player whose last socket closed (spec §6.3: 60 s).
	DisconnectTimeout time.Duration
	// FinishedTTL keeps a finished game in memory for late watchers and moves.
	FinishedTTL time.Duration
	// FirstMoveTimeout is how long a seat may take over its first move (clock not running yet).
	FirstMoveTimeout time.Duration

	mu      sync.Mutex
	stopped bool
	games   map[string]*actor
	// newEngine builds the start position; tests swap it for custom positions.
	newEngine func(contracts.Mode, int) (Engine, error)
}

func NewManager(store Store, clock Clock) *Manager {
	if clock == nil {
		clock = realClock{}
	}
	return &Manager{store: store, clock: clock, DisconnectTimeout: 60 * time.Second, FinishedTTL: 5 * time.Minute, FirstMoveTimeout: 30 * time.Second, games: map[string]*actor{}, newEngine: NewEngine}
}

func newGameID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return "g_" + strings.ToLower(base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(b))
}

// Create starts a game (called by matchmaking and lobbies, B6) and returns its id.
func (m *Manager) Create(ctx context.Context, spec Spec) (string, error) {
	n, err := Seats(spec.Mode, spec.N)
	if err != nil {
		return "", err
	}
	spec.N = n
	if len(spec.Players) != n || spec.TimeControl.InitialSec <= 0 || spec.TimeControl.IncrementSec < 0 {
		return "", fmt.Errorf("game: bad spec (%d players for %d seats, %+v)", len(spec.Players), n, spec.TimeControl)
	}
	eng, err := m.newEngine(spec.Mode, n)
	if err != nil {
		return "", err
	}
	saved := SavedGame{ID: newGameID(), Spec: spec, StartedAt: m.clock.Now()}
	if err := m.store.CreateGame(ctx, saved); err != nil {
		return "", err
	}
	m.start(newActor(m, saved, eng))
	return saved.ID, nil
}

// Recover restarts every unfinished game from its journal. Clocks resume from the last
// entry (server downtime is not charged); all players start disconnected.
func (m *Manager) Recover(ctx context.Context) (int, error) {
	saved, err := m.store.LoadLive(ctx)
	if err != nil {
		return 0, err
	}
	n := 0
	for _, g := range saved {
		eng, err := m.replay(g)
		if err != nil {
			slog.Error("game recovery failed", "game", g.ID, "err", err)
			continue
		}
		m.start(newActor(m, g, eng))
		n++
	}
	return n, nil
}

func (m *Manager) replay(g SavedGame) (Engine, error) {
	eng, err := m.newEngine(g.Spec.Mode, g.Spec.N)
	if err != nil {
		return nil, err
	}
	for _, r := range g.Log {
		switch r.Kind {
		case "move":
			if _, err := eng.Play(r.Seat, contracts.LegalMove{From: r.From, To: r.To, Promo: r.Promo}); err != nil {
				return nil, fmt.Errorf("replay seq %d: %w", r.Seq, err)
			}
		case "out":
			eng.Eliminate(r.Seat, r.Reason)
		default:
			return nil, fmt.Errorf("replay seq %d: kind %q", r.Seq, r.Kind)
		}
	}
	return eng, nil
}

func (m *Manager) start(a *actor) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.stopped {
		return // journaled already: the next server picks it up
	}
	m.games[a.id] = a
	go a.run()
}

// Stop halts every game after the command in hand, so that nothing is announced that the journal
// misses. Call it before the store closes; Recover continues the games.
func (m *Manager) Stop() {
	m.mu.Lock()
	m.stopped = true
	games := slices.Collect(maps.Values(m.games))
	m.mu.Unlock()
	for _, a := range games {
		_ = a.call(func() error { a.stopped = true; return nil })
	}
}

func (m *Manager) remove(id string) {
	m.mu.Lock()
	delete(m.games, id)
	m.mu.Unlock()
}

func (m *Manager) get(id string) (*actor, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if a, ok := m.games[id]; ok {
		return a, nil
	}
	return nil, ErrNotFound
}

// Watch subscribes a socket and sends it a snapshot. A player's socket counts as online.
func (m *Manager) Watch(s Sink, user *contracts.User, gameID string) error {
	a, err := m.get(gameID)
	if err != nil {
		return err
	}
	return a.call(func() error { a.watch(s, user); return nil })
}

func (m *Manager) Unwatch(s Sink, gameID string) error {
	a, err := m.get(gameID)
	if err != nil {
		return err
	}
	return a.call(func() error { a.unwatch(s); return nil })
}

func (m *Manager) Move(user *contracts.User, mv contracts.GameMove) error {
	if user == nil {
		return ErrUnauthorized
	}
	a, err := m.get(mv.GameID)
	if err != nil {
		return err
	}
	return a.call(func() error { return a.move(user, mv) })
}

func (m *Manager) Resign(user *contracts.User, gameID string) error {
	if user == nil {
		return ErrUnauthorized
	}
	a, err := m.get(gameID)
	if err != nil {
		return err
	}
	return a.call(func() error { return a.resign(user) })
}
