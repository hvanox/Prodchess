// Package auth handles accounts and sessions (login + password only in v1). A later login
// method (e.g. Telegram) only needs to find or create the user and call startSession.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"log/slog"
	"regexp"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/contracts"
)

// SessionTTL is how long a session cookie stays valid.
const SessionTTL = 30 * 24 * time.Hour

const (
	minPassword = 8   // characters
	maxPassword = 128 // bytes
)

// CodeError carries a contract error code (packages/contracts/src/errors.ts).
type CodeError string

func (e CodeError) Error() string { return string(e) }

var usernameRe = regexp.MustCompile(`^[a-zA-Z0-9_]{3,20}$`)

// Modes lists the rating modes in contract order.
var Modes = []contracts.Mode{contracts.Mode1v1, contracts.Mode2v2, contracts.Mode4v4, contracts.ModeFFA}

type Service struct {
	DB  *pgxpool.Pool
	Now func() time.Time // defaults to time.Now
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func formatTime(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }

func hashToken(tok string) []byte {
	h := sha256.Sum256([]byte(tok))
	return h[:]
}

var (
	dummyOnce sync.Once
	dummyHash string
)

// burnHash spends the same time as a real password check, so a missing user is not
// distinguishable from a wrong password by timing.
func burnHash(pw string) {
	dummyOnce.Do(func() { dummyHash, _ = HashPassword("dummy password for timing") })
	VerifyPassword(dummyHash, pw)
}

// Register creates the account and starts a session. Returns the session token.
func (s *Service) Register(ctx context.Context, username, password string) (contracts.User, string, error) {
	if !usernameRe.MatchString(username) {
		return contracts.User{}, "", CodeError("invalid_username")
	}
	if len(password) > maxPassword {
		return contracts.User{}, "", CodeError("bad_message")
	}
	if utf8.RuneCountInString(password) < minPassword {
		return contracts.User{}, "", CodeError("weak_password")
	}
	hash, err := HashPassword(password)
	if err != nil {
		return contracts.User{}, "", err
	}
	var u contracts.User
	var created time.Time
	err = s.DB.QueryRow(ctx,
		`INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id::text, username, created_at`,
		username, hash).Scan(&u.ID, &u.Username, &created)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return contracts.User{}, "", CodeError("username_taken")
	}
	if err != nil {
		return contracts.User{}, "", err
	}
	u.CreatedAt = formatTime(created)
	tok, err := s.startSession(ctx, u.ID)
	return u, tok, err
}

// Login checks the password and starts a session.
func (s *Service) Login(ctx context.Context, username, password string) (contracts.User, string, error) {
	if len(password) > maxPassword || !usernameRe.MatchString(username) {
		burnHash(password)
		return contracts.User{}, "", CodeError("bad_credentials")
	}
	var u contracts.User
	var created time.Time
	var hash string
	err := s.DB.QueryRow(ctx,
		`SELECT id::text, username, created_at, password_hash FROM users WHERE lower(username) = lower($1)`,
		username).Scan(&u.ID, &u.Username, &created, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		burnHash(password)
		return contracts.User{}, "", CodeError("bad_credentials")
	}
	if err != nil {
		return contracts.User{}, "", err
	}
	if !VerifyPassword(hash, password) {
		return contracts.User{}, "", CodeError("bad_credentials")
	}
	u.CreatedAt = formatTime(created)
	tok, err := s.startSession(ctx, u.ID)
	return u, tok, err
}

func (s *Service) startSession(ctx context.Context, userID string) (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	tok := base64.RawURLEncoding.EncodeToString(b)
	_, err := s.DB.Exec(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
		hashToken(tok), userID, s.now().Add(SessionTTL))
	if err != nil {
		return "", err
	}
	// expired sessions are of no use to anyone; sign-ins are rare enough to sweep them here
	if _, err := s.DB.Exec(ctx, `DELETE FROM sessions WHERE expires_at <= $1`, s.now()); err != nil {
		slog.Warn("expired sessions not swept", "err", err)
	}
	return tok, nil
}

// Logout deletes the session; unknown tokens are not an error.
func (s *Service) Logout(ctx context.Context, token string) error {
	_, err := s.DB.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, hashToken(token))
	return err
}

// UserBySession resolves a session token to its user, or CodeError("unauthorized").
func (s *Service) UserBySession(ctx context.Context, token string) (contracts.User, error) {
	var u contracts.User
	var created time.Time
	err := s.DB.QueryRow(ctx, `
		SELECT u.id::text, u.username, u.created_at FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > $2`, hashToken(token), s.now()).Scan(&u.ID, &u.Username, &created)
	if errors.Is(err, pgx.ErrNoRows) {
		return contracts.User{}, CodeError("unauthorized")
	}
	if err != nil {
		return contracts.User{}, err
	}
	u.CreatedAt = formatTime(created)
	return u, nil
}

// Profile returns the public profile; ratings default to 1500/350 for modes never played.
// Rating.games counts rated games in the mode; stats count every finished game.
func (s *Service) Profile(ctx context.Context, username string) (contracts.Profile, error) {
	var p contracts.Profile
	if !usernameRe.MatchString(username) {
		return p, CodeError("user_not_found")
	}
	var created time.Time
	err := s.DB.QueryRow(ctx, `SELECT id::text, username, created_at FROM users WHERE lower(username) = lower($1)`,
		username).Scan(&p.User.ID, &p.User.Username, &created)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, CodeError("user_not_found")
	}
	if err != nil {
		return p, err
	}
	p.User.CreatedAt = formatTime(created)
	byMode := map[contracts.Mode]contracts.Rating{}
	rows, err := s.DB.Query(ctx, `SELECT mode, rating, rd, games FROM ratings WHERE user_id = $1`, p.User.ID)
	if err != nil {
		return p, err
	}
	defer rows.Close()
	for rows.Next() {
		var r contracts.Rating
		if err := rows.Scan(&r.Mode, &r.Rating, &r.RD, &r.Games); err != nil {
			return p, err
		}
		byMode[r.Mode] = r
	}
	if err := rows.Err(); err != nil {
		return p, err
	}
	// played: finished games, rated or not (aborted ones never started); won: first place
	// while someone placed lower (a draw is not a win)
	err = s.DB.QueryRow(ctx, `
		SELECT count(*),
		       count(*) FILTER (WHERE (g.results -> gs.seat ->> 'place')::int = 1
		                          AND jsonb_path_exists(g.results, '$[*] ? (@.place > 1)'))
		FROM games g JOIN game_seats gs ON gs.game_id = g.id
		WHERE gs.user_id = $1 AND g.status = 'finished'`, p.User.ID).Scan(&p.Stats.Played, &p.Stats.Won)
	if err != nil {
		return p, err
	}
	for _, m := range Modes {
		r, ok := byMode[m]
		if !ok {
			r = contracts.Rating{Mode: m, Rating: 1500, RD: 350}
		}
		p.Ratings = append(p.Ratings, r)
	}
	return p, nil
}
