# syntax=docker/dockerfile:1
# Build context: repository root.

FROM golang:1.27-alpine AS base
WORKDIR /repo/apps/server
ENV GOTOOLCHAIN=local

# --- dev: hot reload with air; source is bind-mounted by compose ---
FROM base AS dev
RUN go install github.com/air-verse/air@latest
CMD ["air", "--build.cmd", "go build -o /tmp/server ./cmd/server", "--build.bin", "/tmp/server", \
     "--build.exclude_dir", "tmp", "--build.poll", "true"]

# --- prod: static binary ---
FROM base AS build
COPY apps/server/go.mod apps/server/go.sum ./
RUN go mod download
COPY apps/server/ ./
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=${VERSION}" -o /out/server ./cmd/server

FROM gcr.io/distroless/static-debian12:nonroot AS prod
COPY --from=build /out/server /server
EXPOSE 8080
ENTRYPOINT ["/server"]
