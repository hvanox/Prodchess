package poly

import (
	"errors"
	"slices"
	"sort"
	"strings"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
)

// setup builds a custom position. Each spec is "<type><seat> <cell>", e.g. "K0 s0r1c5";
// type X is a pawn that has already crossed the centre.
func setup(t *testing.T, n int, teams bool, turn int, specs ...string) *Game {
	t.Helper()
	g, err := newEmpty(n, teams)
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range specs {
		f := strings.Fields(s)
		c := idx(t, g.b, f[1])
		p := piece{typ: f[0][0], seat: int(f[0][1] - '0')}
		if p.typ == 'X' {
			p.typ, p.crossed = 'P', true
		}
		g.sq[c] = &p
	}
	g.turn = turn
	return g
}

func mvs(t *testing.T, g *Game, from, to string) Move {
	t.Helper()
	return Move{From: idx(t, g.b, from), To: idx(t, g.b, to)}
}

func play(t *testing.T, g *Game, seat int, from, to string) []contracts.GameEvent {
	t.Helper()
	ev, err := g.Play(seat, mvs(t, g, from, to))
	if err != nil {
		t.Fatalf("seat %d %s→%s: %v", seat, from, to, err)
	}
	return ev
}

// targets lists the destination ids of legal moves from cell `from` (all moves if from == "").
func targets(t *testing.T, g *Game, from string) []string {
	t.Helper()
	var out []string
	for _, m := range g.LegalMoves() {
		if from == "" || g.b.Cells[m.From].ID == from {
			out = append(out, g.b.Cells[m.To].ID)
		}
	}
	sort.Strings(out)
	return slices.Compact(out)
}

func sorted(s ...string) []string { sort.Strings(s); return s }

func TestStartPositionMoves(t *testing.T) {
	g, err := NewGame(4, false)
	if err != nil {
		t.Fatal(err)
	}
	if n := len(g.LegalMoves()); n != 20 {
		t.Fatalf("seat 0 has %d moves, want 20", n)
	}
	if len(g.Pieces()) != 64 || g.Turn() != 0 || g.Round() != 1 || g.Ply() != 0 {
		t.Fatalf("pieces %d turn %d round %d", len(g.Pieces()), g.Turn(), g.Round())
	}
	if got := targets(t, g, "s0r2c5"); !slices.Equal(got, sorted("s0r3c5", "s0r4c5")) {
		t.Fatalf("pawn double step: %v", got)
	}
	if got := targets(t, g, "s0r1c3"); !slices.Equal(got, sorted("s0r3c2", "s0r3c4")) {
		t.Fatalf("knight: %v", got)
	}
}

func TestTurnOrderClockwise(t *testing.T) {
	g, _ := NewGame(4, false)
	for s := range 4 {
		play(t, g, s, "s"+string(rune('0'+s))+"r2c5", "s"+string(rune('0'+s))+"r4c5")
		if want := (s + 1) % 4; g.Turn() != want {
			t.Fatalf("after seat %d turn = %d", s, g.Turn())
		}
	}
	if g.Round() != 2 || g.Ply() != 4 {
		t.Fatalf("round %d ply %d", g.Round(), g.Ply())
	}
}

func TestPlayRejectsWrongSeat(t *testing.T) {
	g, _ := NewGame(4, false)
	if _, err := g.Play(1, mvs(t, g, "s1r2c5", "s1r3c5")); !errors.Is(err, ErrNotYourTurn) {
		t.Fatalf("err = %v", err)
	}
	if _, err := g.Play(0, mvs(t, g, "s0r2c5", "s0r5c5")); !errors.Is(err, ErrIllegal) {
		t.Fatalf("err = %v", err)
	}
	g.Eliminate(2, "resign")
	if _, err := g.Play(2, mvs(t, g, "s2r2c5", "s2r3c5")); !errors.Is(err, ErrPlayerOut) {
		t.Fatalf("err = %v", err)
	}
	if g.Ply() != 0 || g.Turn() != 0 {
		t.Fatal("rejected moves changed the game")
	}
}

func TestPawnCrossesThenGoesOutward(t *testing.T) {
	g := setup(t, 4, false, 0, "K0 s0r1c5", "K1 s1r1c3", "K2 s2r1c3", "K3 s3r1c3", "P0 s0r6c5")
	play(t, g, 0, "s0r6c5", "s2r6c5")
	g.turn = 0
	if got := targets(t, g, "s2r6c5"); !slices.Equal(got, []string{"s2r5c5"}) {
		t.Fatalf("crossed pawn moves %v, want outward only", got)
	}
}

func TestPromotionOnFarEdge(t *testing.T) {
	g := setup(t, 4, false, 0, "K0 s0r1c5", "K1 s1r1c3", "K2 s2r1c3", "K3 s3r1c3", "X0 s2r2c6", "P0 s0r3c6")
	var promos []byte
	for _, m := range g.LegalMoves() {
		if g.b.Cells[m.From].ID == "s2r2c6" {
			promos = append(promos, m.Promo)
		}
	}
	slices.Sort(promos)
	if string(promos) != "BNQR" {
		t.Fatalf("promotions %q", promos)
	}
	if _, err := g.Play(0, mvs(t, g, "s2r2c6", "s2r1c6")); !errors.Is(err, ErrIllegal) {
		t.Fatalf("promotion without piece: %v", err)
	}
	m := mvs(t, g, "s2r2c6", "s2r1c6")
	m.Promo = 'N'
	ev, err := g.Play(0, m)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(ev, func(e contracts.GameEvent) bool { return e.K == "promote" && *e.Piece == "N" && *e.Cell == "s2r1c6" }) {
		t.Fatalf("no promote event: %+v", ev)
	}
	// an uncrossed pawn never promotes, even on row 6
	if slices.ContainsFunc(g.LegalMoves(), func(m Move) bool { return m.Promo != 0 }) {
		t.Fatal("unexpected promotion")
	}
}

func castlingGame(t *testing.T, extra ...string) *Game {
	return setup(t, 4, false, 0, append([]string{"K0 s0r1c5", "R0 s0r1c2", "R0 s0r1c9", "K1 s1r1c5", "K2 s2r1c5", "K3 s3r1c5"}, extra...)...)
}

func TestCastling(t *testing.T) {
	g := castlingGame(t)
	if got := targets(t, g, "s0r1c5"); !slices.Contains(got, "s0r1c3") || !slices.Contains(got, "s0r1c7") {
		t.Fatalf("king moves %v lack castling", got)
	}
	play(t, g, 0, "s0r1c5", "s0r1c3")
	if p := g.sq[idx(t, g.b, "s0r1c4")]; p == nil || p.typ != 'R' {
		t.Fatal("rook did not jump to c4")
	}
	// c4 is attacked through the centre by seat 2's rook: short castling is illegal, long is fine
	g = castlingGame(t, "R2 s2r3c4")
	got := targets(t, g, "s0r1c5")
	if slices.Contains(got, "s0r1c3") || !slices.Contains(got, "s0r1c7") {
		t.Fatalf("king moves %v", got)
	}
	// a king that has moved cannot castle
	g = castlingGame(t)
	g.sq[idx(t, g.b, "s0r1c5")].moved = true
	if slices.Contains(targets(t, g, "s0r1c5"), "s0r1c7") {
		t.Fatal("moved king castled")
	}
}
