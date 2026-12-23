package match

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/ws"
)

type qenv struct {
	q     *Queues
	games *fakeGames
	clock *fakeClock
	users []contracts.User
	sinks []*sink
}

func newQueues(t *testing.T, n int, ratings fixedRatings) *qenv {
	t.Helper()
	e := &qenv{games: &fakeGames{}, clock: &fakeClock{now: time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)}, users: users(n)}
	e.q = &Queues{RDB: newRedis(t), Games: e.games, Ratings: ratings, Clock: e.clock}
	for range n {
		e.sinks = append(e.sinks, newSink())
	}
	return e
}

func (e *qenv) join(t *testing.T, i int, q contracts.QueueJoin) {
	t.Helper()
	if err := e.q.Join(context.Background(), e.sinks[i], e.users[i], q); err != nil {
		t.Fatalf("join %d: %v", i, err)
	}
}

func (e *qenv) tick() { e.q.Tick(context.Background()) }

func TestQueue1v1Pairs(t *testing.T) {
	e := newQueues(t, 3, nil)
	for i := range 3 {
		e.join(t, i, qj("1v1", ""))
	}
	e.tick()
	if len(e.games.specs) != 1 {
		t.Fatalf("%d games", len(e.games.specs))
	}
	s := e.games.specs[0]
	if s.Mode != "1v1" || len(s.Players) != 2 || !s.Rated || s.TimeControl != blitz {
		t.Fatalf("spec %+v", s)
	}
	if e.sinks[0].matched() != "g_1" || e.sinks[1].matched() != "g_1" || e.sinks[2].matched() != "" {
		t.Fatal("wrong players matched (FIFO)")
	}
}

func TestQueueDifferentTimeControlsDoNotMix(t *testing.T) {
	e := newQueues(t, 2, nil)
	e.join(t, 0, qj("1v1", ""))
	other := qj("1v1", "")
	other.TimeControl = contracts.TimeControl{InitialSec: 60}
	e.join(t, 1, other)
	e.tick()
	if len(e.games.specs) != 0 {
		t.Fatal("matched across time controls")
	}
}

func TestQueueFFAFixedN(t *testing.T) {
	e := newQueues(t, 8, nil)
	for i := range 5 {
		e.join(t, i, qj("ffa", "6"))
	}
	e.clock.Advance(5 * time.Minute)
	e.tick()
	if len(e.games.specs) != 0 {
		t.Fatal("n=6 started with 5")
	}
	e.join(t, 5, qj("ffa", "6"))
	e.tick()
	if len(e.games.specs) != 1 || e.games.specs[0].N != 6 || len(e.games.specs[0].Players) != 6 {
		t.Fatalf("specs %+v", e.games.specs)
	}
}

func TestQueueFFAAnyWaits30s(t *testing.T) {
	e := newQueues(t, 5, nil)
	e.join(t, 0, qj("ffa", `"any"`))
	e.join(t, 1, qj("ffa", `"any"`))
	e.clock.Advance(31 * time.Second)
	e.tick()
	if len(e.games.specs) != 0 {
		t.Fatal("started with 2")
	}
	for i := 2; i < 5; i++ {
		e.join(t, i, qj("ffa", `"any"`))
	}
	e.tick() // the oldest has waited 31 s and 5 are waiting
	if len(e.games.specs) != 1 || e.games.specs[0].N != 5 || e.games.specs[0].Mode != "ffa" {
		t.Fatalf("specs %+v", e.games.specs)
	}
}

func TestQueueFFAAnyNotBefore30s(t *testing.T) {
	e := newQueues(t, 4, nil)
	for i := range 4 {
		e.join(t, i, qj("ffa", `"any"`))
	}
	e.clock.Advance(29 * time.Second)
	e.tick()
	if len(e.games.specs) != 0 {
		t.Fatal("started before 30 s")
	}
}

func TestQueueFFAAnyFullStartsNow(t *testing.T) {
	e := newQueues(t, 9, nil)
	for i := range 9 {
		e.join(t, i, qj("ffa", `"any"`))
	}
	e.tick()
	if len(e.games.specs) != 1 || e.games.specs[0].N != 8 || e.sinks[8].matched() != "" {
		t.Fatalf("specs %+v", e.games.specs)
	}
}

func TestQueueJoinValidation(t *testing.T) {
	e := newQueues(t, 1, nil)
	bad := []contracts.QueueJoin{
		qj("1v1", "4"), qj("2v2", `"any"`), qj("ffa", ""), qj("ffa", "5"), qj("ffa", "3"), qj("ffa", `"all"`), qj("chess960", ""),
		{Mode: "1v1", TimeControl: contracts.TimeControl{InitialSec: 0}},
		{Mode: "1v1", TimeControl: contracts.TimeControl{InitialSec: 60, IncrementSec: -1}},
	}
	for _, q := range bad {
		if err := e.q.Join(context.Background(), e.sinks[0], e.users[0], q); !errors.Is(err, ws.CodeError("bad_message")) {
			t.Errorf("%+v: %v", q, err)
		}
	}
}

func TestQueueLeaveOnSocketClose(t *testing.T) {
	e := newQueues(t, 2, nil)
	e.join(t, 0, qj("1v1", ""))
	e.sinks[0].cancel()
	waitFor(t, func() bool { return !e.q.queued(e.users[0].ID) })
	e.join(t, 1, qj("1v1", ""))
	e.tick()
	if len(e.games.specs) != 0 {
		t.Fatal("closed socket was matched")
	}
}

func TestQueueLeave(t *testing.T) {
	e := newQueues(t, 2, nil)
	e.join(t, 0, qj("1v1", ""))
	if err := e.q.Leave(context.Background(), e.users[0]); err != nil {
		t.Fatal(err)
	}
	e.join(t, 1, qj("1v1", ""))
	e.tick()
	if len(e.games.specs) != 0 {
		t.Fatal("left player was matched")
	}
}

func TestQueueJoinMovesBetweenQueues(t *testing.T) {
	e := newQueues(t, 3, nil)
	e.join(t, 0, qj("1v1", ""))
	e.join(t, 0, qj("ffa", `"any"`)) // changed their mind
	e.join(t, 1, qj("1v1", ""))
	e.tick()
	if len(e.games.specs) != 0 {
		t.Fatal("player stayed in the old queue")
	}
	e.join(t, 2, qj("1v1", ""))
	e.tick()
	if len(e.games.specs) != 1 || e.sinks[0].matched() != "" {
		t.Fatal("wrong pairing")
	}
}

func TestTeamsBalancedByRating(t *testing.T) {
	ratings := fixedRatings{}
	for i := range 8 {
		ratings[users(8)[i].ID] = 2000 - 100*float64(i)
	}
	e := newQueues(t, 8, ratings)
	for i := range 8 {
		e.join(t, i, qj("4v4", ""))
	}
	e.tick()
	if len(e.games.specs) != 1 {
		t.Fatal("no game")
	}
	var sum [2]float64
	for seat, u := range e.games.specs[0].Players {
		sum[seat%2] += ratings[u.ID]
	}
	if sum[0] != sum[1] {
		t.Fatalf("team ratings %v", sum)
	}
	for i := range 8 {
		if e.sinks[i].matched() != "g_1" {
			t.Fatalf("player %d not told", i)
		}
	}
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

// gone removes a player's socket behind the queue's back, as if it closed while Tick was popping.
func (e *qenv) gone(i int) {
	e.q.mu.Lock()
	delete(e.q.sinks, e.users[i].ID)
	e.q.mu.Unlock()
}

func TestQueuePartnerGoneDoesNotLoseTheOthers(t *testing.T) {
	e := newQueues(t, 3, nil)
	e.join(t, 0, qj("1v1", ""))
	e.join(t, 1, qj("1v1", ""))
	e.gone(0)
	e.tick()
	if len(e.games.specs) != 0 || e.sinks[1].matched() != "" {
		t.Fatal("matched with a player who left")
	}
	e.join(t, 2, qj("1v1", ""))
	e.tick()
	if len(e.games.specs) != 1 || e.sinks[1].matched() != "g_1" || e.sinks[2].matched() != "g_1" {
		t.Fatalf("the waiting player was dropped from the queue: %+v", e.games.specs)
	}
}
