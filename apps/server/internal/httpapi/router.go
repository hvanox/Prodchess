// Package httpapi wires the REST API under /api/v1 and the WebSocket at /ws.
package httpapi

import (
	"net/http"

	"github.com/prod-chess/server/internal/ws"
)

// NewRouter returns the root HTTP handler for the server.
func NewRouter(version string, hub *ws.Hub) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /api/v1/health", healthHandler(version))
	mux.HandleFunc("GET /api/v1/boards/classic", classicBoardHandler)
	mux.HandleFunc("GET /api/v1/boards/poly", polyBoardHandler)
	mux.Handle("GET /ws", ws.Handler(hub))
	return mux
}
