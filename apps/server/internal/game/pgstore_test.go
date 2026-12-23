package game

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/db/dbtest"
)

func dbUsers(t *testing.T, pool *pgxpool.Pool, n int) []contracts.User {
	t.Helper()
	out := make([]contracts.User, n)
	for i := range out {
		var created time.Time
		err := pool.QueryRow(context.Background(),
			`INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id::text, username, created_at`,
			"pg_player"+string(rune('a'+i))).Scan(&out[i].ID, &out[i].Username, &created)
		if err != nil {
			t.Fatal(err)
		}
		out[i].CreatedAt = created.UTC().Format("2006-01-02T15:04:05.000Z")
	}
	return out
}

func TestRecoverAfterRestart(t *testing.T) {
	pool := dbtest.New(t)
	store := &PGStore{DB: pool}
	clock := newFakeClock()
	us := dbUsers(t, pool, 4)
	m1 := NewManager(store, clock)
	id, err := m1.Create(context.Background(), Spec{Mode: "ffa", N: 4, TimeControl: blitz, Players: us})
	if err != nil {
		t.Fatal(err)
	}
	for i := range 4 {
		_ = m1.Watch(newSink(), &us[i], id)
	}
	clock.Advance(7 * time.Second)
	mv := func(m *Manager, seat, ply int, from, to string) {
		t.Helper()
		if err := m.Move(&us[seat], contracts.GameMove{GameID: id, From: contracts.CellID(from), To: contracts.CellID(to), Ply: ply}); err != nil {
			t.Fatalf("%s→%s: %v", from, to, err)
		}
	}
	mv(m1, 0, 0, "s0r2c4", "s0r4c4")
	clock.Advance(2 * time.Second)
	mv(m1, 1, 1, "s1r2c5", "s1r3c5")
	if err := m1.Resign(&us[3], id); err != nil {
		t.Fatal(err)
	}
	clock.Advance(4 * time.Second)
	before := newSink()
	_ = m1.Watch(before, nil, id)
	want := last[contracts.GameSnapshot](t, before, "game.snapshot")

	// "restart": a fresh manager over the same database, the same instant
	m2 := NewManager(store, clock)
	if n, err := m2.Recover(context.Background()); err != nil || n != 1 {
		t.Fatalf("recovered %d: %v", n, err)
	}
	after := newSink()
	if err := m2.Watch(after, nil, id); err != nil {
		t.Fatal(err)
	}
	got := last[contracts.GameSnapshot](t, after, "game.snapshot")
	// downtime is not charged: the player to move gets a whole first-move window again
	if *want.FirstMoveMs != 26_000 || *got.FirstMoveMs != 30_000 {
		t.Fatalf("first-move window %d before, %d after", *want.FirstMoveMs, *got.FirstMoveMs)
	}
	want.FirstMoveMs, got.FirstMoveMs = nil, nil
	if !reflect.DeepEqual(want, got) {
		t.Fatalf("snapshot after restart differs\nwant %+v\n got %+v", want, got)
	}
	if got.Ply != 2 || got.TurnSeat != 2 || got.Seats[3].Status != "out" || got.Seats[0].ClockMs != 180000 {
		t.Fatalf("recovered state %+v", got)
	}
	mv(m2, 2, 2, "s2r2c5", "s2r3c5") // the game goes on
}

func TestFinishedGameNotRecovered(t *testing.T) {
	pool := dbtest.New(t)
	store := &PGStore{DB: pool}
	us := dbUsers(t, pool, 3)
	m1 := NewManager(store, newFakeClock())
	id, err := m1.Create(context.Background(), Spec{Mode: "ffa", N: 3, TimeControl: blitz, Rated: true, Players: us})
	if err != nil {
		t.Fatal(err)
	}
	_ = m1.Resign(&us[1], id)
	_ = m1.Resign(&us[2], id)
	var status string
	var results []contracts.SeatResult
	if err := pool.QueryRow(context.Background(), `SELECT status, results FROM games WHERE id = $1`, id).Scan(&status, &results); err != nil {
		t.Fatal(err)
	}
	if status != "finished" || len(results) != 3 || results[0].Place != 1 {
		t.Fatalf("status %s results %+v", status, results)
	}
	if n, _ := NewManager(store, newFakeClock()).Recover(context.Background()); n != 0 {
		t.Fatalf("recovered %d finished games", n)
	}
}

func TestAbortedGameStoredUnrated(t *testing.T) {
	pool := dbtest.New(t)
	us := dbUsers(t, pool, 2)
	clock := newFakeClock()
	m := NewManager(&PGStore{DB: pool}, clock)
	id, err := m.Create(context.Background(), Spec{Mode: "1v1", TimeControl: blitz, Rated: true, Players: us})
	if err != nil {
		t.Fatal(err)
	}
	clock.Advance(31 * time.Second)
	_ = m.Watch(newSink(), nil, id)
	var status string
	var rated bool
	if err := pool.QueryRow(context.Background(), `SELECT status, rated FROM games WHERE id = $1`, id).Scan(&status, &rated); err != nil {
		t.Fatal(err)
	}
	if status != "aborted" || rated {
		t.Fatalf("status %s rated %v", status, rated)
	}
}
