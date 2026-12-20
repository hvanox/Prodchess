-- +goose Up
CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username      text NOT NULL CHECK (username ~ '^[a-zA-Z0-9_]{3,20}$'),
    password_hash text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_lower ON users (lower(username));

CREATE TABLE sessions (
    token_hash bytea PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE ratings (
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    mode       text NOT NULL CHECK (mode IN ('1v1', '2v2', '4v4', 'ffa')),
    rating     double precision NOT NULL DEFAULT 1500,
    rd         double precision NOT NULL DEFAULT 350,
    volatility double precision NOT NULL DEFAULT 0.06,
    games      integer NOT NULL DEFAULT 0,
    wins       integer NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, mode)
);
CREATE INDEX ratings_leaderboard ON ratings (mode, rating DESC);

-- +goose Down
DROP TABLE ratings;
DROP TABLE sessions;
DROP TABLE users;
