// Package httpapi wires the REST API under /api/v1.
package httpapi

import "net/http"

// NewRouter returns the root HTTP handler for the server.
func NewRouter(version string) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /api/v1/health", healthHandler(version))
	return mux
}
