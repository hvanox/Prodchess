package game

import (
	"context"
	"time"

	"github.com/prod-chess/server/internal/contracts"
)

// Spec describes a game to start. Players[i] sits at seat i.
type Spec struct {
	Mode        contracts.Mode
	N           int // seats; derived from Mode except for FFA
	TimeControl contracts.TimeControl
	Rated       bool
	Players     []contracts.User
}

// LogRecord is one journal entry: a move or a non-move elimination (resign/flag/disconnect).
// ClocksMs are every seat's remaining time right after the entry.
type LogRecord struct {
	Seq      int
	Kind     string // "move" | "out"
	Seat     int
	From, To contracts.CellID
	Promo    *contracts.PieceType
	Reason   string // for "out"
	AtMs     int64  // since game start
	ClocksMs []int64
	// Outs are the seats knocked out by this entry, mates included. For the replay only:
	// recovery works them out again from the rules.
	Outs []Out
}

// Out is one elimination as journaled.
type Out struct {
	Seat   int    `json:"seat"`
	Reason string `json:"reason"`
}

// SavedGame is a game as persisted: enough to rebuild it by replaying Log.
type SavedGame struct {
	ID        string
	Spec      Spec
	StartedAt time.Time
	Log       []LogRecord
}

// Store persists games. Append is called before the change is broadcast.
type Store interface {
	CreateGame(ctx context.Context, g SavedGame) error
	Append(ctx context.Context, gameID string, r LogRecord) error
	// Finish closes the game and, for a rated game that was not aborted, updates the players'
	// ratings. It returns the results with RatingDelta filled in where ratings changed.
	Finish(ctx context.Context, gameID string, results []contracts.SeatResult, endedAt time.Time, aborted bool) ([]contracts.SeatResult, error)
	// AppendChat keeps a chat message for the replay.
	AppendChat(ctx context.Context, gameID string, line contracts.ChatLine) error
	// LoadLive returns unfinished games with their journals in order.
	LoadLive(ctx context.Context) ([]SavedGame, error)
}

// Clock is wall time; tests use a manual clock.
type Clock interface {
	Now() time.Time
	After(d time.Duration) <-chan time.Time
}

type realClock struct{}

func (realClock) Now() time.Time                         { return time.Now() }
func (realClock) After(d time.Duration) <-chan time.Time { return time.After(d) }
