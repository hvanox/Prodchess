package httpapi

import (
	"errors"
	"net/http"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/match"
	"github.com/prod-chess/server/internal/ws"
)

type lobbyAPI struct {
	lobbies *match.Lobbies
	user    func(*http.Request) *contracts.User
}

func lobbyFail(w http.ResponseWriter, r *http.Request, err error) {
	var ce ws.CodeError
	if errors.As(err, &ce) {
		switch ce {
		case "bad_message":
			writeError(w, http.StatusBadRequest, "bad_message")
			return
		case "lobby_not_found":
			writeError(w, http.StatusNotFound, "lobby_not_found")
			return
		}
	}
	fail(w, r, err)
}

// POST /lobbies (signed in) → 201 CreateLobbyResponse; the creator takes seat 0.
func (a *lobbyAPI) create(w http.ResponseWriter, r *http.Request) {
	u := a.user(r)
	if u == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req contracts.CreateLobbyRequest
	if !decodeStrict(w, r, &req) {
		return
	}
	res, err := a.lobbies.Create(r.Context(), *u, req)
	if err != nil {
		lobbyFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, res)
}

// GET /lobbies/{code} → 200 LobbyState | 404 lobby_not_found.
func (a *lobbyAPI) get(w http.ResponseWriter, r *http.Request) {
	st, err := a.lobbies.Get(r.Context(), r.PathValue("code"))
	if err != nil {
		lobbyFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}
