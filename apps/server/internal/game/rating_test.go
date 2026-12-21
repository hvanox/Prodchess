package game

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/db/dbtest"
)

func foolsMate(t *testing.T, m *Manager, us []contracts.User, id string) {
	t.Helper()
	for i, mv := range [][2]string{{"f2", "f3"}, {"e7", "e5"}, {"g2", "g4"}, {"d8", "h4"}} {
		if err := m.Move(&us[i%2], contracts.GameMove{GameID: id, From: contracts.CellID(mv[0]), To: contracts.CellID(mv[1]), Ply: i}); err != nil {
			t.Fatalf("%v: %v", mv, err)
		}
	}
}

type ratingRow struct {
	r           float64
	games, wins int
}

func ratingOf(t *testing.T, pool *pgxpool.Pool, userID, mode string) (ratingRow, bool) {
	t.Helper()
	var r ratingRow
	err := pool.QueryRow(context.Background(), `SELECT rating, games, wins FROM ratings WHERE user_id = $1 AND mode = $2`, userID, mode).
		Scan(&r.r, &r.games, &r.wins)
	return r, err == nil
}

func TestFinishRatesAndReportsDelta(t *testing.T) {
	pool := dbtest.New(t)
	us := dbUsers(t, pool, 2)
	m := NewManager(&PGStore{DB: pool}, newFakeClock())
	id, err := m.Create(context.Background(), Spec{Mode: "1v1", TimeControl: blitz, Rated: true, Players: us})
	if err != nil {
		t.Fatal(err)
	}
	s := newSink()
	_ = m.Watch(s, nil, id)
	foolsMate(t, m, us, id)
	over := last[contracts.GameOver](t, s, "game.over")
	w, l := over.Results[1].RatingDelta, over.Results[0].RatingDelta
	if w == nil || l == nil || *w <= 0 || *l >= 0 {
		t.Fatalf("deltas %+v", over.Results)
	}
	if r, ok := ratingOf(t, pool, us[1].ID, "1v1"); !ok || r.games != 1 || r.wins != 1 || r.r != 1500+*w {
		t.Fatalf("winner row %+v (delta %v)", r, *w)
	}
	if r, ok := ratingOf(t, pool, us[0].ID, "1v1"); !ok || r.games != 1 || r.wins != 0 {
		t.Fatalf("loser row %+v", r)
	}
	var stored []contracts.SeatResult
	_ = pool.QueryRow(context.Background(), `SELECT results FROM games WHERE id = $1`, id).Scan(&stored)
	if stored[1].RatingDelta == nil || *stored[1].RatingDelta != *w {
		t.Fatalf("stored results %+v", stored)
	}
}

func TestUnratedGameNoDelta(t *testing.T) {
	pool := dbtest.New(t)
	us := dbUsers(t, pool, 2)
	m := NewManager(&PGStore{DB: pool}, newFakeClock())
	id, _ := m.Create(context.Background(), Spec{Mode: "1v1", TimeControl: blitz, Rated: false, Players: us})
	s := newSink()
	_ = m.Watch(s, nil, id)
	foolsMate(t, m, us, id)
	over := last[contracts.GameOver](t, s, "game.over")
	if over.Results[0].RatingDelta != nil || over.Results[1].RatingDelta != nil {
		t.Fatalf("unrated deltas %+v", over.Results)
	}
	if _, ok := ratingOf(t, pool, us[1].ID, "1v1"); ok {
		t.Fatal("unrated game wrote a rating")
	}
}

func TestAbortedGameNotRated(t *testing.T) {
	pool := dbtest.New(t)
	us := dbUsers(t, pool, 2)
	clock := newFakeClock()
	m := NewManager(&PGStore{DB: pool}, clock)
	id, _ := m.Create(context.Background(), Spec{Mode: "1v1", TimeControl: blitz, Rated: true, Players: us})
	s := newSink()
	_ = m.Watch(s, nil, id)
	clock.Advance(31 * time.Second)
	_ = m.Watch(newSink(), nil, id) // any command processes the deadline
	if over := last[contracts.GameOver](t, s, "game.over"); !over.Aborted || over.Results[0].RatingDelta != nil {
		t.Fatalf("game over %+v", over)
	}
	if _, ok := ratingOf(t, pool, us[0].ID, "1v1"); ok {
		t.Fatal("aborted game wrote a rating")
	}
}

func TestTeamGameRatesWholeTeam(t *testing.T) {
	pool := dbtest.New(t)
	us := dbUsers(t, pool, 4)
	m := NewManager(&PGStore{DB: pool}, newFakeClock())
	id, _ := m.Create(context.Background(), Spec{Mode: "2v2", TimeControl: blitz, Rated: true, Players: us})
	_ = m.Resign(&us[1], id)
	_ = m.Resign(&us[3], id) // team 1 gone: team 0 wins
	for i, want := range []int{1, 0, 1, 0} {
		r, ok := ratingOf(t, pool, us[i].ID, "2v2")
		if !ok || r.wins != want || (want == 1) != (r.r > 1500) {
			t.Fatalf("seat %d: %+v", i, r)
		}
	}
}

// Two of one player's games finish at the same moment: both rating updates must land.
func TestConcurrentFinishKeepsBothUpdates(t *testing.T) {
	pool := dbtest.New(t)
	us := dbUsers(t, pool, 3)
	store := &PGStore{DB: pool}
	ctx := context.Background()
	ids := []string{"g_c1", "g_c2"}
	for i, id := range ids {
		if err := store.CreateGame(ctx, SavedGame{ID: id, Spec: Spec{Mode: "1v1", N: 2, TimeControl: blitz, Rated: true,
			Players: []contracts.User{us[0], us[i+1]}}, StartedAt: time.Now()}); err != nil {
			t.Fatal(err)
		}
	}
	var wg sync.WaitGroup
	for _, id := range ids {
		wg.Go(func() {
			if _, err := store.Finish(ctx, id, []contracts.SeatResult{{Seat: 0, Place: 1}, {Seat: 1, Place: 2}}, time.Now(), false); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if r, _ := ratingOf(t, pool, us[0].ID, "1v1"); r.games != 2 || r.wins != 2 {
		t.Fatalf("after two wins %+v", r)
	}
}
