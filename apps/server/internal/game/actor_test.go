package game

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/prod-chess/server/internal/contracts"
)

func TestSnapshotForPlayerAndSpectator(t *testing.T) {
	e := newEnv(t, "ffa", 4, blitz)
	p := e.watch(t, 0)
	spec := e.watch(t, -1)
	snap := last[contracts.GameSnapshot](t, p, "game.snapshot")
	if snap.YourSeat == nil || *snap.YourSeat != 0 || len(snap.LegalMoves) != 20 || len(snap.Seats) != 4 || len(snap.Pieces) != 64 {
		t.Fatalf("player snapshot %+v", snap)
	}
	if snap.Seats[1].User.Username != "player1" || snap.Seats[1].Status != "alive" || snap.Seats[1].ClockMs != 180000 || snap.Seats[1].Team != nil {
		t.Fatalf("seat %+v", snap.Seats[1])
	}
	if snap.GameID != e.id || snap.Mode != "ffa" || snap.N != 4 || snap.Ply != 0 || snap.Round != 1 || snap.TurnSeat != 0 {
		t.Fatalf("snapshot header %+v", snap)
	}
	ss := last[contracts.GameSnapshot](t, spec, "game.snapshot")
	if ss.YourSeat != nil || len(ss.LegalMoves) != 0 {
		t.Fatalf("spectator snapshot yourSeat=%v moves=%d", ss.YourSeat, len(ss.LegalMoves))
	}
}

func TestTwoTabsSameMove(t *testing.T) {
	e := newEnv(t, "ffa", 4, blitz)
	tab1, tab2 := e.watch(t, 0), e.watch(t, 0)
	next := e.watch(t, 1)
	if s2 := last[contracts.GameSnapshot](t, tab2, "game.snapshot"); len(s2.LegalMoves) != 20 {
		t.Fatal("second tab lacks legal moves")
	}
	if err := e.move(0, 0, "s0r2c5", "s0r4c5"); err != nil {
		t.Fatal(err)
	}
	if err := e.move(0, 0, "s0r2c5", "s0r4c5"); !errors.Is(err, ErrStalePly) {
		t.Fatalf("second tab: %v", err)
	}
	for _, s := range []*fakeSink{tab1, tab2} {
		mv := last[contracts.GameMoved](t, s, "game.moved")
		if mv.Ply != 1 || mv.Move.From != "s0r2c5" || mv.TurnSeat != 1 || mv.LegalMoves != nil {
			t.Fatalf("moved %+v", mv)
		}
	}
	// 18, not 20: seat 0's queen now pins seat 1's c6 pawn through the centre
	if mv := last[contracts.GameMoved](t, next, "game.moved"); len(mv.LegalMoves) != 18 {
		t.Fatalf("next player got %d legal moves", len(mv.LegalMoves))
	}
	if n := len(e.store.games[e.id].Log); n != 1 {
		t.Fatalf("journal has %d records", n)
	}
}

func TestMoveErrors(t *testing.T) {
	e := newEnv(t, "ffa", 4, blitz)
	for i := range 4 {
		e.watch(t, i)
	}
	stranger := contracts.User{ID: "x", Username: "stranger"}
	cases := []struct {
		name string
		err  error
		want error
	}{
		{"anonymous", e.m.Move(nil, contracts.GameMove{GameID: e.id, From: "s0r2c5", To: "s0r3c5"}), ErrUnauthorized},
		{"no such game", e.m.Move(&e.users[0], contracts.GameMove{GameID: "g_nope", From: "s0r2c5", To: "s0r3c5"}), ErrNotFound},
		{"spectator", e.m.Move(&stranger, contracts.GameMove{GameID: e.id, From: "s0r2c5", To: "s0r3c5"}), ErrNotYourTurn},
		{"stale ply", e.move(0, 3, "s0r2c5", "s0r3c5"), ErrStalePly},
		{"not your turn", e.move(1, 0, "s1r2c5", "s1r3c5"), ErrNotYourTurn},
		{"illegal", e.move(0, 0, "s0r2c5", "s0r6c5"), ErrIllegal},
	}
	for _, c := range cases {
		if !errors.Is(c.err, c.want) {
			t.Errorf("%s: %v, want %v", c.name, c.err, c.want)
		}
	}
	if err := e.m.Resign(&e.users[2], e.id); err != nil {
		t.Fatal(err)
	}
	if err := e.move(2, 0, "s2r2c5", "s2r3c5"); !errors.Is(err, ErrPlayerOut) {
		t.Fatalf("out player: %v", err)
	}
	if err := e.m.Resign(&e.users[2], e.id); !errors.Is(err, ErrPlayerOut) {
		t.Fatalf("resign twice: %v", err)
	}
}

func TestClocksIncrement(t *testing.T) {
	e := newEnv(t, "ffa", 4, blitz)
	p0 := e.watch(t, 0)
	for i := 1; i < 4; i++ {
		e.watch(t, i)
	}
	playFirstRound(t, e)
	e.clock.Advance(10 * time.Second)
	if err := e.move(0, 4, "s0r1c3", "s0r3c4"); err != nil {
		t.Fatal(err)
	}
	mv := last[contracts.GameMoved](t, p0, "game.moved")
	if mv.ClocksMs[0] != 175000 || mv.ClocksMs[1] != 180000 {
		t.Fatalf("clocks %v", mv.ClocksMs)
	}
	e.clock.Advance(3 * time.Second)
	snap := last[contracts.GameSnapshot](t, e.watch(t, -1), "game.snapshot")
	if snap.Seats[1].ClockMs != 177000 || snap.Seats[0].ClockMs != 175000 {
		t.Fatalf("snapshot clocks %+v", snap.Seats)
	}
}

// playFirstRound makes every seat of a 4-seat FFA game play its first move (c5 pawn).
func playFirstRound(t *testing.T, e *env) {
	t.Helper()
	for s := range 4 {
		sec := "s" + string(rune('0'+s))
		if err := e.move(s, s, sec+"r2c5", sec+"r3c5"); err != nil {
			t.Fatalf("seat %d: %v", s, err)
		}
	}
}

func TestFlagEndsOneVsOne(t *testing.T) {
	e := newEnv(t, "1v1", 2, contracts.TimeControl{InitialSec: 30})
	w, b := e.watch(t, 0), e.watch(t, 1)
	_ = e.move(0, 0, "e2", "e4")
	_ = e.move(1, 1, "e7", "e5")
	e.clock.Advance(31 * time.Second)
	if err := e.move(0, 2, "g1", "f3"); !errors.Is(err, ErrPlayerOut) {
		t.Fatalf("move after flag: %v", err)
	}
	up := last[contracts.GameUpdate](t, b, "game.update")
	if len(up.Events) != 1 || *up.Events[0].Reason != "flag" || up.ClocksMs[0] != 0 {
		t.Fatalf("update %+v", up)
	}
	over := last[contracts.GameOver](t, w, "game.over")
	if over.Aborted || over.Results[1].Place != 1 || over.Results[0].Place != 2 {
		t.Fatalf("game over %+v", over)
	}
	if e.store.finished[e.id] == nil {
		t.Fatal("finish not stored")
	}
}

func TestFlagWhileDisconnected(t *testing.T) {
	e := newEnv(t, "1v1", 2, contracts.TimeControl{InitialSec: 30})
	w, b := e.watch(t, 0), e.watch(t, 1)
	_ = e.move(0, 0, "e2", "e4")
	_ = e.move(1, 1, "e7", "e5")
	_ = e.m.Unwatch(w, e.id) // white goes offline on its own clock
	e.clock.Advance(31 * time.Second)
	e.watch(t, -1) // any command processes due deadlines
	up := last[contracts.GameUpdate](t, b, "game.update")
	if *up.Events[0].Reason != "flag" {
		t.Fatalf("reason %s", *up.Events[0].Reason)
	}
}

func ffaAllOnline(t *testing.T) (*env, []*fakeSink) {
	e := newEnv(t, "ffa", 4, contracts.TimeControl{InitialSec: 600, IncrementSec: 0})
	var s []*fakeSink
	for i := range 4 {
		s = append(s, e.watch(t, i))
	}
	playFirstRound(t, e)
	for _, x := range s {
		x.take("")
	}
	return e, s
}

func TestDisconnectTimeout(t *testing.T) {
	e, s := ffaAllOnline(t)
	if err := e.m.Unwatch(s[1], e.id); err != nil {
		t.Fatal(err)
	}
	e.clock.Advance(59 * time.Second)
	e.watch(t, -1)
	if s[0].take("game.update") != nil {
		t.Fatal("knocked out too early")
	}
	e.clock.Advance(2 * time.Second)
	e.watch(t, -1)
	up := last[contracts.GameUpdate](t, s[0], "game.update")
	if up.Events[0].Seat != 1 || *up.Events[0].Reason != "disconnect" {
		t.Fatalf("update %+v", up)
	}
}

func TestReconnectWithinTimeout(t *testing.T) {
	e, s := ffaAllOnline(t)
	s[1].cancel() // closing the socket unsubscribes it
	waitFor(t, func() bool { return e.m.online(e.id, 1) == 0 })
	e.clock.Advance(30 * time.Second)
	e.watch(t, 1)
	e.clock.Advance(40 * time.Second)
	e.watch(t, -1)
	if s[0].take("game.update") != nil {
		t.Fatal("reconnected player was knocked out")
	}
}

func TestNeverConnectedPlayerTimesOut(t *testing.T) {
	e := newEnv(t, "ffa", 3, contracts.TimeControl{InitialSec: 600})
	s0 := e.watch(t, 0)
	e.watch(t, 1)
	_ = e.move(0, 0, "s0r2c5", "s0r3c5")
	_ = e.move(1, 1, "s1r2c5", "s1r3c5")
	e.clock.Advance(31 * time.Second) // seat 2's first-move window
	e.watch(t, -1)
	up := last[contracts.GameUpdate](t, s0, "game.update")
	if up.Events[0].Seat != 2 || *up.Events[0].Reason != "no_first_move" {
		t.Fatalf("update %+v", up)
	}
}

func TestResignBroadcastsUpdate(t *testing.T) {
	e, s := ffaAllOnline(t)
	if err := e.m.Resign(&e.users[2], e.id); err != nil {
		t.Fatal(err)
	}
	up := last[contracts.GameUpdate](t, s[3], "game.update")
	if up.TurnSeat != 0 || up.Ply != 4 || *up.Events[0].Reason != "resign" || up.LegalMoves != nil {
		t.Fatalf("update %+v", up)
	}
	if up0 := last[contracts.GameUpdate](t, s[0], "game.update"); len(up0.LegalMoves) == 0 {
		t.Fatal("player to move did not get legal moves")
	}
	recs := e.store.games[e.id].Log
	if r := recs[len(recs)-1]; r.Kind != "out" || r.Reason != "resign" {
		t.Fatalf("journal %+v", recs)
	}
}

func TestGameOverFrame(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	w, b := e.watch(t, 0), e.watch(t, 1)
	for i, m := range [][2]string{{"f2", "f3"}, {"e7", "e5"}, {"g2", "g4"}, {"d8", "h4"}} {
		if err := e.move(i%2, i, m[0], m[1]); err != nil {
			t.Fatalf("%v: %v", m, err)
		}
	}
	over := last[contracts.GameOver](t, w, "game.over")
	if over.Results[1].Place != 1 {
		t.Fatalf("results %+v", over.Results)
	}
	if err := e.move(1, 4, "a7", "a6"); !errors.Is(err, ErrIllegal) {
		t.Fatalf("move after game over: %v", err)
	}
	if snap := last[contracts.GameSnapshot](t, e.watch(t, 1), "game.snapshot"); len(snap.LegalMoves) != 0 || snap.Seats[0].Status != "out" {
		t.Fatalf("final snapshot %+v", snap)
	}
	_ = b
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	for range 200 {
		if cond() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("condition not reached")
}

func TestFlagAgainstBareKingIsDraw(t *testing.T) {
	e := &env{clock: newFakeClock(), store: newMemStore(), users: users(2)}
	e.m = NewManager(e.store, e.clock)
	e.m.newEngine = func(contracts.Mode, int) (Engine, error) {
		return newClassicEngine("4k3/4p3/8/8/8/8/8/2B1K3 w - - 0 1") // white K+B cannot mate
	}
	id, err := e.m.Create(t.Context(), Spec{Mode: "1v1", TimeControl: contracts.TimeControl{InitialSec: 30}, Players: e.users})
	if err != nil {
		t.Fatal(err)
	}
	e.id = id
	w, b := e.watch(t, 0), e.watch(t, 1)
	for i, m := range [][2]string{{"e1", "d1"}, {"e8", "d8"}, {"d1", "e1"}} {
		if err := e.move(i%2, i, m[0], m[1]); err != nil {
			t.Fatal(err)
		}
	}
	e.clock.Advance(31 * time.Second) // black's flag falls
	e.watch(t, -1)
	up := last[contracts.GameUpdate](t, w, "game.update")
	if up.Events[0].Seat != 1 || *up.Events[0].Reason != "flag" {
		t.Fatalf("update %+v", up)
	}
	over := last[contracts.GameOver](t, b, "game.over")
	if over.Aborted || over.Results[0].Place != 1 || over.Results[1].Place != 1 {
		t.Fatalf("want draw, game over %+v", over)
	}
	if r := e.store.finished[e.id]; r == nil || r[1].Place != 1 {
		t.Fatalf("stored results %+v", r)
	}
	if snap := last[contracts.GameSnapshot](t, e.watch(t, 1), "game.snapshot"); snap.Seats[0].Status != "alive" || snap.Seats[1].Status != "alive" {
		t.Fatalf("draw statuses %+v", snap.Seats)
	}
}

func TestSpectatorFollowsLiveGame(t *testing.T) {
	e := newEnv(t, "ffa", 4, blitz)
	for i := range 4 {
		e.watch(t, i)
	}
	spec := e.watch(t, -1)
	if err := e.move(0, 0, "s0r2c5", "s0r4c5"); err != nil {
		t.Fatal(err)
	}
	mv := last[contracts.GameMoved](t, spec, "game.moved")
	if mv.Ply != 1 || mv.LegalMoves != nil {
		t.Fatalf("spectator frame %+v", mv)
	}
	_ = e.m.Resign(&e.users[3], e.id)
	if up := last[contracts.GameUpdate](t, spec, "game.update"); *up.Events[0].Reason != "resign" {
		t.Fatalf("spectator update %+v", up)
	}
}

func TestWatchFinishedGameSendsResult(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	if err := e.m.Resign(&e.users[0], e.id); err != nil {
		t.Fatal(err)
	}
	s := e.watch(t, 1) // e.g. a page reload after the game
	if snap := last[contracts.GameSnapshot](t, s, "game.snapshot"); snap.Seats[0].Status != "out" {
		t.Fatalf("snapshot %+v", snap.Seats)
	}
	if over := last[contracts.GameOver](t, s, "game.over"); over.Results[1].Place != 1 || over.Results[0].Place != 2 || over.Draw != "" {
		t.Fatalf("game over %+v", over)
	}
}

// The server can stop between journaling the last move and storing the result.
func TestRecoverStoresResultOfDecidedGame(t *testing.T) {
	for _, reason := range []string{"resign", "no_first_move"} {
		e := newEnv(t, "1v1", 2, blitz)
		if err := e.store.Append(context.Background(), e.id, LogRecord{Seq: 1, Kind: "out", Seat: 0, Reason: reason, ClocksMs: []int64{180000, 180000}}); err != nil {
			t.Fatal(err)
		}
		m := NewManager(e.store, e.clock)
		if n, err := m.Recover(context.Background()); n != 1 || err != nil {
			t.Fatalf("recovered %d, %v", n, err)
		}
		s := newSink()
		if err := m.Watch(s, nil, e.id); err != nil {
			t.Fatal(err)
		}
		over := last[contracts.GameOver](t, s, "game.over")
		if len(e.store.finished[e.id]) != 2 || over.Aborted != (reason == "no_first_move") || e.store.aborted[e.id] != over.Aborted {
			t.Fatalf("%s: stored %+v, over %+v", reason, e.store.finished[e.id], over)
		}
	}
}

func TestDrawReason(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	s := e.watch(t, -1)
	shuffle := [][2]string{{"g1", "f3"}, {"g8", "f6"}, {"f3", "g1"}, {"f6", "g8"}}
	for i := range 8 {
		if err := e.move(i%2, i, shuffle[i%4][0], shuffle[i%4][1]); err != nil {
			t.Fatalf("ply %d: %v", i, err)
		}
	}
	if over := last[contracts.GameOver](t, s, "game.over"); over.Draw != "threefold" || over.Results[0].Place != 1 || over.Results[1].Place != 1 {
		t.Fatalf("game over %+v", over)
	}
}

func TestJournalKeepsMates(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	foolsMate(t, e.m, e.users, e.id)
	log := e.store.games[e.id].Log
	if o := log[len(log)-1].Outs; len(o) != 1 || o[0] != (Out{Seat: 0, Reason: "mate"}) {
		t.Fatalf("outs %+v", o)
	}
}

func TestStopKeepsGamesForTheNextServer(t *testing.T) {
	e := newEnv(t, "1v1", 2, blitz)
	if err := e.move(0, 0, "e2", "e4"); err != nil {
		t.Fatal(err)
	}
	e.m.Stop()
	if err := e.move(1, 1, "e7", "e5"); err != ErrNotFound {
		t.Fatalf("move after stop: %v", err)
	}
	m := NewManager(e.store, e.clock)
	if n, err := m.Recover(context.Background()); n != 1 || err != nil {
		t.Fatalf("recovered %d, %v", n, err)
	}
	if err := m.Move(&e.users[1], contracts.GameMove{GameID: e.id, From: "e7", To: "e5", Ply: 1}); err != nil {
		t.Fatalf("move on the next server: %v", err)
	}
}
