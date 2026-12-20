package game

import (
	"errors"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
)

func lm(from, to string) contracts.LegalMove {
	return contracts.LegalMove{From: contracts.CellID(from), To: contracts.CellID(to)}
}

func playAll(t *testing.T, e Engine, moves ...string) []contracts.GameEvent {
	t.Helper()
	var ev []contracts.GameEvent
	for _, s := range moves {
		var err error
		if ev, err = e.Play(e.Turn(), lm(s[:2], s[2:4])); err != nil {
			t.Fatalf("%s: %v", s, err)
		}
	}
	return ev
}

func TestNewEngineModes(t *testing.T) {
	for _, c := range []struct {
		mode  contracts.Mode
		n     int
		moves int
	}{{"1v1", 2, 20}, {"2v2", 4, 20}, {"4v4", 8, 20}, {"ffa", 5, 20}} {
		e, err := NewEngine(c.mode, c.n)
		if err != nil {
			t.Fatalf("%s: %v", c.mode, err)
		}
		if len(e.LegalMoves()) != c.moves || e.Turn() != 0 || e.Round() != 1 || e.Ply() != 0 {
			t.Fatalf("%s: moves %d", c.mode, len(e.LegalMoves()))
		}
	}
	for _, bad := range []struct {
		mode contracts.Mode
		n    int
	}{{"1v1", 4}, {"2v2", 8}, {"ffa", 2}, {"ffa", 9}, {"chess960", 2}} {
		if _, err := NewEngine(bad.mode, bad.n); err == nil {
			t.Fatalf("%s n=%d accepted", bad.mode, bad.n)
		}
	}
}

func TestClassicMateEvents(t *testing.T) {
	e, _ := NewEngine("1v1", 2)
	playAll(t, e, "f2f3", "e7e5", "g2g4")
	ev, err := e.Play(1, lm("d8", "h4"))
	if err != nil {
		t.Fatal(err)
	}
	var out *contracts.GameEvent
	for i := range ev {
		if ev[i].K == "out" {
			out = &ev[i]
		}
	}
	if out == nil || out.Seat != 0 || *out.Reason != "mate" {
		t.Fatalf("events %+v", ev)
	}
	if !e.Over() || e.Alive(0) || !e.Alive(1) {
		t.Fatal("state after mate")
	}
	r := e.Results()
	if r[0].Place != 2 || r[1].Place != 1 {
		t.Fatalf("results %+v", r)
	}
}

func TestClassicCapturePointsAndResign(t *testing.T) {
	e, _ := NewEngine("1v1", 2)
	ev := playAll(t, e, "e2e4", "d7d5", "e4d5")
	if len(ev) == 0 || ev[0].K != "capture" || *ev[0].Points != 1 || e.Points(0) != 1 {
		t.Fatalf("capture events %+v", ev)
	}
	if _, err := e.Play(0, lm("a2", "a3")); err == nil || err.Error() != "not_your_turn" {
		t.Fatalf("err %v", err)
	}
	ev = e.Eliminate(1, "resign")
	if len(ev) != 1 || *ev[0].Reason != "resign" || !e.Over() {
		t.Fatalf("resign %+v", ev)
	}
	if r := e.Results(); r[0].Place != 1 || r[1].Place != 2 || r[0].Points != 1 {
		t.Fatalf("results %+v", r)
	}
	if len(e.LegalMoves()) != 0 {
		t.Fatal("moves after resign")
	}
}

func TestPolyEngineByCellID(t *testing.T) {
	e, _ := NewEngine("ffa", 4)
	if _, err := e.Play(0, lm("s0r2c5", "s0r4c5")); err != nil {
		t.Fatal(err)
	}
	if e.Turn() != 1 || e.Ply() != 1 {
		t.Fatal("turn did not pass")
	}
	for _, bad := range []contracts.LegalMove{lm("zz", "s1r3c5"), lm("s1r2c5", "s1r6c5"), {From: "s1r2c5", To: "s1r3c5", Promo: ptr(contracts.PieceType("Q"))}} {
		if _, err := e.Play(1, bad); !errors.Is(err, ErrIllegal) {
			t.Fatalf("%+v: err %v", bad, err)
		}
	}
	found := false
	for _, m := range e.LegalMoves() {
		if m.From == "s1r2c5" && m.To == "s1r4c5" {
			found = true
		}
	}
	if !found {
		t.Fatal("legal moves not in cell ids")
	}
}

func classicFrom(t *testing.T, fen string) Engine {
	t.Helper()
	e, err := newClassicEngine(fen)
	if err != nil {
		t.Fatal(err)
	}
	return e
}

// FIDE 6.9: a flag loses unless the opponent cannot mate by any series of legal moves.
// Not mating material: bare king, king+knight, king+bishop. K+N+N can mate (helpmate).
func TestClassicFlagInsufficientMaterial(t *testing.T) {
	cases := []struct {
		name    string
		fen     string
		flagged int
		draw    bool
	}{
		{"opponent bare king", "4k3/8/8/8/8/8/8/Q3K3 b - - 0 1", 0, true},
		{"opponent K+N", "4k3/4p3/8/8/8/8/8/1N2K3 w - - 0 1", 1, true},
		{"opponent K+B", "4k3/4p3/8/8/8/8/8/2B1K3 w - - 0 1", 1, true},
		{"black opponent K+B, white flags", "2b1k3/8/8/8/8/8/PPPP4/4K3 w - - 0 1", 0, true},
		{"opponent K+N+N", "4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1", 1, false},
		{"opponent K+P", "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1", 1, false},
		{"opponent K+R", "4k3/8/8/8/8/8/8/R3K3 w - - 0 1", 1, false},
		{"opponent K+B+B", "4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1", 1, false},
		{"opponent K+B+N", "4k3/8/8/8/8/8/8/1NB1K3 w - - 0 1", 1, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := classicFrom(t, c.fen)
			ev := e.Eliminate(c.flagged, "flag")
			if len(ev) != 1 || ev[0].K != "out" || *ev[0].Reason != "flag" || ev[0].Seat != c.flagged {
				t.Fatalf("events %+v", ev)
			}
			if !e.Over() {
				t.Fatal("game not over")
			}
			r := e.Results()
			other := 1 - c.flagged
			if c.draw {
				if r[0].Place != 1 || r[1].Place != 1 || !e.Alive(0) || !e.Alive(1) {
					t.Fatalf("want draw, results %+v", r)
				}
			} else if r[other].Place != 1 || r[c.flagged].Place != 2 || e.Alive(c.flagged) {
				t.Fatalf("want win for %d, results %+v", other, r)
			}
		})
	}
}

// Resigning or disconnecting always loses, whatever the material.
func TestClassicResignWithBareOpponentLoses(t *testing.T) {
	for _, reason := range []string{"resign", "disconnect"} {
		e := classicFrom(t, "4k3/8/8/8/8/8/8/Q3K3 b - - 0 1")
		e.Eliminate(1, reason)
		if r := e.Results(); r[0].Place != 1 || r[1].Place != 2 {
			t.Fatalf("%s: results %+v", reason, r)
		}
	}
}
