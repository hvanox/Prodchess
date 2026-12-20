package httpapi

import (
	"context"
	"errors"
	"net/http"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/game"
)

// DevDeps enables development-only routes (DEV_ENDPOINTS=1). Never set in production.
type DevDeps struct {
	Games interface {
		Create(ctx context.Context, spec game.Spec) (string, error)
	}
	// User resolves a username to its account; auth.CodeError("user_not_found") if missing.
	User func(ctx context.Context, username string) (contracts.User, error)
}

type devCreateGame struct {
	Mode        contracts.Mode         `json:"mode"`
	N           int                    `json:"n,omitempty"`
	Usernames   []string               `json:"usernames"`
	TimeControl *contracts.TimeControl `json:"timeControl,omitempty"`
}

// POST /api/v1/dev/games {mode, n?, usernames, timeControl?} → 201 {gameId}.
// Lets two local accounts play before matchmaking (B6) exists. Seats follow the order of usernames.
func (d *DevDeps) createGame(w http.ResponseWriter, r *http.Request) {
	var req devCreateGame
	if !decodeStrict(w, r, &req) {
		return
	}
	tc := contracts.TimeControl{InitialSec: 180, IncrementSec: 5}
	if req.TimeControl != nil {
		tc = *req.TimeControl
	}
	players := make([]contracts.User, 0, len(req.Usernames))
	for _, name := range req.Usernames {
		u, err := d.User(r.Context(), name)
		if err != nil {
			var ce auth.CodeError
			if errors.As(err, &ce) && ce == "user_not_found" {
				writeError(w, http.StatusNotFound, "user_not_found")
				return
			}
			writeError(w, http.StatusInternalServerError, "internal")
			return
		}
		players = append(players, u)
	}
	id, err := d.Games.Create(r.Context(), game.Spec{Mode: req.Mode, N: req.N, TimeControl: tc, Players: players})
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_message")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"gameId": id})
}
