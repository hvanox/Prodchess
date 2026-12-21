package game

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/contracts"
)

// PGStore keeps games in Postgres (tables games, game_seats, game_log).
type PGStore struct{ DB *pgxpool.Pool }

func (s *PGStore) CreateGame(ctx context.Context, g SavedGame) error {
	return pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO games (id, mode, n, rated, initial_sec, increment_sec, started_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7)`, g.ID, g.Spec.Mode, g.Spec.N, g.Spec.Rated,
			g.Spec.TimeControl.InitialSec, g.Spec.TimeControl.IncrementSec, g.StartedAt)
		if err != nil {
			return err
		}
		for seat, u := range g.Spec.Players {
			if _, err := tx.Exec(ctx, `INSERT INTO game_seats (game_id, seat, user_id) VALUES ($1, $2, $3)`, g.ID, seat, u.ID); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *PGStore) Append(ctx context.Context, id string, r LogRecord) error {
	var promo *string
	if r.Promo != nil {
		promo = ptr(string(*r.Promo))
	}
	_, err := s.DB.Exec(ctx, `INSERT INTO game_log (game_id, seq, kind, seat, from_cell, to_cell, promo, reason, at_ms, clocks_ms)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''), $7, NULLIF($8, ''), $9, $10)`,
		id, r.Seq, r.Kind, r.Seat, string(r.From), string(r.To), promo, r.Reason, r.AtMs, r.ClocksMs)
	return err
}

func (s *PGStore) Finish(ctx context.Context, id string, results []contracts.SeatResult, endedAt time.Time, aborted bool) error {
	b, err := json.Marshal(results)
	if err != nil {
		return err
	}
	status := "finished"
	if aborted {
		status = "aborted"
	}
	_, err = s.DB.Exec(ctx, `UPDATE games SET status = $4, ended_at = $2, results = $3, rated = rated AND NOT $5 WHERE id = $1`,
		id, endedAt, b, status, aborted)
	return err
}

func (s *PGStore) LoadLive(ctx context.Context) ([]SavedGame, error) {
	rows, err := s.DB.Query(ctx, `SELECT id, mode, n, rated, initial_sec, increment_sec, started_at
		FROM games WHERE status = 'live' ORDER BY started_at`)
	if err != nil {
		return nil, err
	}
	games, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (SavedGame, error) {
		var g SavedGame
		err := r.Scan(&g.ID, &g.Spec.Mode, &g.Spec.N, &g.Spec.Rated, &g.Spec.TimeControl.InitialSec,
			&g.Spec.TimeControl.IncrementSec, &g.StartedAt)
		return g, err
	})
	if err != nil {
		return nil, err
	}
	for i := range games {
		g := &games[i]
		rows, err := s.DB.Query(ctx, `SELECT u.id::text, u.username, u.created_at FROM game_seats s
			JOIN users u ON u.id = s.user_id WHERE s.game_id = $1 ORDER BY s.seat`, g.ID)
		if err != nil {
			return nil, err
		}
		g.Spec.Players, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (contracts.User, error) {
			var u contracts.User
			var created time.Time
			err := r.Scan(&u.ID, &u.Username, &created)
			u.CreatedAt = created.UTC().Format("2006-01-02T15:04:05.000Z")
			return u, err
		})
		if err != nil {
			return nil, err
		}
		rows, err = s.DB.Query(ctx, `SELECT seq, kind, seat, coalesce(from_cell, ''), coalesce(to_cell, ''), promo,
			coalesce(reason, ''), at_ms, clocks_ms FROM game_log WHERE game_id = $1 ORDER BY seq`, g.ID)
		if err != nil {
			return nil, err
		}
		g.Log, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (LogRecord, error) {
			var l LogRecord
			var from, to string
			var promo *string
			err := r.Scan(&l.Seq, &l.Kind, &l.Seat, &from, &to, &promo, &l.Reason, &l.AtMs, &l.ClocksMs)
			l.From, l.To = contracts.CellID(from), contracts.CellID(to)
			if promo != nil {
				l.Promo = ptr(contracts.PieceType(*promo))
			}
			return l, err
		})
		if err != nil {
			return nil, err
		}
	}
	return games, nil
}
