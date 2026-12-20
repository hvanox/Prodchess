-- +goose Up
CREATE TABLE games (
    id            text PRIMARY KEY,
    mode          text NOT NULL CHECK (mode IN ('1v1', '2v2', '4v4', 'ffa')),
    n             integer NOT NULL CHECK (n BETWEEN 2 AND 8),
    rated         boolean NOT NULL,
    initial_sec   integer NOT NULL,
    increment_sec integer NOT NULL,
    status        text NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'finished')),
    started_at    timestamptz NOT NULL,
    ended_at      timestamptz,
    results       jsonb
);
CREATE INDEX games_live ON games (started_at) WHERE status = 'live';

CREATE TABLE game_seats (
    game_id text NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    seat    integer NOT NULL,
    user_id uuid NOT NULL REFERENCES users (id),
    PRIMARY KEY (game_id, seat)
);
CREATE INDEX game_seats_user ON game_seats (user_id);

-- Journal: moves and non-move eliminations, replayed to rebuild a live game.
CREATE TABLE game_log (
    game_id   text NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    seq       integer NOT NULL,
    kind      text NOT NULL CHECK (kind IN ('move', 'out')),
    seat      integer NOT NULL,
    from_cell text,
    to_cell   text,
    promo     text,
    reason    text,
    at_ms     bigint NOT NULL,
    clocks_ms bigint[] NOT NULL,
    PRIMARY KEY (game_id, seq)
);

-- +goose Down
DROP TABLE game_log;
DROP TABLE game_seats;
DROP TABLE games;
