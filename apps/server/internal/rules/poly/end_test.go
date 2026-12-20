package poly

import (
	"errors"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
)

func places(rs []contracts.SeatResult) map[int]int {
	m := map[int]int{}
	for _, r := range rs {
		m[r.Seat] = r.Place
	}
	return m
}

func TestCapturePoints(t *testing.T) {
	for typ, want := range map[string]int{"P": 1, "N": 3, "B": 3, "R": 5, "Q": 9} {
		g := setup(t, 4, false, 0, "K0 s0r1c5", "K1 s1r1c5", "K2 s2r1c3", "K3 s3r1c3", "Q0 s0r4c5", typ+"1 s0r5c5")
		ev := play(t, g, 0, "s0r4c5", "s0r5c5")
		if g.Points(0) != want {
			t.Errorf("%s: points %d, want %d", typ, g.Points(0), want)
		}
		if c := findEvent(ev, "capture", 0); c == nil || *c.Points != want || *c.Victim != 1 || string(*c.Piece) != typ {
			t.Errorf("%s: capture event %+v", typ, c)
		}
	}
}

func TestLastSurvivorBonus(t *testing.T) {
	g, _ := NewGame(3, false)
	g.Eliminate(1, "resign")
	if g.Over() || g.Results() != nil {
		t.Fatal("over too early")
	}
	g.Eliminate(2, "flag")
	if !g.Over() || g.EndReason() != "last_alive" || g.Points(0) != 20 {
		t.Fatalf("over=%v reason=%s points=%d", g.Over(), g.EndReason(), g.Points(0))
	}
	if p := places(g.Results()); p[0] != 1 || p[2] != 2 || p[1] != 3 {
		t.Fatalf("places %v", p)
	}
}

func TestPlacesTieBreakBySurvival(t *testing.T) {
	g, _ := NewGame(4, false)
	g.seats[1].points = 9 // outscores later-surviving seats despite going out first
	for _, s := range []int{1, 2, 3} {
		g.Eliminate(s, "resign")
	}
	if p := places(g.Results()); p[0] != 1 || p[1] != 2 || p[3] != 3 || p[2] != 4 {
		t.Fatalf("places %v", p)
	}
}

func playRound(t *testing.T, g *Game, row int) {
	t.Helper()
	for s := range 4 {
		sec := "s" + string(rune('0'+s))
		play(t, g, s, sec+"r2c"+string(rune('0'+row)), sec+"r3c"+string(rune('0'+row)))
	}
}

func TestRoundLimit(t *testing.T) {
	g, _ := NewGame(4, false)
	g.round = RoundLimit
	playRound(t, g, 5)
	if !g.Over() || g.EndReason() != "round_limit" || g.Round() != RoundLimit {
		t.Fatalf("over=%v reason=%s round=%d", g.Over(), g.EndReason(), g.Round())
	}
	for s, pl := range places(g.Results()) {
		if pl != 1 || g.Points(s) != 0 {
			t.Fatalf("equal game: seat %d place %d points %d", s, pl, g.Points(s))
		}
	}
}

func TestNoMovesAfterGameOver(t *testing.T) {
	g, _ := NewGame(4, false)
	g.round = RoundLimit
	playRound(t, g, 6)
	if _, err := g.Play(g.Turn(), mvs(t, g, "s0r2c4", "s0r3c4")); !errors.Is(err, ErrGameOver) {
		t.Fatalf("err %v", err)
	}
	if len(g.LegalMoves()) != 0 {
		t.Fatal("moves after game over")
	}
}

func TestTeamWin(t *testing.T) {
	g, _ := NewGame(4, true)
	g.Eliminate(1, "resign")
	if g.Over() {
		t.Fatal("team still has a player")
	}
	g.Eliminate(3, "disconnect")
	if !g.Over() || g.EndReason() != "team_win" {
		t.Fatalf("over=%v reason=%s", g.Over(), g.EndReason())
	}
	if p := places(g.Results()); p[0] != 1 || p[2] != 1 || p[1] != 2 || p[3] != 2 {
		t.Fatalf("places %v", p)
	}
	if g.Points(0) != 0 {
		t.Fatal("survivor bonus in team mode")
	}
}

func TestTeamRoundLimitBySum(t *testing.T) {
	g, _ := NewGame(4, true)
	g.seats[0].points, g.seats[1].points, g.seats[3].points = 9, 5, 5
	g.round = RoundLimit
	playRound(t, g, 5)
	if p := places(g.Results()); p[1] != 1 || p[3] != 1 || p[0] != 2 || p[2] != 2 {
		t.Fatalf("places %v", p)
	}
}

func TestNewGameRejectsOddTeams(t *testing.T) {
	if _, err := NewGame(5, true); err == nil {
		t.Fatal("teams with 5 seats accepted")
	}
}
