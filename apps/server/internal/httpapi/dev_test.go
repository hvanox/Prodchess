package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/game"
)

type fakeCreator struct{ got game.Spec }

func (f *fakeCreator) Create(_ context.Context, s game.Spec) (string, error) {
	f.got = s
	return "g_dev", nil
}

func fakeUsers(_ context.Context, name string) (contracts.User, error) {
	if name == "ghost" {
		return contracts.User{}, auth.CodeError("user_not_found")
	}
	return contracts.User{ID: "id_" + name, Username: name, CreatedAt: "2026-12-20T00:00:00Z"}, nil
}

func postDev(t *testing.T, h http.Handler, body string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("POST", "/api/v1/dev/games", strings.NewReader(body)))
	return rec
}

func TestDevCreateGame(t *testing.T) {
	fc := &fakeCreator{}
	h := NewRouter(Deps{Hub: nil, Dev: &DevDeps{Games: fc, User: fakeUsers}})
	rec := postDev(t, h, `{"mode":"1v1","usernames":["alice","bob"]}`)
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), `"gameId":"g_dev"`) {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if fc.got.Mode != contracts.Mode1v1 || len(fc.got.Players) != 2 || fc.got.Players[1].ID != "id_bob" {
		t.Fatalf("spec = %+v", fc.got)
	}
	if fc.got.TimeControl != (contracts.TimeControl{InitialSec: 180, IncrementSec: 5}) {
		t.Fatalf("default time control = %+v", fc.got.TimeControl)
	}
}

func TestDevCreateGameUnknownUser(t *testing.T) {
	h := NewRouter(Deps{Dev: &DevDeps{Games: &fakeCreator{}, User: fakeUsers}})
	rec := postDev(t, h, `{"mode":"1v1","usernames":["alice","ghost"]}`)
	if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), "user_not_found") {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
}

func TestDevRoutesAbsentByDefault(t *testing.T) {
	h := NewRouter(Deps{})
	if rec := postDev(t, h, `{"mode":"1v1","usernames":["a","b"]}`); rec.Code != http.StatusNotFound && rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("dev route served without DevDeps: %d", rec.Code)
	}
}
