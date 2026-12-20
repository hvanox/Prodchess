package poly

import (
	"errors"

	"github.com/prod-chess/server/internal/contracts"
)

// RoundLimit ends the game after this many full rounds (spec §3.2).
const RoundLimit = 150

var (
	ErrIllegal     = errors.New("illegal_move")
	ErrNotYourTurn = errors.New("not_your_turn")
	ErrPlayerOut   = errors.New("player_out")
	ErrGameOver    = errors.New("game_over")
)

// Values of captured pieces (spec §3.2).
var pieceValue = map[byte]int{'P': 1, 'N': 3, 'B': 3, 'R': 5, 'Q': 9}

const (
	kingBonus      = 20 // mate or king capture
	stalemateBonus = 20
	survivorBonus  = 20
)

// backRank is the start row 1 by column (§3.1: king c5, queen c6).
var backRank = map[int]byte{2: 'R', 3: 'N', 4: 'B', 5: 'K', 6: 'Q', 7: 'B', 8: 'N', 9: 'R'}

type piece struct {
	typ     byte // K Q R B N P
	seat    int
	grey    bool // owner is out: blocks, can be captured, never moves or attacks
	moved   bool
	crossed bool // pawns: has passed the centre and now moves outward
}

// Move is a move between cell indices; Promo is 'Q','R','B','N' for promotions, else 0.
type Move struct {
	From, To int
	Promo    byte
}

type seatState struct {
	alive bool
	// outPly is the ply at which the seat went out (for tie-breaks); -1 while alive.
	outPly  int
	points  int
	checker int // seat whose move last put this seat in check, -1 if none
}

// Game is one multiplayer game on the poly board. Not safe for concurrent use.
type Game struct {
	b      *Board
	teams  bool
	sq     []*piece
	seats  []seatState
	turn   int
	ply    int
	round  int
	over   bool
	reason string
}

func newEmpty(n int, teams bool) (*Game, error) {
	b, err := New(n)
	if err != nil {
		return nil, err
	}
	if teams && n%2 != 0 {
		return nil, errors.New("poly: teams need an even number of seats")
	}
	g := &Game{b: b, teams: teams, sq: make([]*piece, len(b.Cells)), seats: make([]seatState, n), round: 1}
	for i := range g.seats {
		g.seats[i] = seatState{alive: true, outPly: -1, checker: -1}
	}
	return g, nil
}

// NewGame sets up the start position. teams=true seats players alternately (team = seat%2).
func NewGame(n int, teams bool) (*Game, error) {
	g, err := newEmpty(n, teams)
	if err != nil {
		return nil, err
	}
	for s := range n {
		for col := 2; col <= 9; col++ {
			g.sq[CellIndex(s, 1, col)] = &piece{typ: backRank[col], seat: s}
			g.sq[CellIndex(s, 2, col)] = &piece{typ: 'P', seat: s}
		}
	}
	return g, nil
}

func (g *Game) Board() *Board         { return g.b }
func (g *Game) Turn() int             { return g.turn }
func (g *Game) Ply() int              { return g.ply }
func (g *Game) Round() int            { return g.round }
func (g *Game) Over() bool            { return g.over }
func (g *Game) Alive(seat int) bool   { return g.seats[seat].alive }
func (g *Game) Points(seat int) int   { return g.seats[seat].points }
func (g *Game) InCheck(seat int) bool { return len(g.checkers(seat)) > 0 }
func (g *Game) enemies(a, b int) bool { return a != b && (!g.teams || a%2 != b%2) }
func (g *Game) Teams() bool           { return g.teams }
func (g *Game) EndReason() string     { return g.reason }
func (g *Game) cell(id string) int    { i, _ := g.b.Index(id); return i }
func (g *Game) at(c int) *piece       { return g.sq[c] }
func (g *Game) Team(seat int) int     { return seat % 2 }
func (g *Game) NumSeats() int         { return len(g.seats) }

// Pieces lists the board in contract form (grey pieces have Dead=true).
func (g *Game) Pieces() []contracts.Piece {
	var out []contracts.Piece
	for c, p := range g.sq {
		if p != nil {
			out = append(out, contracts.Piece{Cell: contracts.CellID(g.b.Cells[c].ID), Type: contracts.PieceType(p.typ), Seat: p.seat, Dead: p.grey})
		}
	}
	return out
}

func (g *Game) kingOf(seat int) int {
	for c, p := range g.sq {
		if p != nil && p.typ == 'K' && p.seat == seat && !p.grey {
			return c
		}
	}
	return noCell
}

// attackers lists the living enemy seats attacking cell c on behalf of `victim`.
func (g *Game) attackers(c, victim int) []int {
	var out []int
	add := func(p *piece) {
		if p != nil && !p.grey && g.seats[p.seat].alive && g.enemies(p.seat, victim) {
			for _, s := range out {
				if s == p.seat {
					return
				}
			}
			out = append(out, p.seat)
		}
	}
	for d := range Dir(8) {
		diag := d >= InCW
		cur, dir, first := c, d, true
		for {
			to, nd, ok := g.b.Step(cur, dir)
			if !ok || to == c {
				break
			}
			if p := g.sq[to]; p != nil {
				switch {
				case p.typ == 'Q', p.typ == 'R' && !diag, p.typ == 'B' && diag:
					add(p)
				case p.typ == 'K' && first:
					add(p)
				case p.typ == 'P' && first && diag:
					// the pawn at `to` captures toward c in direction nd.Reverse()
					back := nd.Reverse()
					if (!p.crossed && (back == InCW || back == InCCW)) || (p.crossed && (back == OutCW || back == OutCCW)) {
						add(p)
					}
				}
				break
			}
			cur, dir, first = to, nd, false
		}
	}
	for _, k := range g.b.Knight(c) {
		if p := g.sq[k]; p != nil && p.typ == 'N' {
			add(p)
		}
	}
	return out
}

func (g *Game) checkers(seat int) []int {
	k := g.kingOf(seat)
	if k == noCell || !g.seats[seat].alive {
		return nil
	}
	return g.attackers(k, seat)
}

// pseudo lists moves for seat ignoring own-king safety.
func (g *Game) pseudo(seat int) []Move {
	var out []Move
	for c, p := range g.sq {
		if p == nil || p.seat != seat || p.grey {
			continue
		}
		g.pieceMoves(c, p, &out)
	}
	return out
}

func (g *Game) canLand(to, seat int) (ok, capture bool) {
	q := g.sq[to]
	if q == nil {
		return true, false
	}
	if q.seat == seat || (q.grey == false && !g.enemies(q.seat, seat)) {
		return false, false
	}
	return true, true
}

func (g *Game) pieceMoves(c int, p *piece, out *[]Move) {
	add := func(to int) bool {
		ok, capture := g.canLand(to, p.seat)
		if ok {
			*out = append(*out, Move{From: c, To: to})
		}
		return ok && !capture
	}
	slide := func(dirs []Dir) {
		for _, d0 := range dirs {
			cur, d := c, d0
			for {
				to, nd, ok := g.b.Step(cur, d)
				if !ok || to == c || !add(to) {
					break
				}
				cur, d = to, nd
			}
		}
	}
	orth := []Dir{In, Out, CW, CCW}
	diag := []Dir{InCW, InCCW, OutCW, OutCCW}
	switch p.typ {
	case 'R':
		slide(orth)
	case 'B':
		slide(diag)
	case 'Q':
		slide(append(orth, diag...))
	case 'N':
		for _, to := range g.b.Knight(c) {
			add(to)
		}
	case 'K':
		for d := range Dir(8) {
			if to, _, ok := g.b.Step(c, d); ok {
				add(to)
			}
		}
		g.castling(c, p, out)
	case 'P':
		g.pawnMoves(c, p, out)
	}
}

func (g *Game) pawnMoves(c int, p *piece, out *[]Move) {
	fwd, caps := In, []Dir{InCW, InCCW}
	if p.crossed {
		fwd, caps = Out, []Dir{OutCW, OutCCW}
	}
	push := func(to int) {
		if p.crossed && g.b.Cells[to].Row == 1 {
			for _, pr := range []byte{'Q', 'R', 'B', 'N'} {
				*out = append(*out, Move{From: c, To: to, Promo: pr})
			}
			return
		}
		*out = append(*out, Move{From: c, To: to})
	}
	if to, nd, ok := g.b.Step(c, fwd); ok && g.sq[to] == nil {
		push(to)
		if !p.crossed && g.b.Cells[c].Row == 2 {
			if to2, _, ok := g.b.Step(to, nd); ok && g.sq[to2] == nil {
				push(to2)
			}
		}
	}
	for _, d := range caps {
		if to, _, ok := g.b.Step(c, d); ok && g.sq[to] != nil {
			if ok, capture := g.canLand(to, p.seat); ok && capture {
				push(to)
			}
		}
	}
}

// castling adds king moves c5→c3 (rook c2→c4) and c5→c7 (rook c9→c6) in the king's own sector.
func (g *Game) castling(c int, k *piece, out *[]Move) {
	cell := g.b.Cells[c]
	if k.moved || cell.Row != 1 || cell.Col != 5 || cell.Sector != k.seat {
		return
	}
	if len(g.attackers(c, k.seat)) > 0 {
		return
	}
	s := k.seat
	try := func(rookCol int, empty []int, pass, dest int) {
		r := g.sq[CellIndex(s, 1, rookCol)]
		if r == nil || r.typ != 'R' || r.seat != s || r.moved || r.grey {
			return
		}
		for _, col := range empty {
			if g.sq[CellIndex(s, 1, col)] != nil {
				return
			}
		}
		for _, col := range []int{pass, dest} {
			if len(g.attackers(CellIndex(s, 1, col), s)) > 0 {
				return
			}
		}
		*out = append(*out, Move{From: c, To: CellIndex(s, 1, dest)})
	}
	try(2, []int{3, 4}, 4, 3)
	try(9, []int{6, 7, 8}, 6, 7)
}

// castleRook returns the rook's from/to cells if m is a castling move.
func (g *Game) castleRook(m Move) (int, int, bool) {
	p := g.sq[m.From]
	if p == nil || p.typ != 'K' || p.moved {
		return 0, 0, false
	}
	f, t := g.b.Cells[m.From], g.b.Cells[m.To]
	if f.Row != 1 || f.Col != 5 || t.Row != 1 || t.Sector != f.Sector {
		return 0, 0, false
	}
	switch t.Col {
	case 3:
		return CellIndex(f.Sector, 1, 2), CellIndex(f.Sector, 1, 4), true
	case 7:
		return CellIndex(f.Sector, 1, 9), CellIndex(f.Sector, 1, 6), true
	}
	return 0, 0, false
}

// apply moves pieces for m (no scoring); returns the captured piece, if any.
func (g *Game) apply(m Move) *piece {
	p := *g.sq[m.From]
	captured := g.sq[m.To]
	if rf, rt, ok := g.castleRook(m); ok {
		r := *g.sq[rf]
		r.moved = true
		g.sq[rf], g.sq[rt] = nil, &r
	}
	if p.typ == 'P' && !p.crossed && g.crossesTo(m) {
		p.crossed = true
	}
	if m.Promo != 0 {
		p.typ = m.Promo
	}
	p.moved = true
	g.sq[m.From], g.sq[m.To] = nil, &p
	return captured
}

// crossesTo reports whether a pawn step from→to goes through the centre.
func (g *Game) crossesTo(m Move) bool {
	for d := range Dir(8) {
		if to, _, ok := g.b.Step(m.From, d); ok && to == m.To {
			return g.b.Crosses(m.From, d)
		}
		if g.sq[m.From] != nil && !g.sq[m.From].crossed && d == In {
			if mid, nd, ok := g.b.Step(m.From, In); ok {
				if to2, _, ok := g.b.Step(mid, nd); ok && to2 == m.To {
					return g.b.Crosses(m.From, In) || g.b.Crosses(mid, nd)
				}
			}
		}
	}
	return false
}

func (g *Game) clone() *Game {
	c := *g
	c.sq = make([]*piece, len(g.sq))
	copy(c.sq, g.sq) // pieces are copied on write in apply
	c.seats = append([]seatState(nil), g.seats...)
	return &c
}

func (g *Game) legal(seat int) []Move {
	out := []Move{}
	for _, m := range g.pseudo(seat) {
		h := g.clone()
		h.apply(m)
		if len(h.checkers(seat)) == 0 {
			out = append(out, m)
		}
	}
	return out
}

// LegalMoves lists the legal moves of the seat to move; empty when the game is over.
func (g *Game) LegalMoves() []Move {
	if g.over {
		return []Move{}
	}
	return g.legal(g.turn)
}

// Play makes seat's move and returns the resulting events (including players knocked out
// at the start of their turn and the end of the game).
func (g *Game) Play(seat int, m Move) ([]contracts.GameEvent, error) {
	switch {
	case g.over:
		return nil, ErrGameOver
	case seat < 0 || seat >= len(g.seats) || !g.seats[seat].alive:
		return nil, ErrPlayerOut
	case seat != g.turn:
		return nil, ErrNotYourTurn
	}
	found := false
	for _, l := range g.legal(seat) {
		if l == m {
			found = true
			break
		}
	}
	if !found {
		return nil, ErrIllegal
	}
	var ev []contracts.GameEvent
	captured := g.apply(m)
	if m.Promo != 0 {
		ev = append(ev, contracts.GameEvent{K: "promote", Seat: seat, Cell: ptrCell(g.b.Cells[m.To].ID), Piece: ptrType(m.Promo)})
	}
	_ = captured
	g.ply++
	ev = append(ev, g.advance()...)
	return ev, nil
}

// Eliminate knocks seat out for resign, flag or disconnect: no points for anyone.
func (g *Game) Eliminate(seat int, reason string) []contracts.GameEvent {
	if g.over || !g.seats[seat].alive {
		return nil
	}
	ev := []contracts.GameEvent{g.knockOut(seat, reason, nil, 0)}
	if seat == g.turn {
		ev = append(ev, g.advance()...)
	}
	return ev
}

// knockOut removes seat's king, greys its other pieces and credits `by` with points.
func (g *Game) knockOut(seat int, reason string, by *int, points int) contracts.GameEvent {
	st := &g.seats[seat]
	st.alive, st.outPly = false, g.ply
	for c, p := range g.sq {
		if p != nil && p.seat == seat {
			if p.typ == 'K' {
				g.sq[c] = nil
				continue
			}
			q := *p
			q.grey = true
			g.sq[c] = &q
		}
	}
	if by != nil {
		g.seats[*by].points += points
	}
	return contracts.GameEvent{K: "out", Seat: seat, Reason: &reason, By: rawSeat(by), Points: &points}
}

// advance passes the turn to the next living seat clockwise.
func (g *Game) advance() []contracts.GameEvent {
	n := len(g.seats)
	for i := 1; i <= n; i++ {
		next := (g.turn + i) % n
		if next <= g.turn {
			g.round++
		}
		if g.seats[next].alive {
			g.turn = next
			return nil
		}
	}
	return nil
}
