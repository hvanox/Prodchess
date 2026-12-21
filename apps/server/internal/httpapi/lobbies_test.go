package httpapi

import (
	"net/http/httptest"
	"testing"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/db/dbtest"
	"github.com/prod-chess/server/internal/match"
	"github.com/prod-chess/server/internal/ws"
)

func TestLobbyREST(t *testing.T) {
	rdb := redis.NewClient(&redis.Options{Addr: miniredis.RunT(t).Addr()})
	t.Cleanup(func() { _ = rdb.Close() })
	srv := httptest.NewServer(NewRouter(Deps{Version: "test", Hub: ws.NewHub(), Auth: &auth.Service{DB: dbtest.New(t)},
		Lobbies: &match.Lobbies{RDB: rdb}}))
	t.Cleanup(srv.Close)
	_, c := authServer(t) // fresh cookie jar
	body := `{"mode":"2v2","timeControl":{"initialSec":180,"incrementSec":5},"rated":true}`
	if st, b, _ := do(t, c, "POST", srv.URL+"/api/v1/lobbies", body); st != 401 || apiErr(t, b) != "unauthorized" {
		t.Fatalf("anonymous create: %d %s", st, b)
	}
	do(t, c, "POST", srv.URL+"/api/v1/auth/register", `{"username":"hosty","password":"password1"}`)
	st, b, _ := do(t, c, "POST", srv.URL+"/api/v1/lobbies", body)
	var res contracts.CreateLobbyResponse
	strict(t, b, &res)
	if st != 201 || len(res.Code) != 6 {
		t.Fatalf("create %d %s", st, b)
	}
	st, b, _ = do(t, c, "GET", srv.URL+"/api/v1/lobbies/"+res.Code, "")
	var ls contracts.LobbyState
	strict(t, b, &ls)
	if st != 200 || ls.N != 4 || !ls.Rated || ls.Seats[0].User.Username != "hosty" {
		t.Fatalf("get %d %s", st, b)
	}
	if st, b, _ := do(t, c, "GET", srv.URL+"/api/v1/lobbies/NOPE00", ""); st != 404 || apiErr(t, b) != "lobby_not_found" {
		t.Fatalf("missing: %d %s", st, b)
	}
	if st, b, _ := do(t, c, "POST", srv.URL+"/api/v1/lobbies", `{"mode":"ffa","timeControl":{"initialSec":180,"incrementSec":5},"rated":true}`); st != 400 || apiErr(t, b) != "bad_message" {
		t.Fatalf("bad create: %d %s", st, b)
	}
}
