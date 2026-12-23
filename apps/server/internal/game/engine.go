// Package game runs live games: one actor goroutine per game, clocks, WS fan-out,
// a move journal in Postgres and recovery after a restart.
package game

import (
	"errors"
	"fmt"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/rules/classic"
	"github.com/prod-chess/server/internal/rules/poly"
	"github.com/prod-chess/server/internal/ws"
)

// Contract error codes returned to WS clients.
var (
	ErrIllegal      = ws.CodeError("illegal_move")
	ErrNotYourTurn  = ws.CodeError("not_your_turn")
	ErrPlayerOut    = ws.CodeError("player_out")
	ErrStalePly     = ws.CodeError("stale_ply")
	ErrUnauthorized = ws.CodeError("unauthorized")
	ErrNotFound     = ws.CodeError("game_not_found")
)

// Engine is the rules of one game in contract terms (cell ids, events, results).
type Engine interface {
	Turn() int
	Ply() int
	Round() int
	Over() bool
	Alive(seat int) bool
	Points(seat int) int
	LegalMoves() []contracts.LegalMove
	Play(seat int, m contracts.LegalMove) ([]contracts.GameEvent, error)
	// Eliminate knocks seat out for "resign", "flag" or "disconnect".
	Eliminate(seat int, reason string) []contracts.GameEvent
	Pieces() []contracts.Piece
	// Results is nil until the game is over.
	Results() []contracts.SeatResult
	// DrawReason says why a 1v1 game was drawn; "" while it runs, when somebody won, and in other modes.
	DrawReason() string
}

// Seats returns the number of seats for a mode (n is used for FFA only).
func Seats(mode contracts.Mode, n int) (int, error) {
	switch mode {
	case contracts.Mode1v1:
		return 2, nil
	case contracts.Mode2v2:
		return 4, nil
	case contracts.Mode4v4:
		return 8, nil
	case contracts.ModeFFA:
		if n >= poly.MinN && n <= poly.MaxN {
			return n, nil
		}
	}
	return 0, fmt.Errorf("game: bad mode %q / n=%d", mode, n)
}

// NewEngine builds the start position. n must match the mode (2, 4, 8 or 3..8 for FFA).
func NewEngine(mode contracts.Mode, n int) (Engine, error) {
	want, err := Seats(mode, n)
	if err != nil || want != n {
		return nil, fmt.Errorf("game: bad mode %q / n=%d", mode, n)
	}
	if mode == contracts.Mode1v1 {
		return &classicEngine{g: classic.NewGame(), loser: -1}, nil
	}
	g, err := poly.NewGame(n, mode != contracts.ModeFFA)
	if err != nil {
		return nil, err
	}
	return &polyEngine{g: g}, nil
}

// ---- poly ----

type polyEngine struct{ g *poly.Game }

func (e *polyEngine) Turn() int                       { return e.g.Turn() }
func (e *polyEngine) Ply() int                        { return e.g.Ply() }
func (e *polyEngine) Round() int                      { return e.g.Round() }
func (e *polyEngine) Over() bool                      { return e.g.Over() }
func (e *polyEngine) Alive(s int) bool                { return e.g.Alive(s) }
func (e *polyEngine) Points(s int) int                { return e.g.Points(s) }
func (e *polyEngine) Pieces() []contracts.Piece       { return e.g.Pieces() }
func (e *polyEngine) Results() []contracts.SeatResult { return e.g.Results() }

func (e *polyEngine) DrawReason() string { return "" }

func (e *polyEngine) Eliminate(s int, reason string) []contracts.GameEvent {
	return e.g.Eliminate(s, reason)
}

func (e *polyEngine) LegalMoves() []contracts.LegalMove {
	b := e.g.Board()
	ms := e.g.LegalMoves()
	out := make([]contracts.LegalMove, len(ms))
	for i, m := range ms {
		out[i] = contracts.LegalMove{From: contracts.CellID(b.Cells[m.From].ID), To: contracts.CellID(b.Cells[m.To].ID)}
		if m.Promo != 0 {
			p := contracts.PieceType(string(rune(m.Promo)))
			out[i].Promo = &p
		}
	}
	return out
}

func (e *polyEngine) Play(seat int, m contracts.LegalMove) ([]contracts.GameEvent, error) {
	b := e.g.Board()
	from, ok1 := b.Index(string(m.From))
	to, ok2 := b.Index(string(m.To))
	if !ok1 || !ok2 {
		return nil, ErrIllegal
	}
	mv := poly.Move{From: from, To: to}
	if m.Promo != nil {
		if len(*m.Promo) != 1 {
			return nil, ErrIllegal
		}
		mv.Promo = (*m.Promo)[0]
	}
	ev, err := e.g.Play(seat, mv)
	switch {
	case errors.Is(err, poly.ErrNotYourTurn):
		return nil, ErrNotYourTurn
	case errors.Is(err, poly.ErrPlayerOut):
		return nil, ErrPlayerOut
	case err != nil:
		return nil, ErrIllegal
	}
	return ev, nil
}

// ---- classic 1v1 ----

var classicValue = map[contracts.PieceType]int{"P": 1, "N": 3, "B": 3, "R": 5, "Q": 9}

type classicEngine struct {
	g      *classic.Game
	ply    int
	points [2]int
	loser  int  // seat that resigned, flagged or disconnected; -1 if none
	draw   bool // flag against an opponent without mating material
}

func (e *classicEngine) Turn() int                 { return e.g.Turn() }
func (e *classicEngine) Ply() int                  { return e.ply }
func (e *classicEngine) Round() int                { return e.ply/2 + 1 }
func (e *classicEngine) Over() bool                { return e.loser >= 0 || e.draw || e.g.Outcome().Over }
func (e *classicEngine) Points(s int) int          { return e.points[s] }
func (e *classicEngine) Pieces() []contracts.Piece { return e.g.Pieces() }

func (e *classicEngine) winner() *int {
	if e.draw {
		return nil
	}
	if e.loser >= 0 {
		w := 1 - e.loser
		return &w
	}
	return e.g.Outcome().Winner
}

func (e *classicEngine) DrawReason() string {
	switch {
	case e.draw:
		return "flag_no_material"
	case e.loser < 0 && e.g.Outcome().Over && e.g.Outcome().Winner == nil:
		return e.g.Outcome().Reason
	}
	return ""
}

func (e *classicEngine) Alive(s int) bool {
	w := e.winner()
	return !e.Over() || w == nil || *w == s
}

func (e *classicEngine) LegalMoves() []contracts.LegalMove {
	if e.Over() {
		return []contracts.LegalMove{}
	}
	return e.g.LegalMoves()
}

func (e *classicEngine) Play(seat int, m contracts.LegalMove) ([]contracts.GameEvent, error) {
	if e.Over() {
		return nil, ErrIllegal
	}
	if seat != e.g.Turn() {
		return nil, ErrNotYourTurn
	}
	r, err := e.g.Move(m)
	if err != nil {
		return nil, ErrIllegal
	}
	e.ply++
	other := 1 - seat
	var ev []contracts.GameEvent
	if r.Captured != nil {
		pts := classicValue[*r.Captured]
		e.points[seat] += pts
		ev = append(ev, contracts.GameEvent{K: "capture", Seat: seat, Victim: &other, Piece: r.Captured, Points: &pts})
	}
	if m.Promo != nil {
		cell := m.To
		ev = append(ev, contracts.GameEvent{K: "promote", Seat: seat, Cell: &cell, Piece: m.Promo})
	}
	if r.Outcome.Over && r.Outcome.Reason == "checkmate" {
		reason, zero := "mate", 0
		ev = append(ev, contracts.GameEvent{K: "out", Seat: other, Reason: &reason, By: seatJSON(&seat), Points: &zero})
	} else if r.Check {
		ev = append(ev, contracts.GameEvent{K: "check", Seat: other, By: seatsJSON([]int{seat})})
	}
	return ev, nil
}

func (e *classicEngine) Eliminate(s int, reason string) []contracts.GameEvent {
	if e.Over() {
		return nil
	}
	if reason == "flag" && !e.canMate(1-s) {
		e.draw = true // FIDE 6.9
	} else {
		e.loser = s
	}
	zero := 0
	return []contracts.GameEvent{{K: "out", Seat: s, Reason: &reason, By: seatJSON(nil), Points: &zero}}
}

// canMate reports whether seat has mating material against any defence: everything except a
// bare king, king+knight or king+bishop (K+N+N counts: mate is possible with the
// opponent's help, which is what FIDE 6.9 asks).
func (e *classicEngine) canMate(seat int) bool {
	var minors, others int
	for _, p := range e.g.Pieces() {
		if p.Seat != seat || p.Type == "K" {
			continue
		}
		if p.Type == "N" || p.Type == "B" {
			minors++
		} else {
			others++
		}
	}
	return others > 0 || minors > 1
}

func (e *classicEngine) Results() []contracts.SeatResult {
	if !e.Over() {
		return nil
	}
	out := []contracts.SeatResult{{Seat: 0, Place: 1, Points: e.points[0]}, {Seat: 1, Place: 1, Points: e.points[1]}}
	if w := e.winner(); w != nil {
		out[1-*w].Place = 2
	}
	return out
}

// newClassicEngine starts a 1v1 game from a FEN position (tests, future analysis).
func newClassicEngine(fen string) (*classicEngine, error) {
	g, err := classic.FromFEN(fen)
	if err != nil {
		return nil, err
	}
	return &classicEngine{g: g, loser: -1}, nil
}
