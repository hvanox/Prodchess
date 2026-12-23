package game

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/rating"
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
	_, err := s.DB.Exec(ctx, `INSERT INTO game_log (game_id, seq, kind, seat, from_cell, to_cell, promo, reason, at_ms, clocks_ms, outs)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''), $7, NULLIF($8, ''), $9, $10, $11)`,
		id, r.Seq, r.Kind, r.Seat, string(r.From), string(r.To), promo, r.Reason, r.AtMs, r.ClocksMs, r.Outs)
	return err
}

func (s *PGStore) AppendChat(ctx context.Context, id string, l contracts.ChatLine) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO game_chat (game_id, seat, username, text, at_ms) VALUES ($1, $2, $3, $4, $5)`,
		id, l.Seat, l.Username, l.Text, l.AtMs)
	return err
}

func (s *PGStore) Finish(ctx context.Context, id string, results []contracts.SeatResult, endedAt time.Time, aborted bool) ([]contracts.SeatResult, error) {
	out := slices.Clone(results)
	err := pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		var mode contracts.Mode
		var rated bool
		if err := tx.QueryRow(ctx, `SELECT mode, rated FROM games WHERE id = $1 FOR UPDATE`, id).Scan(&mode, &rated); err != nil {
			return err
		}
		if rated && !aborted {
			if err := rateTx(ctx, tx, id, mode, out); err != nil {
				return err
			}
		}
		b, err := json.Marshal(out)
		if err != nil {
			return err
		}
		status := "finished"
		if aborted {
			status = "aborted"
		}
		_, err = tx.Exec(ctx, `UPDATE games SET status = $2, ended_at = $3, results = $4, rated = rated AND NOT $5 WHERE id = $1`,
			id, status, endedAt, b, aborted)
		return err
	})
	if err != nil {
		return results, err
	}
	return out, nil
}

// rateTx updates every seat's rating in mode and fills RatingDelta. Rating rows are created
// if missing and locked in user-id order, so concurrent finishes cannot lose an update.
func rateTx(ctx context.Context, tx pgx.Tx, id string, mode contracts.Mode, results []contracts.SeatResult) error {
	rows, err := tx.Query(ctx, `SELECT user_id::text FROM game_seats WHERE game_id = $1 ORDER BY seat`, id)
	if err != nil {
		return err
	}
	userIDs, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	if len(userIDs) != len(results) {
		return fmt.Errorf("rate %s: %d seats, %d results", id, len(userIDs), len(results))
	}
	if _, err := tx.Exec(ctx, `INSERT INTO ratings (user_id, mode) SELECT unnest($1::uuid[]), $2 ON CONFLICT DO NOTHING`, userIDs, mode); err != nil {
		return err
	}
	rows, err = tx.Query(ctx, `SELECT user_id::text, rating, rd, volatility FROM ratings
		WHERE mode = $2 AND user_id = ANY($1::uuid[]) ORDER BY user_id FOR UPDATE`, userIDs, mode)
	if err != nil {
		return err
	}
	byUser := map[string]rating.Player{}
	for rows.Next() {
		var uid string
		var p rating.Player
		if err := rows.Scan(&uid, &p.R, &p.RD, &p.Vol); err != nil {
			rows.Close()
			return err
		}
		byUser[uid] = p
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	before := make([]rating.Player, len(results))
	places := make([]int, len(results))
	someoneLost := false
	for _, r := range results {
		before[r.Seat] = byUser[userIDs[r.Seat]]
		places[r.Seat] = r.Place
		someoneLost = someoneLost || r.Place > 1
	}
	after := rating.Rate(mode, before, places)
	for i := range results {
		seat := results[i].Seat
		delta := math.Round((after[seat].R-before[seat].R)*10) / 10
		results[i].RatingDelta = &delta
		win := 0
		if results[i].Place == 1 && someoneLost {
			win = 1
		}
		// the stored rating moves by exactly the reported (rounded) delta
		if _, err := tx.Exec(ctx, `UPDATE ratings SET rating = rating + $3, rd = $4, volatility = $5, games = games + 1, wins = wins + $6
			WHERE user_id = $1 AND mode = $2`, userIDs[seat], mode, delta, after[seat].RD, after[seat].Vol, win); err != nil {
			return err
		}
	}
	return nil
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
