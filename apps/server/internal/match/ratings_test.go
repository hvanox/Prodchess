package match

import (
	"context"
	"testing"

	"github.com/prod-chess/server/internal/db/dbtest"
)

func TestPGRatingsDefaultAndStored(t *testing.T) {
	pool := dbtest.New(t)
	ctx := context.Background()
	var id string
	if err := pool.QueryRow(ctx, `INSERT INTO users (username, password_hash) VALUES ('rated_one', 'x') RETURNING id::text`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	r := PGRatings{DB: pool}
	if v, err := r.Rating(ctx, id, "2v2"); err != nil || v != 1500 {
		t.Fatalf("default %v %v", v, err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO ratings (user_id, mode, rating) VALUES ($1, '2v2', 1720)`, id); err != nil {
		t.Fatal(err)
	}
	if v, err := r.Rating(ctx, id, "2v2"); err != nil || v != 1720 {
		t.Fatalf("stored %v %v", v, err)
	}
}
