// Command server runs the PRODchess backend.
package main

import (
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/prod-chess/server/internal/httpapi"
	"github.com/prod-chess/server/internal/ws"
)

var version = "dev" // overridden via -ldflags "-X main.version=<sha>"

func main() {
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8080"
	}
	hub := ws.NewHub()
	// The browser talks to the Next.js origin, which proxies /ws here, so Origin is the web host.
	origins := os.Getenv("WS_ORIGINS")
	if origins == "" {
		origins = "localhost:3000"
	}
	hub.OriginPatterns = strings.Split(origins, ",")

	srv := &http.Server{
		Addr:              addr,
		Handler:           httpapi.NewRouter(version, hub),
		ReadHeaderTimeout: 5 * time.Second,
	}
	slog.Info("server listening", "addr", addr, "version", version)
	if err := srv.ListenAndServe(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}
