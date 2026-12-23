// Command server runs the PRODchess backend.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/db"
	"github.com/prod-chess/server/internal/game"
	"github.com/prod-chess/server/internal/history"
	"github.com/prod-chess/server/internal/httpapi"
	"github.com/prod-chess/server/internal/match"
	"github.com/prod-chess/server/internal/ws"
)

var version = "dev" // overridden via -ldflags "-X main.version=<sha>"

const (
	startTimeout    = 30 * time.Second
	shutdownTimeout = 10 * time.Second
	// lobbyGrace is how long a private lobby keeps the seat of a player who dropped off.
	lobbyGrace = 20 * time.Second
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

// run serves until ctx ends. Live games stop where they are: every move is journaled before it is
// announced, and the next start picks the games up.
func run(ctx context.Context) error {
	hub := ws.NewHub()
	stopGames := func() {}
	// The browser talks to the Next.js origin, which proxies /ws here, so Origin is the web host.
	hub.OriginPatterns = strings.Split(env("WS_ORIGINS", "localhost:3000"), ",")
	deps := httpapi.Deps{Version: version, Hub: hub, SecureCookies: os.Getenv("COOKIE_SECURE") == "true"}

	if url := os.Getenv("DATABASE_URL"); url != "" {
		pool, err := openDB(ctx, url)
		if err != nil {
			return fmt.Errorf("database: %w", err)
		}
		defer pool.Close()
		games, err := wire(ctx, &deps, hub, pool)
		if err != nil {
			return err
		}
		stopGames = games.Stop
	} else {
		slog.Warn("DATABASE_URL not set: accounts, games and history are disabled")
	}

	srv := &http.Server{
		Addr:              env("ADDR", ":8080"),
		Handler:           httpapi.NewRouter(deps),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	slog.Info("server listening", "addr", srv.Addr, "version", version)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	slog.Info("shutting down")
	sctx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	err := srv.Shutdown(sctx)
	hub.Close() // Shutdown does not know about upgraded connections
	stopGames() // before the deferred pool.Close: a move is announced only if it was journaled
	if errors.Is(err, context.DeadlineExceeded) {
		return nil
	}
	return err
}

func env(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}

func openDB(ctx context.Context, url string) (*pgxpool.Pool, error) {
	ctx, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
	pool, err := db.Open(ctx, url)
	if err != nil {
		return nil, err
	}
	if err := db.Migrate(ctx, pool); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

// wire connects everything that needs the database, and Redis on top of it when configured.
func wire(ctx context.Context, deps *httpapi.Deps, hub *ws.Hub, pool *pgxpool.Pool) (*game.Manager, error) {
	deps.Auth = &auth.Service{DB: pool}
	deps.History = &history.Service{DB: pool}
	hub.Auth = httpapi.SessionUser(deps.Auth)

	games := game.NewManager(&game.PGStore{DB: pool}, nil)
	games.Register(hub)
	rctx, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
	n, err := games.Recover(rctx)
	if err != nil {
		return nil, fmt.Errorf("game recovery: %w", err)
	}
	slog.Info("live games recovered", "count", n)

	if url := os.Getenv("REDIS_URL"); url != "" {
		opt, err := redis.ParseURL(url)
		if err != nil {
			return nil, fmt.Errorf("REDIS_URL: %w", err)
		}
		rdb := redis.NewClient(opt)
		queues := &match.Queues{RDB: rdb, Games: games, Ratings: match.PGRatings{DB: pool}, Clock: realClock{}}
		if err := queues.Reset(ctx); err != nil {
			return nil, fmt.Errorf("redis: %w", err)
		}
		queues.Register(hub)
		go queues.Run(ctx)
		deps.Lobbies = &match.Lobbies{RDB: rdb, Games: games, Grace: lobbyGrace}
		deps.Lobbies.Register(hub)
	} else {
		slog.Warn("REDIS_URL not set: quick search and lobbies are disabled")
	}

	if os.Getenv("DEV_ENDPOINTS") == "1" {
		svc := deps.Auth
		deps.Dev = &httpapi.DevDeps{Games: games, User: func(ctx context.Context, name string) (contracts.User, error) {
			p, err := svc.Profile(ctx, name)
			return p.User, err
		}}
		slog.Warn("DEV_ENDPOINTS=1: development routes enabled under /api/v1/dev")
	}
	return games, nil
}

type realClock struct{}

func (realClock) Now() time.Time                         { return time.Now() }
func (realClock) After(d time.Duration) <-chan time.Time { return time.After(d) }
