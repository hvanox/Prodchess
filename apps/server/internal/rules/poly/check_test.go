package poly

import (
	"errors"
	"slices"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
)

func findEvent(ev []contracts.GameEvent, k string, seat int) *contracts.GameEvent {
	for i := range ev {
		if ev[i].K == k && ev[i].Seat == seat {
			return &ev[i]
		}
	}
	return nil
}

func wantOut(t *testing.T, ev []contracts.GameEvent, seat int, reason string, by *int, points int) {
	t.Helper()
	e := findEvent(ev, "out", seat)
	if e == nil || *e.Reason != reason || *e.Points != points {
		t.Fatalf("out event for %d: %+v (all %+v)", seat, e, ev)
	}
	got, _ := e.OutBy()
	if (got == nil) != (by == nil) || (got != nil && *got != *by) {
		t.Fatalf("out by = %v, want %v", got, by)
	}
}

func seatPtr(s int) *int { return &s }

// Seat 0's king is checked along ring 4 by seat 1 and through the centre by seat 3:
// only the four diagonal steps escape both.
func checkedKing(t *testing.T, teams bool, fileRook string) *Game {
	return setup(t, 4, teams, 0, "K0 s0r4c5", "R1 s1r4c5", fileRook+" s2r6c5", "K1 s1r1c5", "K2 s2r1c3", "K3 s3r1c3")
}

func TestMustEscapeAllChecks(t *testing.T) {
	g := checkedKing(t, false, "R3")
	if by := g.checkers(0); len(by) != 2 {
		t.Fatalf("checkers %v", by)
	}
	got := targets(t, g, "")
	if want := sorted("s0r5c4", "s0r5c6", "s0r3c4", "s0r3c6"); !slices.Equal(got, want) {
		t.Fatalf("moves %v, want %v", got, want)
	}
}

func TestAllyDoesNotCheck(t *testing.T) {
	g := checkedKing(t, true, "R2") // seat 2 is seat 0's teammate
	got := targets(t, g, "")
	if want := sorted("s0r5c4", "s0r5c6", "s0r3c4", "s0r3c6", "s0r5c5", "s0r3c5"); !slices.Equal(got, want) {
		t.Fatalf("moves %v, want %v", got, want)
	}
}

func TestCannotCaptureAlly(t *testing.T) {
	g := setup(t, 4, true, 0, "K0 s0r1c5", "R0 s0r4c5", "N2 s0r4c7", "B1 s0r4c3", "K1 s1r1c5", "K2 s2r1c3", "K3 s3r1c3")
	got := targets(t, g, "s0r4c5")
	if slices.Contains(got, "s0r4c7") || !slices.Contains(got, "s0r4c3") || !slices.Contains(got, "s0r4c6") {
		t.Fatalf("rook moves %v", got)
	}
}

func TestPinnedPieceCannotMove(t *testing.T) {
	g := setup(t, 4, false, 0, "K0 s0r4c5", "B0 s0r4c6", "R1 s0r4c8", "P0 s0r4c3", "K1 s1r1c5", "K2 s2r1c3", "K3 s3r1c3")
	if got := targets(t, g, "s0r4c6"); len(got) != 0 {
		t.Fatalf("pinned bishop moves %v", got)
	}
}

// Seat 0 uncovers seat 1's rook onto seat 2's king; seat 1 moves before seat 2 and takes it.
func TestKingCapture(t *testing.T) {
	g := setup(t, 4, false, 0, "K0 s0r1c5", "K1 s1r1c5", "K2 s2r4c5", "K3 s3r1c5",
		"R1 s2r4c1", "N0 s2r4c3", "P3 s3r4c5")
	if g.InCheck(2) {
		t.Fatal("seat 2 in check before the move")
	}
	ev := play(t, g, 0, "s2r4c3", "s2r2c2")
	if e := findEvent(ev, "check", 2); e == nil {
		t.Fatalf("no check event: %+v", ev)
	} else if by, _ := e.CheckBy(); !slices.Equal(by, []int{1}) {
		t.Fatalf("check by %v", by)
	}
	ev = play(t, g, 1, "s2r4c1", "s2r4c5")
	wantOut(t, ev, 2, "king_captured", seatPtr(1), 20)
	if c := findEvent(ev, "capture", 1); c == nil || *c.Piece != "K" || *c.Victim != 2 {
		t.Fatalf("capture event %+v", ev)
	}
	if g.Alive(2) || g.Points(1) != 20 || g.Turn() != 3 {
		t.Fatalf("alive2=%v points1=%d turn=%d", g.Alive(2), g.Points(1), g.Turn())
	}
}

// Two rooks of seat 0 mate seat 1's king in the corner by the wall.
func TestMateAwardsChecker(t *testing.T) {
	g := setup(t, 4, false, 0, "K0 s0r1c5", "K1 s1r1c2", "K2 s2r1c5", "K3 s3r1c5", "R0 s1r2c9", "R0 s1r4c8")
	ev := play(t, g, 0, "s1r4c8", "s1r1c8")
	if findEvent(ev, "check", 1) == nil {
		t.Fatalf("no check event: %+v", ev)
	}
	wantOut(t, ev, 1, "mate", seatPtr(0), 20)
	if g.Points(0) != 20 || g.Turn() != 2 || g.Alive(1) {
		t.Fatalf("points %d turn %d", g.Points(0), g.Turn())
	}
}

func TestStalemateAwardsSelf(t *testing.T) {
	g := setup(t, 4, false, 0, "K0 s0r1c5", "K1 s1r1c2", "K2 s2r1c5", "K3 s3r1c5", "R0 s1r2c4", "N0 s1r5c5")
	ev := play(t, g, 0, "s1r5c5", "s1r3c4")
	wantOut(t, ev, 1, "stalemate", seatPtr(1), 20)
	if g.Points(1) != 20 || g.Points(0) != 0 || g.Turn() != 2 {
		t.Fatalf("points %d/%d turn %d", g.Points(0), g.Points(1), g.Turn())
	}
}

func TestResignGreysPieces(t *testing.T) {
	g, _ := NewGame(4, false)
	ev := g.Eliminate(2, "resign")
	wantOut(t, ev, 2, "resign", nil, 0)
	grey, king := 0, false
	for _, p := range g.Pieces() {
		if p.Seat == 2 {
			if p.Type == "K" {
				king = true
			}
			if p.Dead {
				grey++
			}
		}
	}
	if king || grey != 15 {
		t.Fatalf("king=%v grey=%d", king, grey)
	}
	// grey pieces block, can be taken for 0 points and never give check
	g = setup(t, 4, false, 0, "K0 s0r4c5", "R0 s0r4c2", "K1 s1r1c5", "K2 s2r1c3", "K3 s3r1c3", "Q2 s0r4c8", "N2 s0r4c3", "P0 s0r4c4")
	g.Eliminate(2, "flag")
	if g.InCheck(0) {
		t.Fatal("grey queen gives check")
	}
	got := targets(t, g, "s0r4c2")
	if !slices.Contains(got, "s0r4c3") || slices.Contains(got, "s0r4c4") {
		t.Fatalf("rook moves %v", got)
	}
	ev = play(t, g, 0, "s0r4c2", "s0r4c3")
	if c := findEvent(ev, "capture", 0); c == nil || *c.Points != 0 {
		t.Fatalf("grey capture %+v", ev)
	}
	if g.Points(0) != 0 {
		t.Fatalf("points %d", g.Points(0))
	}
	if slices.ContainsFunc(g.LegalMoves(), func(m Move) bool { return g.sq[m.From].seat == 2 }) {
		t.Fatal("grey piece listed as movable")
	}
}

func TestResignOnOwnTurnPassesTurn(t *testing.T) {
	g, _ := NewGame(4, false)
	g.Eliminate(0, "resign")
	if g.Turn() != 1 {
		t.Fatalf("turn %d", g.Turn())
	}
	if _, err := g.Play(0, mvs(t, g, "s0r2c5", "s0r3c5")); !errors.Is(err, ErrPlayerOut) {
		t.Fatalf("err %v", err)
	}
}
