package db_test

import (
	"context"
	"testing"

	"github.com/prod-chess/server/internal/db"
	"github.com/prod-chess/server/internal/db/dbtest"
)

func TestMigrateIdempotent(t *testing.T) {
	pool := dbtest.New(t)
	ctx := context.Background()
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatalf("second migrate: %v", err)
	}
	for _, table := range []string{"users", "sessions", "ratings"} {
		var ok bool
		if err := pool.QueryRow(ctx, "SELECT to_regclass($1) IS NOT NULL", table).Scan(&ok); err != nil || !ok {
			t.Fatalf("table %s missing: %v", table, err)
		}
	}
}
