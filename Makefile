COMPOSE := docker compose -f deploy/compose.yaml --env-file .env

.PHONY: dev test lint up down logs

dev: ## run server and web locally without docker
	cd apps/server && go run ./cmd/server & pnpm dev

test: ## everything CI runs
	# -count=1: contract fixtures live outside the Go module, so Go's test cache cannot see them change
	cd apps/server && go vet ./... && go test -count=1 ./...
	pnpm -r --if-present test

lint:
	pnpm -r --if-present lint

up: ## full local stack in docker
	@test -f .env || cp .env.example .env
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f
