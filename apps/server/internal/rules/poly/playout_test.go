package poly

import (
	"math/rand/v2"
	"testing"
)

// Random games on every board size must keep the invariants and never panic.
func TestRandomPlayouts(t *testing.T) {
	configs := []struct {
		n     int
		teams bool
	}{{3, false}, {4, false}, {5, false}, {6, false}, {7, false}, {8, false}, {4, true}, {8, true}}
	for _, cfg := range configs {
		for seed := range uint64(3) {
			rng := rand.New(rand.NewPCG(seed, uint64(cfg.n)))
			g, err := NewGame(cfg.n, cfg.teams)
			if err != nil {
				t.Fatal(err)
			}
			for ply := 0; ply < 600 && !g.Over(); ply++ {
				if !g.Alive(g.Turn()) {
					t.Fatalf("n=%d: turn %d is out", cfg.n, g.Turn())
				}
				ms := g.LegalMoves()
				if len(ms) == 0 {
					t.Fatalf("n=%d seed=%d ply %d: seat %d to move has no moves", cfg.n, seed, ply, g.Turn())
				}
				if _, err := g.Play(g.Turn(), ms[rng.IntN(len(ms))]); err != nil {
					t.Fatalf("legal move rejected: %v", err)
				}
				for _, p := range g.Pieces() {
					if !g.Alive(p.Seat) && (!p.Dead || p.Type == "K") {
						t.Fatalf("out seat %d still has a live %s on %s", p.Seat, p.Type, p.Cell)
					}
				}
			}
			if g.Over() && len(g.Results()) != cfg.n {
				t.Fatal("results missing")
			}
		}
	}
}
