-- +goose Up
ALTER TABLE games DROP CONSTRAINT games_status_check;
ALTER TABLE games ADD CONSTRAINT games_status_check CHECK (status IN ('live', 'finished', 'aborted'));

-- +goose Down
UPDATE games SET status = 'finished' WHERE status = 'aborted';
ALTER TABLE games DROP CONSTRAINT games_status_check;
ALTER TABLE games ADD CONSTRAINT games_status_check CHECK (status IN ('live', 'finished'));
