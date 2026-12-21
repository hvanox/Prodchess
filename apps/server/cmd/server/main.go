// Command server runs the PRODchess backend.
package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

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

	deps := httpapi.Deps{Version: version, Hub: hub, SecureCookies: os.Getenv("COOKIE_SECURE") == "true"}
	if url := os.Getenv("DATABASE_URL"); url != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		pool, err := db.Open(ctx, url)
		if err == nil {
			err = db.Migrate(ctx, pool)
		}
		cancel()
		if err != nil {
			slog.Error("database", "err", err)
			os.Exit(1)
		}
		defer pool.Close()
		deps.Auth = &auth.Service{DB: pool}
		deps.History = &history.Service{DB: pool}
		hub.Auth = httpapi.SessionUser(deps.Auth)
		games := game.NewManager(&game.PGStore{DB: pool}, nil)
		games.Register(hub)
		rctx, rcancel := context.WithTimeout(context.Background(), 30*time.Second)
		n, err := games.Recover(rctx)
		rcancel()
		if err != nil {
			slog.Error("game recovery", "err", err)
			os.Exit(1)
		}
		slog.Info("live games recovered", "count", n)
		if rurl := os.Getenv("REDIS_URL"); rurl != "" {
			opt, err := redis.ParseURL(rurl)
			if err != nil {
				slog.Error("REDIS_URL", "err", err)
				os.Exit(1)
			}
			rdb := redis.NewClient(opt)
			queues := &match.Queues{RDB: rdb, Games: games, Ratings: match.PGRatings{DB: pool}, Clock: realClock{}}
			if err := queues.Reset(context.Background()); err != nil {
				slog.Error("redis", "err", err)
				os.Exit(1)
			}
			queues.Register(hub)
			go queues.Run(context.Background())
			deps.Lobbies = &match.Lobbies{RDB: rdb, Games: games}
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
	} else {
		slog.Warn("DATABASE_URL not set: auth and profile routes are disabled")
	}

	srv := &http.Server{
		Addr:              addr,
		Handler:           httpapi.NewRouter(deps),
		ReadHeaderTimeout: 5 * time.Second,
	}
	slog.Info("server listening", "addr", addr, "version", version)
	if err := srv.ListenAndServe(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

type realClock struct{}

func (realClock) Now() time.Time                         { return time.Now() }
func (realClock) After(d time.Duration) <-chan time.Time { return time.After(d) }
