package match

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/prod-chess/server/internal/contracts"
)

// PGRatings reads ratings from Postgres; players without a rating in the mode get 1500.
type PGRatings struct{ DB *pgxpool.Pool }

func (r PGRatings) Rating(ctx context.Context, userID string, mode contracts.Mode) (float64, error) {
	var v float64
	err := r.DB.QueryRow(ctx, `SELECT rating FROM ratings WHERE user_id = $1 AND mode = $2`, userID, mode).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		return 1500, nil
	}
	return v, err
}
