// Command server runs the PRODchess backend.
package main

import (
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/prod-chess/server/internal/httpapi"
)

var version = "dev" // overridden via -ldflags "-X main.version=<sha>"

func main() {
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8080"
	}
	srv := &http.Server{
		Addr:              addr,
		Handler:           httpapi.NewRouter(version),
		ReadHeaderTimeout: 5 * time.Second,
	}
	slog.Info("server listening", "addr", addr, "version", version)
	if err := srv.ListenAndServe(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}
