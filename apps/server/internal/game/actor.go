package game

import (
	"context"
	"log/slog"
	"time"

	"github.com/prod-chess/server/internal/contracts"
)

// actor owns one game. Every field is touched only by its goroutine (run), via call.
type actor struct {
	id   string
	spec Spec
	eng  Engine
	m    *Manager

	started   time.Time
	clocks    []int64   // remaining ms; for the seat to move, as of turnStart
	turnStart time.Time // when the running clock was last settled
	subs      map[Sink]int
	online    []int       // open sockets per seat
	discoAt   []time.Time // disconnect deadline per seat, zero if online
	// firstMoved: the seat has made its first move, so its clock and disconnect timer run.
	firstMoved []bool
	aborted    bool // 1v1 cancelled: a player never made a first move
	seq        int
	overAt     time.Time
	chatLog    map[string][]time.Time // recent message times per user (rate limit)

	cmds chan func()
	quit chan struct{}
}

func newActor(m *Manager, g SavedGame, eng Engine) *actor {
	now := m.clock.Now()
	n := g.Spec.N
	a := &actor{
		id: g.ID, spec: g.Spec, eng: eng, m: m, started: g.StartedAt, turnStart: now,
		clocks: make([]int64, n), subs: map[Sink]int{}, online: make([]int, n), discoAt: make([]time.Time, n), firstMoved: make([]bool, n),
		seq: len(g.Log), cmds: make(chan func()), quit: make(chan struct{}),
	}
	for i := range a.clocks {
		a.clocks[i] = int64(g.Spec.TimeControl.InitialSec) * 1000
	}
	if len(g.Log) > 0 {
		copy(a.clocks, g.Log[len(g.Log)-1].ClocksMs)
	}
	for _, r := range g.Log {
		if r.Kind == "move" {
			a.firstMoved[r.Seat] = true
		}
	}
	for i := range a.discoAt {
		a.discoAt[i] = now.Add(m.DisconnectTimeout)
	}
	if eng.Over() {
		a.overAt = now
	}
	return a
}

func (a *actor) run() {
	for {
		select {
		case f := <-a.cmds:
			a.tick()
			f()
		case <-a.timer():
			a.tick()
		}
		if !a.overAt.IsZero() && !a.m.clock.Now().Before(a.overAt.Add(a.m.FinishedTTL)) {
			a.m.remove(a.id)
			close(a.quit)
			return
		}
	}
}

// call runs f on the actor goroutine and returns its result.
func (a *actor) call(f func() error) error {
	res := make(chan error, 1)
	select {
	case a.cmds <- func() { res <- f() }:
		return <-res
	case <-a.quit:
		return ErrNotFound
	}
}

func ms(d time.Duration) int64 { return d.Milliseconds() }

// ---- time ----

// nextDeadline is the earliest pending flag or disconnect (seat -1 if none).
func (a *actor) nextDeadline() (seat int, at time.Time, reason string) {
	seat = -1
	if a.eng.Over() {
		return
	}
	if t := a.eng.Turn(); a.eng.Alive(t) {
		if a.firstMoved[t] {
			seat, at, reason = t, a.turnStart.Add(time.Duration(a.clocks[t])*time.Millisecond), "flag"
		} else {
			seat, at, reason = t, a.turnStart.Add(a.m.FirstMoveTimeout), "first_move"
		}
	}
	// before its first move a seat is handled by the first-move window, not the disconnect timer
	for s, d := range a.discoAt {
		if !d.IsZero() && a.firstMoved[s] && a.eng.Alive(s) && (seat < 0 || d.Before(at)) {
			seat, at, reason = s, d, "disconnect"
		}
	}
	return
}

func (a *actor) timer() <-chan time.Time {
	if !a.overAt.IsZero() {
		return a.m.clock.After(a.overAt.Add(a.m.FinishedTTL).Sub(a.m.clock.Now()))
	}
	seat, at, _ := a.nextDeadline()
	if seat < 0 {
		return nil
	}
	return a.m.clock.After(at.Sub(a.m.clock.Now()))
}

// tick applies every deadline that has passed, in time order.
func (a *actor) tick() {
	now := a.m.clock.Now()
	for !a.eng.Over() {
		seat, at, reason := a.nextDeadline()
		if seat < 0 || at.After(now) {
			return
		}
		a.eliminate(seat, reason, at)
	}
}

// settle charges the running clock up to t.
func (a *actor) settle(t time.Time) {
	if a.eng.Over() {
		return
	}
	if turn := a.eng.Turn(); a.firstMoved[turn] {
		a.clocks[turn] = max(0, a.clocks[turn]-ms(t.Sub(a.turnStart)))
	}
	a.turnStart = t
}

func (a *actor) remaining(seat int, now time.Time) int64 {
	if !a.eng.Over() && seat == a.eng.Turn() && a.firstMoved[seat] {
		return max(0, a.clocks[seat]-ms(now.Sub(a.turnStart)))
	}
	return a.clocks[seat]
}

func (a *actor) clocksAt(now time.Time) []int64 {
	out := make([]int64, len(a.clocks))
	for i := range out {
		out[i] = a.remaining(i, now)
	}
	return out
}

// ---- commands ----

func (a *actor) seatOf(u *contracts.User) int {
	if u == nil {
		return -1
	}
	for i, p := range a.spec.Players {
		if p.ID == u.ID {
			return i
		}
	}
	return -1
}

func (a *actor) watch(s Sink, u *contracts.User) {
	if _, ok := a.subs[s]; !ok {
		seat := a.seatOf(u)
		a.subs[s] = seat
		if seat >= 0 {
			a.online[seat]++
			a.discoAt[seat] = time.Time{}
		}
		go func() {
			<-s.Context().Done()
			_ = a.call(func() error { a.unwatch(s); return nil })
		}()
	}
	_ = s.Send("game.snapshot", a.snapshot(a.subs[s]))
}

func (a *actor) unwatch(s Sink) {
	seat, ok := a.subs[s]
	if !ok {
		return
	}
	delete(a.subs, s)
	if seat >= 0 {
		a.online[seat]--
		if a.online[seat] == 0 && !a.eng.Over() && a.eng.Alive(seat) {
			a.discoAt[seat] = a.m.clock.Now().Add(a.m.DisconnectTimeout)
		}
	}
}

func (a *actor) move(u *contracts.User, mv contracts.GameMove) error {
	seat := a.seatOf(u)
	switch {
	case seat < 0:
		return ErrNotYourTurn
	case !a.eng.Alive(seat):
		return ErrPlayerOut
	case a.eng.Over():
		return ErrIllegal
	case mv.Ply != a.eng.Ply():
		return ErrStalePly
	case seat != a.eng.Turn():
		return ErrNotYourTurn
	}
	now := a.m.clock.Now()
	a.settle(now)
	lm := contracts.LegalMove{From: mv.From, To: mv.To, Promo: mv.Promo}
	ev, err := a.eng.Play(seat, lm)
	if err != nil {
		return err
	}
	if a.firstMoved[seat] {
		a.clocks[seat] += int64(a.spec.TimeControl.IncrementSec) * 1000
	}
	a.firstMoved[seat] = true
	a.record(LogRecord{Kind: "move", Seat: seat, From: mv.From, To: mv.To, Promo: mv.Promo, AtMs: ms(now.Sub(a.started)), ClocksMs: a.clocksAt(now)})
	a.broadcast(now, &contracts.MovedMove{Seat: seat, From: mv.From, To: mv.To, Promo: mv.Promo}, ev)
	a.finishIfOver(now)
	return nil
}

func (a *actor) resign(u *contracts.User) error {
	seat := a.seatOf(u)
	switch {
	case seat < 0:
		return ErrNotYourTurn
	case !a.eng.Alive(seat):
		return ErrPlayerOut
	case a.eng.Over():
		return ErrIllegal
	}
	a.eliminate(seat, "resign", a.m.clock.Now())
	return nil
}

// eliminate knocks seat out without a move at time t. reason "first_move" (missed the first-move
// window) is reported as "disconnect" and aborts a 1v1 game.
func (a *actor) eliminate(seat int, reason string, t time.Time) {
	a.settle(t)
	if reason == "first_move" {
		reason = "disconnect"
		a.aborted = a.spec.Mode == contracts.Mode1v1
	}
	if reason == "flag" {
		a.clocks[seat] = 0
	}
	a.discoAt[seat] = time.Time{}
	ev := a.eng.Eliminate(seat, reason)
	a.record(LogRecord{Kind: "out", Seat: seat, Reason: reason, AtMs: ms(t.Sub(a.started)), ClocksMs: a.clocksAt(t)})
	a.broadcast(t, nil, ev)
	a.finishIfOver(t)
}

func (a *actor) record(r LogRecord) {
	a.seq++
	r.Seq = a.seq
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := a.m.store.Append(ctx, a.id, r); err != nil {
		slog.Error("game journal write failed", "game", a.id, "seq", r.Seq, "err", err)
	}
}

func (a *actor) finishIfOver(t time.Time) {
	if !a.eng.Over() || !a.overAt.IsZero() {
		return
	}
	a.overAt = t
	results := a.eng.Results()
	if a.aborted {
		for i := range results {
			results[i].Place = 1
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := a.m.store.Finish(ctx, a.id, results, t, a.aborted); err != nil {
		slog.Error("game finish write failed", "game", a.id, "err", err)
	}
	for s := range a.subs {
		_ = s.Send("game.over", contracts.GameOver{GameID: a.id, Aborted: a.aborted, Results: results})
	}
}

// ---- frames ----

// broadcast sends game.moved (mv != nil) or game.update; legal moves go only to the seat to move.
func (a *actor) broadcast(now time.Time, mv *contracts.MovedMove, ev []contracts.GameEvent) {
	if ev == nil {
		ev = []contracts.GameEvent{}
	}
	turn := a.eng.Turn()
	var legal []contracts.LegalMove
	if !a.eng.Over() {
		legal = a.eng.LegalMoves()
	}
	clocks := a.clocksAt(now)
	for s, seat := range a.subs {
		var lm []contracts.LegalMove
		if seat == turn && legal != nil {
			lm = legal
		}
		if mv != nil {
			_ = s.Send("game.moved", contracts.GameMoved{GameID: a.id, Ply: a.eng.Ply(), Move: *mv, ClocksMs: clocks,
				TurnSeat: turn, Round: a.eng.Round(), LegalMoves: lm, Events: ev})
		} else {
			_ = s.Send("game.update", contracts.GameUpdate{GameID: a.id, Ply: a.eng.Ply(), ClocksMs: clocks,
				TurnSeat: turn, Round: a.eng.Round(), LegalMoves: lm, Events: ev})
		}
	}
}

func (a *actor) snapshot(seat int) contracts.GameSnapshot {
	now := a.m.clock.Now()
	snap := contracts.GameSnapshot{
		GameID: a.id, Mode: a.spec.Mode, N: a.spec.N, TimeControl: a.spec.TimeControl,
		Pieces: a.eng.Pieces(), TurnSeat: a.eng.Turn(), Ply: a.eng.Ply(), Round: a.eng.Round(),
		LegalMoves: []contracts.LegalMove{},
	}
	if snap.Pieces == nil {
		snap.Pieces = []contracts.Piece{}
	}
	teams := a.spec.Mode == contracts.Mode2v2 || a.spec.Mode == contracts.Mode4v4
	for i, u := range a.spec.Players {
		st := contracts.SeatState{Seat: i, User: u, Status: "alive", Points: a.eng.Points(i), ClockMs: a.remaining(i, now)}
		if !a.eng.Alive(i) {
			st.Status = "out"
		}
		if teams {
			st.Team = ptr(i % 2)
		}
		snap.Seats = append(snap.Seats, st)
	}
	if seat >= 0 {
		snap.YourSeat = ptr(seat)
		if !a.eng.Over() && seat == a.eng.Turn() && a.eng.Alive(seat) {
			snap.LegalMoves = a.eng.LegalMoves()
		}
	}
	return snap
}
