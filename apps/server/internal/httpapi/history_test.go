package httpapi

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/db/dbtest"
	"github.com/prod-chess/server/internal/game"
	"github.com/prod-chess/server/internal/history"
	"github.com/prod-chess/server/internal/ws"
)

func TestHistoryREST(t *testing.T) {
	pool := dbtest.New(t)
	svc := &auth.Service{DB: pool}
	ctx := context.Background()
	a, _, _ := svc.Register(ctx, "alpha", "password1")
	b, _, _ := svc.Register(ctx, "bravo", "password1")
	store := &game.PGStore{DB: pool}
	spec := game.Spec{Mode: "1v1", N: 2, TimeControl: contracts.TimeControl{InitialSec: 60}, Rated: true, Players: []contracts.User{a, b}}
	_ = store.CreateGame(ctx, game.SavedGame{ID: "g_done", Spec: spec, StartedAt: time.Now().Add(-time.Hour)})
	_ = store.Append(ctx, "g_done", game.LogRecord{Seq: 1, Kind: "move", Seat: 0, From: "e2", To: "e4", AtMs: 900, ClocksMs: []int64{60000, 60000}})
	_, _ = store.Finish(ctx, "g_done", []contracts.SeatResult{{Seat: 0, Place: 1}, {Seat: 1, Place: 2}}, time.Now(), false)
	_ = store.CreateGame(ctx, game.SavedGame{ID: "g_live", Spec: spec, StartedAt: time.Now()})

	srv := httptest.NewServer(NewRouter(Deps{Version: "test", Hub: ws.NewHub(), Auth: svc, History: &history.Service{DB: pool}}))
	t.Cleanup(srv.Close)
	_, c := authServer(t)
	get := func(path string, want int, v any) {
		t.Helper()
		st, body, _ := do(t, c, "GET", srv.URL+path, "")
		if st != want {
			t.Fatalf("%s: %d %s", path, st, body)
		}
		strict(t, body, v)
	}
	var page contracts.GamesPage
	get("/api/v1/users/alpha/games", 200, &page)
	if len(page.Items) != 2 || page.Items[0].ID != "g_live" || page.NextCursor != nil {
		t.Fatalf("page %+v", page)
	}
	var rec contracts.GameRecord
	get("/api/v1/games/g_done", 200, &rec)
	if len(rec.Moves) != 1 || rec.Results == nil || rec.Results[0].RatingDelta == nil {
		t.Fatalf("record %+v", rec)
	}
	var lb contracts.Leaderboard
	get("/api/v1/leaderboard?mode=1v1", 200, &lb)
	if len(lb.Items) != 2 || lb.Items[0].User.Username != "alpha" {
		t.Fatalf("leaderboard %+v", lb)
	}
	var live contracts.LiveGames
	get("/api/v1/live", 200, &live)
	if len(live.Items) != 1 || live.Items[0].ID != "g_live" {
		t.Fatalf("live %+v", live)
	}
	for path, code := range map[string]string{
		"/api/v1/games/g_nope":               "game_not_found",
		"/api/v1/users/nobody99/games":       "user_not_found",
		"/api/v1/users/alpha/games?cursor=!": "bad_message",
		"/api/v1/leaderboard?mode=blitz":     "bad_message",
		"/api/v1/leaderboard":                "bad_message",
	} {
		st, body, _ := do(t, c, "GET", srv.URL+path, "")
		if apiErr(t, body) != code || (st != 400 && st != 404) {
			t.Errorf("%s: %d %s", path, st, body)
		}
	}
}
