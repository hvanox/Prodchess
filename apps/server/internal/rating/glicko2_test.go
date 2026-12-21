package rating

import (
	"math"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
)

func near(a, b, eps float64) bool { return math.Abs(a-b) <= eps }

// The worked example from Glickman, "Example of the Glicko-2 system" (2012).
func TestGlickmanExample(t *testing.T) {
	p := Player{R: 1500, RD: 200, Vol: 0.06}
	got := Update(p, []Game{
		{Opp: Player{R: 1400, RD: 30, Vol: 0.06}, Score: 1, Weight: 1},
		{Opp: Player{R: 1550, RD: 100, Vol: 0.06}, Score: 0, Weight: 1},
		{Opp: Player{R: 1700, RD: 300, Vol: 0.06}, Score: 0, Weight: 1},
	})
	if !near(got.R, 1464.06, 0.01) || !near(got.RD, 151.52, 0.01) || !near(got.Vol, 0.05999, 0.00001) {
		t.Fatalf("got %+v, want 1464.06 / 151.52 / 0.05999", got)
	}
}

func TestOneVsOne(t *testing.T) {
	fresh := []Player{Default, Default}
	won := Rate(contracts.Mode1v1, fresh, []int{1, 2})
	if won[0].R <= 1500 || won[1].R >= 1500 || !near(won[0].R-1500, 1500-won[1].R, 1e-9) {
		t.Fatalf("decisive %+v", won)
	}
	drawn := Rate(contracts.Mode1v1, fresh, []int{1, 1})
	if !near(drawn[0].R, 1500, 1e-9) || drawn[0].RD >= 350 {
		t.Fatalf("draw between equals %+v", drawn)
	}
}

func TestFFAOrderOfDeltas(t *testing.T) {
	players := make([]Player, 5)
	for i := range players {
		players[i] = Default
	}
	got := Rate(contracts.ModeFFA, players, []int{1, 2, 3, 4, 5})
	for i := 1; i < len(got); i++ {
		if got[i].R >= got[i-1].R {
			t.Fatalf("place %d rated %.1f ≥ place %d %.1f", i+1, got[i].R, i, got[i-1].R)
		}
	}
	if !near(got[2].R, 1500, 1e-9) {
		t.Fatalf("middle place should stay at 1500: %.3f", got[2].R)
	}
	// one FFA game weighs like one game: the winner gains no more than a 1v1 winner
	if one := Rate(contracts.Mode1v1, []Player{Default, Default}, []int{1, 2}); got[0].R > one[0].R+1e-9 {
		t.Fatalf("FFA win %.1f > 1v1 win %.1f", got[0].R, one[0].R)
	}
}

func TestTeamsSameDirection(t *testing.T) {
	players := []Player{{R: 1700, RD: 80, Vol: 0.06}, {R: 1500, RD: 80, Vol: 0.06}, {R: 1400, RD: 80, Vol: 0.06}, {R: 1500, RD: 80, Vol: 0.06}}
	got := Rate(contracts.Mode2v2, players, []int{1, 2, 1, 2}) // team 0 (seats 0, 2) wins
	if got[0].R <= 1700 || got[2].R <= 1400 || got[1].R >= 1500 || got[3].R >= 1500 {
		t.Fatalf("%+v", got)
	}
	// the weaker winner gains more: the opposing team was relatively stronger for them
	if got[2].R-1400 <= got[0].R-1700 {
		t.Fatalf("weaker winner +%.1f, stronger +%.1f", got[2].R-1400, got[0].R-1700)
	}
}

func TestRDFloor(t *testing.T) {
	p := Player{R: 1500, RD: 46, Vol: 0.03}
	for range 50 {
		p = Rate(contracts.Mode1v1, []Player{p, {R: 1500, RD: 46, Vol: 0.03}}, []int{1, 1})[0]
	}
	if p.RD < MinRD {
		t.Fatalf("RD %.2f below floor", p.RD)
	}
}
