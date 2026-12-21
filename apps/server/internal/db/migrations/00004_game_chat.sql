-- +goose Up
CREATE TABLE game_chat (
    id       bigserial PRIMARY KEY,
    game_id  text NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    seat     integer,
    username text NOT NULL,
    text     text NOT NULL,
    at_ms    bigint NOT NULL
);
CREATE INDEX game_chat_game ON game_chat (game_id, id);

-- +goose Down
DROP TABLE game_chat;
