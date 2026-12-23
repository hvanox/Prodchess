COMPOSE := docker compose -f deploy/compose.yaml --env-file .env

# `make dev` runs the server on the host, so it reaches the containers through localhost.
LOCAL_DATABASE_URL ?= postgres://prodchess:prodchess@localhost:5432/prodchess?sslmode=disable
LOCAL_REDIS_URL ?= redis://localhost:6379/0

.PHONY: dev deps test lint up down logs

dev: deps ## server and web on the host, Postgres and Redis in docker; Ctrl+C stops both
	@trap 'kill 0' INT TERM EXIT; \
	(cd apps/server && DATABASE_URL="$(LOCAL_DATABASE_URL)" REDIS_URL="$(LOCAL_REDIS_URL)" DEV_ENDPOINTS=1 go run ./cmd/server) & \
	pnpm dev

deps: .env ## Postgres and Redis only
	$(COMPOSE) up -d --wait postgres redis

test: ## everything CI runs
	# -count=1: contract fixtures live outside the Go module, so Go's test cache cannot see them change
	cd apps/server && go vet ./... && go test -count=1 ./...
	pnpm -r --if-present test

lint:
	pnpm -r --if-present lint

up: .env ## full local stack in docker
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f

.env:
	cp .env.example .env
