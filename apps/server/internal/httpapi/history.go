package httpapi

import (
	"net/http"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/history"
)

type historyAPI struct{ svc *history.Service }

// GET /users/{username}/games?cursor= → GamesPage
func (h *historyAPI) userGames(w http.ResponseWriter, r *http.Request) {
	page, err := h.svc.UserGames(r.Context(), r.PathValue("username"), r.URL.Query().Get("cursor"))
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

// GET /games/{id} → GameRecord
func (h *historyAPI) game(w http.ResponseWriter, r *http.Request) {
	rec, err := h.svc.Game(r.Context(), r.PathValue("id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, rec)
}

// GET /leaderboard?mode= → Leaderboard
func (h *historyAPI) leaderboard(w http.ResponseWriter, r *http.Request) {
	lb, err := h.svc.Leaderboard(r.Context(), contracts.Mode(r.URL.Query().Get("mode")))
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, lb)
}

// GET /live → LiveGames
func (h *historyAPI) live(w http.ResponseWriter, r *http.Request) {
	lg, err := h.svc.Live(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, lg)
}
