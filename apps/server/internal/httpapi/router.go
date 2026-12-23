// Package httpapi wires the REST API under /api/v1 and the WebSocket at /ws.
package httpapi

import (
	"net/http"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/history"
	"github.com/prod-chess/server/internal/match"
	"github.com/prod-chess/server/internal/ws"
)

// Deps are the services the router serves. Auth may be nil (no database): its routes are then absent.
type Deps struct {
	Version string
	Hub     *ws.Hub
	Auth    *auth.Service
	// SecureCookies sets the Secure flag on the session cookie (behind TLS).
	SecureCookies bool
	// Dev enables development-only routes under /api/v1/dev; nil in production.
	Dev *DevDeps
	// Lobbies serves private lobbies (needs Auth for the session user).
	Lobbies *match.Lobbies
	// History serves game history, records, the leaderboard and live games.
	History *history.Service
}

// NewRouter returns the root HTTP handler for the server.
func NewRouter(d Deps) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /api/v1/health", healthHandler(d.Version))
	mux.HandleFunc("GET /api/v1/boards/classic", classicBoardHandler)
	mux.HandleFunc("GET /api/v1/boards/poly", polyBoardHandler)
	if d.Auth != nil {
		a := &authAPI{svc: d.Auth, secure: d.SecureCookies, logins: newThrottle()}
		mux.HandleFunc("POST /api/v1/auth/register", a.register)
		mux.HandleFunc("POST /api/v1/auth/login", a.login)
		mux.HandleFunc("POST /api/v1/auth/logout", a.logout)
		mux.HandleFunc("GET /api/v1/me", a.me)
		mux.HandleFunc("GET /api/v1/users/{username}", a.profile)
		if d.Lobbies != nil {
			l := &lobbyAPI{lobbies: d.Lobbies, user: SessionUser(d.Auth)}
			mux.HandleFunc("POST /api/v1/lobbies", l.create)
			mux.HandleFunc("GET /api/v1/lobbies/{code}", l.get)
		}
	}
	if d.History != nil {
		h := &historyAPI{svc: d.History}
		mux.HandleFunc("GET /api/v1/users/{username}/games", h.userGames)
		mux.HandleFunc("GET /api/v1/games/{id}", h.game)
		mux.HandleFunc("GET /api/v1/leaderboard", h.leaderboard)
		mux.HandleFunc("GET /api/v1/live", h.live)
	}
	if d.Dev != nil {
		mux.HandleFunc("POST /api/v1/dev/games", d.Dev.createGame)
	}
	mux.Handle("GET /ws", ws.Handler(d.Hub))
	return mux
}
