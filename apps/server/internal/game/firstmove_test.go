package game

import (
	"testing"
	"time"

	"github.com/prod-chess/server/internal/contracts"
)

func TestClockStartsAfterFirstMove(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	w, _ := e.watch(t, 0), e.watch(t, 1)
	e.clock.Advance(20 * time.Second) // thinking over the first move costs nothing
	if err := e.move(0, 0, "e2", "e4"); err != nil {
		t.Fatal(err)
	}
	if mv := last[contracts.GameMoved](t, w, "game.moved"); mv.ClocksMs[0] != 180000 || mv.ClocksMs[1] != 180000 {
		t.Fatalf("after white's first move %v", mv.ClocksMs)
	}
	e.clock.Advance(10 * time.Second)
	if err := e.move(1, 1, "e7", "e5"); err != nil {
		t.Fatal(err)
	}
	e.clock.Advance(4 * time.Second)
	if err := e.move(0, 2, "g1", "f3"); err != nil {
		t.Fatal(err)
	}
	mv := last[contracts.GameMoved](t, w, "game.moved")
	if mv.ClocksMs[0] != 181000 || mv.ClocksMs[1] != 180000 {
		t.Fatalf("clocks %v, want white 180-4+5, black untouched", mv.ClocksMs)
	}
}

func TestFirstMoveTimeoutAborts1v1(t *testing.T) {
	for _, late := range []int{0, 1} {
		e := newEnv(t, "1v1", 2, blitz)
		w, b := e.watch(t, 0), e.watch(t, 1)
		if late == 1 {
			_ = e.move(0, 0, "e2", "e4")
		}
		e.clock.Advance(29 * time.Second)
		e.watch(t, -1)
		if w.take("game.over") != nil {
			t.Fatal("aborted before 30 s")
		}
		e.clock.Advance(2 * time.Second)
		e.watch(t, -1)
		up := last[contracts.GameUpdate](t, b, "game.update")
		if up.Events[0].Seat != late || *up.Events[0].Reason != "no_first_move" {
			t.Fatalf("late=%d update %+v", late, up)
		}
		over := last[contracts.GameOver](t, w, "game.over")
		if !over.Aborted || over.Results[0].Place != 1 || over.Results[1].Place != 1 {
			t.Fatalf("late=%d game over %+v", late, over)
		}
		if !e.store.aborted[e.id] {
			t.Fatal("abort not stored")
		}
	}
}

func TestFirstMoveTimeoutKnocksOutInFFA(t *testing.T) {
	e := newEnv(t, "ffa", 4, blitz)
	s := []*fakeSink{e.watch(t, 0), e.watch(t, 1), e.watch(t, 2), e.watch(t, 3)}
	_ = e.move(0, 0, "s0r2c5", "s0r3c5")
	e.clock.Advance(31 * time.Second) // seat 1 never moves
	e.watch(t, -1)
	up := last[contracts.GameUpdate](t, s[0], "game.update")
	if up.Events[0].Seat != 1 || *up.Events[0].Reason != "no_first_move" || up.TurnSeat != 2 {
		t.Fatalf("update %+v", up)
	}
	if s[2].take("game.over") != nil {
		t.Fatal("FFA game must go on")
	}
	// seat 2's window opened when seat 1's ended (30 s), not at game start
	e.clock.Advance(28 * time.Second)
	if err := e.move(2, 1, "s2r2c5", "s2r3c5"); err != nil {
		t.Fatal(err)
	}
}

// A seat far down the turn order is not knocked out by the 60 s disconnect timer before its
// own first-move window has run.
func TestNeverConnectedWaitsForFirstMoveWindow(t *testing.T) {
	e := newEnv(t, "ffa", 6, contracts.TimeControl{InitialSec: 600})
	var s []*fakeSink
	for i := range 5 {
		s = append(s, e.watch(t, i)) // seat 5 never connects
	}
	for seat := range 5 {
		e.clock.Advance(20 * time.Second)
		sec := "s" + string(rune('0'+seat))
		if err := e.move(seat, seat, sec+"r2c5", sec+"r3c5"); err != nil {
			t.Fatalf("seat %d: %v", seat, err)
		}
	}
	// 100 s since start: well past 60 s, but seat 5's window only opened now
	e.clock.Advance(29 * time.Second)
	e.watch(t, -1)
	if s[0].take("game.update") != nil {
		t.Fatal("seat 5 knocked out before its first-move window ended")
	}
	e.clock.Advance(2 * time.Second)
	e.watch(t, -1)
	if up := last[contracts.GameUpdate](t, s[0], "game.update"); up.Events[0].Seat != 5 {
		t.Fatalf("update %+v", up)
	}
}

// Illegal moves must not buy more time for the first move.
func TestIllegalMovesDoNotExtendFirstMoveWindow(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	w := e.watch(t, 0)
	e.watch(t, 1)
	for range 3 {
		e.clock.Advance(9 * time.Second)
		if err := e.move(0, 0, "e2", "e5"); err != ErrIllegal {
			t.Fatalf("e2e5: %v", err)
		}
	}
	e.clock.Advance(4 * time.Second)
	e.watch(t, -1)
	if over := last[contracts.GameOver](t, w, "game.over"); !over.Aborted {
		t.Fatalf("game over %+v", over)
	}
}

// Someone else dropping out must not restart the window of the player to move either; the next
// player gets a full one.
func TestFirstMoveWindowOnlyRestartsWithTheTurn(t *testing.T) {
	e := newEnv(t, "ffa", 4, blitz)
	w := e.watch(t, 0)
	e.clock.Advance(20 * time.Second)
	if err := e.m.Resign(&e.users[2], e.id); err != nil {
		t.Fatal(err)
	}
	if up := last[contracts.GameUpdate](t, w, "game.update"); up.FirstMoveMs == nil || *up.FirstMoveMs != 10_000 {
		t.Fatalf("after the resignation: first-move window %v", up.FirstMoveMs)
	}
	e.clock.Advance(5 * time.Second)
	if snap := last[contracts.GameSnapshot](t, e.watch(t, 0), "game.snapshot"); *snap.FirstMoveMs != 5_000 {
		t.Fatalf("a reload shows %d ms", *snap.FirstMoveMs)
	}
	e.clock.Advance(6 * time.Second)
	e.watch(t, -1)
	up := last[contracts.GameUpdate](t, w, "game.update")
	if up.Events[0].Seat != 0 || *up.Events[0].Reason != "no_first_move" || up.TurnSeat != 1 {
		t.Fatalf("update %+v", up)
	}
	e.clock.Advance(28 * time.Second)
	e.watch(t, -1)
	if got := w.take("game.update"); got != nil {
		t.Fatalf("seat 1 lost its window early: %s", got[0].D)
	}
}
