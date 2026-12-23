// Package history serves finished and live games: per-user history, a single game record
// for replay, the leaderboard and the "Now" list.
package history

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/game"
	"github.com/prod-chess/server/internal/ws"
)

const (
	// PageSize is the number of games per history page.
	PageSize        = 20
	leaderboardSize = 100
	liveSize        = 50
	timeFormat      = "2006-01-02T15:04:05.000Z"
)

var (
	errBadMessage   = ws.CodeError("bad_message")
	errUserNotFound = ws.CodeError("user_not_found")
	errGameNotFound = ws.CodeError("game_not_found")
)

type Service struct{ DB *pgxpool.Pool }

type row struct {
	id      string
	mode    contracts.Mode
	n       int
	rated   bool
	status  string
	started time.Time
	results []contracts.SeatResult
}

const gameCols = `g.id, g.mode, g.n, g.rated, g.status, g.started_at, g.results`

func scanRow(r pgx.CollectableRow) (row, error) {
	var x row
	err := r.Scan(&x.id, &x.mode, &x.n, &x.rated, &x.status, &x.started, &x.results)
	return x, err
}

// summaries turns rows into GameSummary with players, keeping the row order.
func (s *Service) summaries(ctx context.Context, rows []row) ([]contracts.GameSummary, error) {
	out := make([]contracts.GameSummary, 0, len(rows))
	if len(rows) == 0 {
		return out, nil
	}
	ids := make([]string, len(rows))
	for i, r := range rows {
		ids[i] = r.id
	}
	q, err := s.DB.Query(ctx, `SELECT s.game_id, s.seat, u.username FROM game_seats s JOIN users u ON u.id = s.user_id
		WHERE s.game_id = ANY($1) ORDER BY s.game_id, s.seat`, ids)
	if err != nil {
		return nil, err
	}
	players := map[string][]contracts.SummaryPlayer{}
	for q.Next() {
		var gid string
		var p contracts.SummaryPlayer
		if err := q.Scan(&gid, &p.Seat, &p.Username); err != nil {
			q.Close()
			return nil, err
		}
		players[gid] = append(players[gid], p)
	}
	q.Close()
	if err := q.Err(); err != nil {
		return nil, err
	}
	for _, r := range rows {
		sum := contracts.GameSummary{ID: r.id, Mode: r.mode, N: r.n, Rated: r.rated, Status: "live", StartedAt: r.started.UTC().Format(timeFormat), Players: players[r.id]}
		if r.status != "live" {
			sum.Status = "finished"
		}
		place := map[int]int{}
		for _, res := range r.results {
			place[res.Seat] = res.Place
		}
		for i := range sum.Players {
			p := &sum.Players[i]
			if r.mode == contracts.Mode2v2 || r.mode == contracts.Mode4v4 {
				t := p.Seat % 2
				p.Team = &t
			}
			if pl, ok := place[p.Seat]; ok && r.status != "live" {
				p.Place = &pl
			}
		}
		if sum.Players == nil {
			sum.Players = []contracts.SummaryPlayer{}
		}
		out = append(out, sum)
	}
	return out, nil
}

func encodeCursor(r row) string {
	return base64.RawURLEncoding.EncodeToString([]byte(r.started.UTC().Format(time.RFC3339Nano) + "|" + r.id))
}

func decodeCursor(c string) (time.Time, string, error) {
	b, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return time.Time{}, "", errBadMessage
	}
	at, id, ok := strings.Cut(string(b), "|")
	t, err := time.Parse(time.RFC3339Nano, at)
	if !ok || err != nil || id == "" {
		return time.Time{}, "", errBadMessage
	}
	return t, id, nil
}

// UserGames lists a user's games, newest first, PageSize at a time. Aborted games are left out.
func (s *Service) UserGames(ctx context.Context, username, cursor string) (contracts.GamesPage, error) {
	var userID string
	err := s.DB.QueryRow(ctx, `SELECT id::text FROM users WHERE lower(username) = lower($1)`, username).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return contracts.GamesPage{}, errUserNotFound
	}
	if err != nil {
		return contracts.GamesPage{}, err
	}
	after, afterID := time.Date(9999, 1, 1, 0, 0, 0, 0, time.UTC), ""
	if cursor != "" {
		if after, afterID, err = decodeCursor(cursor); err != nil {
			return contracts.GamesPage{}, err
		}
	}
	q, err := s.DB.Query(ctx, `SELECT `+gameCols+` FROM games g JOIN game_seats s ON s.game_id = g.id
		WHERE s.user_id = $1 AND g.status <> 'aborted' AND (g.started_at, g.id) < ($2, $3)
		ORDER BY g.started_at DESC, g.id DESC LIMIT $4`, userID, after, afterID, PageSize+1)
	if err != nil {
		return contracts.GamesPage{}, err
	}
	rows, err := pgx.CollectRows(q, scanRow)
	if err != nil {
		return contracts.GamesPage{}, err
	}
	page := contracts.GamesPage{}
	if len(rows) > PageSize {
		rows = rows[:PageSize]
		c := encodeCursor(rows[PageSize-1])
		page.NextCursor = &c
	}
	page.Items, err = s.summaries(ctx, rows)
	return page, err
}

// Game is the full record for replay; Results is nil while the game is live.
func (s *Service) Game(ctx context.Context, id string) (contracts.GameRecord, error) {
	var rec contracts.GameRecord
	q, err := s.DB.Query(ctx, `SELECT `+gameCols+`, g.initial_sec, g.increment_sec FROM games g WHERE g.id = $1`, id)
	if err != nil {
		return rec, err
	}
	var r row
	found := false
	for q.Next() {
		found = true
		if err := q.Scan(&r.id, &r.mode, &r.n, &r.rated, &r.status, &r.started, &r.results, &rec.TimeControl.InitialSec, &rec.TimeControl.IncrementSec); err != nil {
			q.Close()
			return rec, err
		}
	}
	q.Close()
	if err := q.Err(); err != nil {
		return rec, err
	}
	if !found {
		return rec, errGameNotFound
	}
	sums, err := s.summaries(ctx, []row{r})
	if err != nil {
		return rec, err
	}
	rec.Summary = sums[0]
	if r.status != "live" {
		rec.Results = r.results
	}
	mq, err := s.DB.Query(ctx, `SELECT kind, seat, coalesce(from_cell, ''), coalesce(to_cell, ''), promo, coalesce(reason, ''), at_ms, outs
		FROM game_log WHERE game_id = $1 ORDER BY seq`, id)
	if err != nil {
		return rec, err
	}
	rec.Moves, rec.Outs = []contracts.MoveRecord{}, []contracts.OutRecord{}
	for mq.Next() {
		var m contracts.MoveRecord
		var kind, reason string
		var promo *string
		var outs []game.Out
		if err := mq.Scan(&kind, &m.Seat, &m.From, &m.To, &promo, &reason, &m.AtMs, &outs); err != nil {
			mq.Close()
			return rec, err
		}
		if kind == "out" && len(outs) == 0 { // journaled before outs were kept
			outs = []game.Out{{Seat: m.Seat, Reason: reason}}
		}
		plies := len(rec.Moves)
		if kind == "move" {
			plies++
		}
		for _, o := range outs {
			rec.Outs = append(rec.Outs, contracts.OutRecord{Ply: plies, Seat: o.Seat, Reason: o.Reason})
		}
		if kind != "move" {
			continue
		}
		if promo != nil {
			p := contracts.PieceType(*promo)
			m.Promo = &p
		}
		m.Ply = len(rec.Moves)
		rec.Moves = append(rec.Moves, m)
	}
	mq.Close()
	if err := mq.Err(); err != nil {
		return rec, err
	}
	cq, err := s.DB.Query(ctx, `SELECT seat, username, text, at_ms FROM game_chat WHERE game_id = $1 ORDER BY id`, id)
	if err != nil {
		return rec, err
	}
	rec.Chat, err = pgx.CollectRows(cq, func(r pgx.CollectableRow) (contracts.ChatLine, error) {
		var l contracts.ChatLine
		err := r.Scan(&l.Seat, &l.Username, &l.Text, &l.AtMs)
		return l, err
	})
	if rec.Chat == nil {
		rec.Chat = []contracts.ChatLine{}
	}
	return rec, err
}

// Leaderboard is the top players of a mode by rating (at least one rated game).
func (s *Service) Leaderboard(ctx context.Context, mode contracts.Mode) (contracts.Leaderboard, error) {
	switch mode {
	case contracts.Mode1v1, contracts.Mode2v2, contracts.Mode4v4, contracts.ModeFFA:
	default:
		return contracts.Leaderboard{}, errBadMessage
	}
	q, err := s.DB.Query(ctx, `SELECT u.id::text, u.username, u.created_at, r.rating FROM ratings r JOIN users u ON u.id = r.user_id
		WHERE r.mode = $1 AND r.games > 0 ORDER BY r.rating DESC, lower(u.username) LIMIT $2`, mode, leaderboardSize)
	if err != nil {
		return contracts.Leaderboard{}, err
	}
	lb := contracts.Leaderboard{Mode: mode, Items: []contracts.LeaderboardItem{}}
	for q.Next() {
		var it contracts.LeaderboardItem
		var created time.Time
		if err := q.Scan(&it.User.ID, &it.User.Username, &created, &it.Rating); err != nil {
			q.Close()
			return lb, err
		}
		it.User.CreatedAt = created.UTC().Format(timeFormat)
		it.Rank = len(lb.Items) + 1
		lb.Items = append(lb.Items, it)
	}
	q.Close()
	return lb, q.Err()
}

// Live lists games in progress, newest first.
func (s *Service) Live(ctx context.Context) (contracts.LiveGames, error) {
	q, err := s.DB.Query(ctx, `SELECT `+gameCols+` FROM games g WHERE g.status = 'live' ORDER BY g.started_at DESC, g.id DESC LIMIT $1`, liveSize)
	if err != nil {
		return contracts.LiveGames{}, err
	}
	rows, err := pgx.CollectRows(q, scanRow)
	if err != nil {
		return contracts.LiveGames{}, err
	}
	items, err := s.summaries(ctx, rows)
	return contracts.LiveGames{Items: items}, err
}
