# syntax=docker/dockerfile:1
# Build context: repository root.

FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1

# --- dev: source is bind-mounted; deps live in named volumes ---
FROM base AS dev
CMD ["sh", "-c", "pnpm install --frozen-lockfile && pnpm --filter web dev --hostname 0.0.0.0"]

# --- prod ---
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile
COPY apps/web apps/web
COPY packages packages
RUN pnpm --filter web build

FROM base AS prod
ENV NODE_ENV=production
COPY --from=build /repo /repo
EXPOSE 3000
CMD ["pnpm", "--filter", "web", "start", "--hostname", "0.0.0.0"]
