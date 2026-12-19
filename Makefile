COMPOSE := docker compose -f deploy/compose.yaml --env-file .env

.PHONY: dev test lint up down logs

dev: ## run server and web locally without docker
	cd apps/server && go run ./cmd/server & pnpm dev

test: ## everything CI runs
	cd apps/server && go vet ./... && go test ./...
	pnpm -r --if-present test

lint:
	pnpm -r --if-present lint

up: ## full local stack in docker
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f
