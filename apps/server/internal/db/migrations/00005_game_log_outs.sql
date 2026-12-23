-- +goose Up
-- Seats knocked out by a journal entry ([{seat, reason}]), so a replay can show mates as well as
-- resignations. NULL when nobody was, and in games journaled before this column.
ALTER TABLE game_log ADD COLUMN outs jsonb;

-- +goose Down
ALTER TABLE game_log DROP COLUMN outs;
