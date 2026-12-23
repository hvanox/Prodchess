package history

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/db/dbtest"
	"github.com/prod-chess/server/internal/game"
	"github.com/prod-chess/server/internal/ws"
)

var blitz = contracts.TimeControl{InitialSec: 180, IncrementSec: 5}

type fixture struct {
	pool  *pgxpool.Pool
	store *game.PGStore
	svc   *Service
	users []contracts.User
	t0    time.Time
}

func newFixture(t *testing.T, n int) *fixture {
	t.Helper()
	pool := dbtest.New(t)
	f := &fixture{pool: pool, store: &game.PGStore{DB: pool}, svc: &Service{DB: pool}, t0: time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)}
	for i := range n {
		var u contracts.User
		var created time.Time
		if err := pool.QueryRow(context.Background(), `INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id::text, username, created_at`,
			fmt.Sprintf("hist_%d", i)).Scan(&u.ID, &u.Username, &created); err != nil {
			t.Fatal(err)
		}
		u.CreatedAt = created.UTC().Format("2006-01-02T15:04:05.000Z")
		f.users = append(f.users, u)
	}
	return f
}

// game stores a game started k minutes after t0; results nil keeps it live.
func (f *fixture) game(t *testing.T, k int, mode contracts.Mode, players []contracts.User, rated bool, results []contracts.SeatResult, aborted bool, moves ...[2]string) string {
	t.Helper()
	ctx := context.Background()
	id := fmt.Sprintf("g_%03d", k)
	if err := f.store.CreateGame(ctx, game.SavedGame{ID: id, Spec: game.Spec{Mode: mode, N: len(players), TimeControl: blitz, Rated: rated, Players: players},
		StartedAt: f.t0.Add(time.Duration(k) * time.Minute)}); err != nil {
		t.Fatal(err)
	}
	for i, mv := range moves {
		if err := f.store.Append(ctx, id, game.LogRecord{Seq: i + 1, Kind: "move", Seat: i % len(players), From: contracts.CellID(mv[0]), To: contracts.CellID(mv[1]),
			AtMs: int64(1000 * (i + 1)), ClocksMs: make([]int64, len(players))}); err != nil {
			t.Fatal(err)
		}
	}
	if results != nil {
		if _, err := f.store.Finish(ctx, id, results, f.t0.Add(time.Duration(k+1)*time.Minute), aborted); err != nil {
			t.Fatal(err)
		}
	}
	return id
}

func won(seat0Place, seat1Place int) []contracts.SeatResult {
	return []contracts.SeatResult{{Seat: 0, Place: seat0Place}, {Seat: 1, Place: seat1Place}}
}

func TestUserGamesPaging(t *testing.T) {
	f := newFixture(t, 2)
	pair := f.users[:2]
	for k := range 25 {
		f.game(t, k, "1v1", pair, true, won(1, 2), false)
	}
	f.game(t, 30, "1v1", pair, true, won(1, 1), true) // aborted: hidden
	page, err := f.svc.UserGames(context.Background(), "HIST_0", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != PageSize || page.NextCursor == nil || page.Items[0].ID != "g_024" {
		t.Fatalf("first page: %d items, first %s, cursor %v", len(page.Items), page.Items[0].ID, page.NextCursor)
	}
	it := page.Items[0]
	if it.Mode != "1v1" || it.N != 2 || !it.Rated || it.Status != "finished" || it.StartedAt != "2026-12-21T10:24:00.000Z" ||
		it.Players[1].Username != "hist_1" || *it.Players[0].Place != 1 || it.Players[0].Team != nil {
		t.Fatalf("summary %+v", it)
	}
	next, err := f.svc.UserGames(context.Background(), "hist_0", *page.NextCursor)
	if err != nil || len(next.Items) != 5 || next.NextCursor != nil || next.Items[4].ID != "g_000" {
		t.Fatalf("second page %d %v %v", len(next.Items), next.NextCursor, err)
	}
}

func TestUserGamesEmpty(t *testing.T) {
	f := newFixture(t, 1)
	page, err := f.svc.UserGames(context.Background(), "hist_0", "")
	if err != nil || page.Items == nil || len(page.Items) != 0 || page.NextCursor != nil {
		t.Fatalf("%+v %v", page, err)
	}
	if _, err := f.svc.UserGames(context.Background(), "nobody", ""); !errors.Is(err, ws.CodeError("user_not_found")) {
		t.Fatalf("missing user: %v", err)
	}
}

func TestUserGamesBadCursor(t *testing.T) {
	f := newFixture(t, 1)
	for _, c := range []string{"%%%", "bm90LWEtY3Vyc29y", "MjAyNnxn"} {
		if _, err := f.svc.UserGames(context.Background(), "hist_0", c); !errors.Is(err, ws.CodeError("bad_message")) {
			t.Fatalf("%q: %v", c, err)
		}
	}
}

func TestGameRecordFinished(t *testing.T) {
	f := newFixture(t, 4)
	id := f.game(t, 1, "2v2", f.users, true, []contracts.SeatResult{{Seat: 0, Place: 1}, {Seat: 1, Place: 2}, {Seat: 2, Place: 1}, {Seat: 3, Place: 2}}, false,
		[2]string{"s0r2c5", "s0r3c5"}, [2]string{"s1r2c5", "s1r4c5"})
	rec, err := f.svc.Game(context.Background(), id)
	if err != nil {
		t.Fatal(err)
	}
	if rec.TimeControl != blitz || len(rec.Moves) != 2 || rec.Moves[1].Ply != 1 || rec.Moves[1].Seat != 1 || rec.Moves[1].To != "s1r4c5" || rec.Moves[1].AtMs != 2000 {
		t.Fatalf("record %+v", rec)
	}
	if rec.Results == nil || rec.Results[0].RatingDelta == nil || *rec.Summary.Players[3].Team != 1 {
		t.Fatalf("results %+v / players %+v", rec.Results, rec.Summary.Players)
	}
	if _, err := f.svc.Game(context.Background(), "g_missing"); !errors.Is(err, ws.CodeError("game_not_found")) {
		t.Fatalf("missing: %v", err)
	}
}

func TestGameRecordLive(t *testing.T) {
	f := newFixture(t, 2)
	id := f.game(t, 1, "1v1", f.users, true, nil, false, [2]string{"e2", "e4"})
	rec, err := f.svc.Game(context.Background(), id)
	if err != nil || rec.Results != nil || rec.Summary.Status != "live" || len(rec.Moves) != 1 || rec.Summary.Players[0].Place != nil {
		t.Fatalf("%+v %v", rec, err)
	}
}

func TestLeaderboard(t *testing.T) {
	f := newFixture(t, 3)
	f.game(t, 1, "1v1", f.users[:2], true, won(1, 2), false)
	f.game(t, 2, "1v1", []contracts.User{f.users[1], f.users[2]}, false, won(1, 2), false) // unrated
	lb, err := f.svc.Leaderboard(context.Background(), "1v1")
	if err != nil || lb.Mode != "1v1" || len(lb.Items) != 2 {
		t.Fatalf("%+v %v", lb, err)
	}
	if lb.Items[0].Rank != 1 || lb.Items[0].User.Username != "hist_0" || lb.Items[0].Rating <= lb.Items[1].Rating {
		t.Fatalf("order %+v", lb.Items)
	}
	if empty, _ := f.svc.Leaderboard(context.Background(), "ffa"); empty.Items == nil || len(empty.Items) != 0 {
		t.Fatalf("empty board %+v", empty)
	}
	if _, err := f.svc.Leaderboard(context.Background(), "bullet"); !errors.Is(err, ws.CodeError("bad_message")) {
		t.Fatalf("bad mode: %v", err)
	}
}

func TestLive(t *testing.T) {
	f := newFixture(t, 3)
	f.game(t, 1, "1v1", f.users[:2], true, won(1, 2), false)
	live := f.game(t, 2, "ffa", f.users, true, nil, false)
	got, err := f.svc.Live(context.Background())
	if err != nil || len(got.Items) != 1 || got.Items[0].ID != live || got.Items[0].Status != "live" || len(got.Items[0].Players) != 3 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestProfileStats(t *testing.T) {
	f := newFixture(t, 3)
	f.game(t, 1, "1v1", f.users[:2], true, won(1, 2), false)  // hist_0 wins
	f.game(t, 2, "1v1", f.users[:2], false, won(2, 1), false) // loses (unrated counts too)
	f.game(t, 3, "1v1", f.users[:2], true, won(1, 1), false)  // draw: not a win
	f.game(t, 4, "1v1", f.users[:2], true, won(1, 1), true)   // aborted: not played
	f.game(t, 5, "ffa", f.users, true, nil, false)            // live: not played yet
	p, err := (&auth.Service{DB: f.pool}).Profile(context.Background(), "hist_0")
	if err != nil {
		t.Fatal(err)
	}
	if p.Stats.Played != 3 || p.Stats.Won != 1 {
		t.Fatalf("stats %+v", p.Stats)
	}
	if p.Ratings[0].Mode != "1v1" || p.Ratings[0].Games != 2 || p.Ratings[0].Rating == 1500 {
		t.Fatalf("1v1 rating %+v", p.Ratings[0])
	}
}

func TestChatInRecord(t *testing.T) {
	f := newFixture(t, 2)
	m := game.NewManager(f.store, nil)
	id, err := m.Create(context.Background(), game.Spec{Mode: "1v1", TimeControl: blitz, Players: f.users})
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Chat(&f.users[1], contracts.GameChatSend{GameID: id, Text: "gl hf"}); err != nil {
		t.Fatal(err)
	}
	if err := m.Chat(&contracts.User{ID: "spectator", Username: "fan"}, contracts.GameChatSend{GameID: id, Text: "go!"}); err != nil {
		t.Fatal(err)
	}
	rec, err := f.svc.Game(context.Background(), id)
	if err != nil {
		t.Fatal(err)
	}
	if len(rec.Chat) != 2 || *rec.Chat[0].Seat != 1 || rec.Chat[0].Text != "gl hf" || rec.Chat[1].Seat != nil || rec.Chat[1].Username != "fan" {
		t.Fatalf("chat %+v", rec.Chat)
	}
	other := f.game(t, 9, "1v1", f.users, true, nil, false)
	if rec, _ := f.svc.Game(context.Background(), other); rec.Chat == nil {
		t.Fatal("chat must be an empty list, not null")
	}
}

// Resignations and mates both reach the replay, tied to the move they followed.
func TestGameRecordOuts(t *testing.T) {
	f := newFixture(t, 4)
	ctx := context.Background()
	m := game.NewManager(f.store, nil)
	id, err := m.Create(ctx, game.Spec{Mode: "ffa", N: 4, TimeControl: blitz, Players: f.users})
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Resign(&f.users[3], id); err != nil {
		t.Fatal(err)
	}
	if err := m.Move(&f.users[0], contracts.GameMove{GameID: id, From: "s0r2c5", To: "s0r3c5"}); err != nil {
		t.Fatal(err)
	}
	if err := m.Resign(&f.users[1], id); err != nil {
		t.Fatal(err)
	}
	// a game journaled before outs were kept falls back to the entry itself
	if _, err := f.pool.Exec(ctx, `UPDATE game_log SET outs = NULL WHERE game_id = $1 AND seq = 1`, id); err != nil {
		t.Fatal(err)
	}
	rec, err := f.svc.Game(ctx, id)
	want := []contracts.OutRecord{{Ply: 0, Seat: 3, Reason: "resign"}, {Ply: 1, Seat: 1, Reason: "resign"}}
	if err != nil || !slices.Equal(rec.Outs, want) || len(rec.Moves) != 1 {
		t.Fatalf("outs %+v, moves %d, %v", rec.Outs, len(rec.Moves), err)
	}

	mate, _ := m.Create(ctx, game.Spec{Mode: "1v1", TimeControl: blitz, Players: f.users[:2]})
	for i, mv := range [][2]contracts.CellID{{"f2", "f3"}, {"e7", "e5"}, {"g2", "g4"}, {"d8", "h4"}} {
		if err := m.Move(&f.users[i%2], contracts.GameMove{GameID: mate, From: mv[0], To: mv[1], Ply: i}); err != nil {
			t.Fatal(err)
		}
	}
	rec, err = f.svc.Game(ctx, mate)
	if err != nil || !slices.Equal(rec.Outs, []contracts.OutRecord{{Ply: 4, Seat: 0, Reason: "mate"}}) {
		t.Fatalf("mate outs %+v %v", rec.Outs, err)
	}
}
