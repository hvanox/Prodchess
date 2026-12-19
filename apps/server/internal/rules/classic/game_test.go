package classic

import (
	"errors"
	"slices"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
)

func mv(s string) contracts.LegalMove {
	m := contracts.LegalMove{From: contracts.CellID(s[0:2]), To: contracts.CellID(s[2:4])}
	if len(s) == 5 {
		p := contracts.PieceType(s[4:5])
		m.Promo = &p
	}
	return m
}

func play(t *testing.T, g *Game, moves ...string) Result {
	t.Helper()
	var r Result
	for _, s := range moves {
		var err error
		if r, err = g.Move(mv(s)); err != nil {
			t.Fatalf("%s: %v", s, err)
		}
	}
	return r
}

func hasMove(g *Game, s string) bool {
	want := mv(s)
	return slices.ContainsFunc(g.LegalMoves(), func(m contracts.LegalMove) bool {
		return m.From == want.From && m.To == want.To && (m.Promo == nil) == (want.Promo == nil) && (m.Promo == nil || *m.Promo == *want.Promo)
	})
}

func TestStartPosition(t *testing.T) {
	g := NewGame()
	if g.Turn() != 0 || len(g.LegalMoves()) != 20 || len(g.Pieces()) != 32 || g.Outcome().Over {
		t.Fatalf("turn=%d moves=%d pieces=%d", g.Turn(), len(g.LegalMoves()), len(g.Pieces()))
	}
	if !hasMove(g, "g1f3") || !hasMove(g, "e2e4") {
		t.Fatal("missing standard moves")
	}
}

func TestScholarsMate(t *testing.T) {
	g := NewGame()
	r := play(t, g, "e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7")
	if !r.Check || r.Captured == nil || *r.Captured != "P" {
		t.Fatalf("result %+v", r)
	}
	o := g.Outcome()
	if !o.Over || o.Winner == nil || *o.Winner != 0 || o.Reason != "checkmate" {
		t.Fatalf("outcome %+v", o)
	}
	if len(g.LegalMoves()) != 0 {
		t.Fatal("moves listed after mate")
	}
}

func TestNoMovesAfterMate(t *testing.T) {
	g := NewGame()
	play(t, g, "f2f3", "e7e5", "g2g4", "d8h4")
	if _, err := g.Move(mv("a2a3")); !errors.Is(err, ErrIllegal) {
		t.Fatalf("err = %v", err)
	}
}

func TestMoveOpponentPiece(t *testing.T) {
	if _, err := NewGame().Move(mv("e7e5")); !errors.Is(err, ErrIllegal) {
		t.Fatalf("err = %v", err)
	}
}

func TestStalemate(t *testing.T) {
	g, err := FromFEN("k7/8/8/8/8/8/8/1Q5K w - - 0 1")
	if err != nil {
		t.Fatal(err)
	}
	play(t, g, "b1b6")
	if o := g.Outcome(); !o.Over || o.Winner != nil || o.Reason != "stalemate" {
		t.Fatalf("outcome %+v", o)
	}
}

func TestThreefoldDraw(t *testing.T) {
	g := NewGame()
	play(t, g, "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1")
	if g.Outcome().Over {
		t.Fatal("over too early")
	}
	play(t, g, "f6g8")
	if o := g.Outcome(); !o.Over || o.Winner != nil || o.Reason != "threefold" {
		t.Fatalf("outcome %+v", o)
	}
}

func TestPromotionRequiresPiece(t *testing.T) {
	g, _ := FromFEN("8/P6k/8/8/8/8/8/K7 w - - 0 1")
	if _, err := g.Move(mv("a7a8")); !errors.Is(err, ErrIllegal) {
		t.Fatalf("promotion without piece: err = %v", err)
	}
	for _, p := range []string{"Q", "R", "B", "N"} {
		if !hasMove(g, "a7a8"+p) {
			t.Fatalf("missing promotion to %s", p)
		}
	}
	play(t, g, "a7a8N")
	if !slices.ContainsFunc(g.Pieces(), func(p contracts.Piece) bool { return p.Cell == "a8" && p.Type == "N" && p.Seat == 0 }) {
		t.Fatal("no knight on a8")
	}
}

func TestCastlingListed(t *testing.T) {
	g, _ := FromFEN("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
	if !hasMove(g, "e1g1") || !hasMove(g, "e1c1") {
		t.Fatal("castling missing")
	}
	play(t, g, "e1g1")
	if !slices.ContainsFunc(g.Pieces(), func(p contracts.Piece) bool { return p.Cell == "f1" && p.Type == "R" }) {
		t.Fatal("rook did not move")
	}
}

func TestEnPassant(t *testing.T) {
	g := NewGame()
	play(t, g, "e2e4", "a7a6", "e4e5", "d7d5")
	r := play(t, g, "e5d6")
	if r.Captured == nil || *r.Captured != "P" {
		t.Fatalf("en passant capture not reported: %+v", r)
	}
}

func TestReplay(t *testing.T) {
	moves := []contracts.LegalMove{mv("e2e4"), mv("c7c5"), mv("g1f3")}
	g, err := Replay(moves)
	if err != nil {
		t.Fatal(err)
	}
	want := NewGame()
	play(t, want, "e2e4", "c7c5", "g1f3")
	if g.FEN() != want.FEN() || g.Turn() != 1 {
		t.Fatalf("replay %s != %s", g.FEN(), want.FEN())
	}
	if _, err := Replay([]contracts.LegalMove{mv("e2e5")}); err == nil {
		t.Fatal("replay accepted illegal move")
	}
}
