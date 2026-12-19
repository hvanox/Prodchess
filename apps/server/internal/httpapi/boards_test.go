package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/ws"
)

func getJSON(t *testing.T, srv *httptest.Server, path string, v any) *http.Response {
	t.Helper()
	resp, err := http.Get(srv.URL + path)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if v != nil {
		if err := json.NewDecoder(resp.Body).Decode(v); err != nil {
			t.Fatalf("%s: decode: %v", path, err)
		}
	}
	return resp
}

func TestClassicBoard(t *testing.T) {
	srv := httptest.NewServer(NewRouter(Deps{Version: "test", Hub: ws.NewHub()}))
	defer srv.Close()
	var g contracts.BoardGeometry
	resp := getJSON(t, srv, "/api/v1/boards/classic", &g)
	if resp.StatusCode != 200 || g.Variant != "classic" || len(g.Cells) != 64 {
		t.Fatalf("status %d variant %s cells %d", resp.StatusCode, g.Variant, len(g.Cells))
	}
	if resp.Header.Get("Cache-Control") == "" {
		t.Fatal("no Cache-Control")
	}
}

func TestPolyBoard(t *testing.T) {
	srv := httptest.NewServer(NewRouter(Deps{Version: "test", Hub: ws.NewHub()}))
	defer srv.Close()
	for n := 3; n <= 8; n++ {
		var g contracts.BoardGeometry
		resp := getJSON(t, srv, "/api/v1/boards/poly?n="+string(rune('0'+n)), &g)
		if resp.StatusCode != 200 || g.N != n || len(g.Cells) != 60*n+1 {
			t.Fatalf("n=%d: status %d n=%d cells %d", n, resp.StatusCode, g.N, len(g.Cells))
		}
	}
}

func TestPolyBoardBadN(t *testing.T) {
	srv := httptest.NewServer(NewRouter(Deps{Version: "test", Hub: ws.NewHub()}))
	defer srv.Close()
	for _, q := range []string{"", "?n=2", "?n=9", "?n=x", "?n=4.5"} {
		var e contracts.APIError
		resp := getJSON(t, srv, "/api/v1/boards/poly"+q, &e)
		if resp.StatusCode != 400 || e.Error != "bad_message" {
			t.Errorf("%q: status %d error %q", q, resp.StatusCode, e.Error)
		}
	}
}
