package poly

import (
	"math"
	"sort"

	"github.com/prod-chess/server/internal/contracts"
)

// Results gives final places and points, or nil while the game is running.
// FFA: by points, ties broken by survival (alive beats out, later out beats earlier); full
// ties share a place. Teams: the winning team's seats are 1st, the others 2nd; the winner is
// the only team left, or the higher sum of points at the round limit (equal sums: all 1st).
func (g *Game) Results() []contracts.SeatResult {
	if !g.over {
		return nil
	}
	n := len(g.seats)
	out := make([]contracts.SeatResult, n)
	for s := range n {
		out[s] = contracts.SeatResult{Seat: s, Points: g.seats[s].points}
	}
	if g.teams {
		var sum [2]int
		alive := [2]bool{}
		for s, st := range g.seats {
			sum[s%2] += st.points
			alive[s%2] = alive[s%2] || st.alive
		}
		winner := -1 // -1: draw
		switch {
		case g.reason == "team_win" && alive[0] != alive[1]:
			winner = 0
			if alive[1] {
				winner = 1
			}
		case sum[0] != sum[1]:
			winner = 0
			if sum[1] > sum[0] {
				winner = 1
			}
		}
		for s := range out {
			out[s].Place = 1
			if winner >= 0 && s%2 != winner {
				out[s].Place = 2
			}
		}
		return out
	}
	survival := func(s int) int {
		if g.seats[s].alive {
			return math.MaxInt
		}
		return g.seats[s].outOrder
	}
	order := make([]int, n)
	for i := range order {
		order[i] = i
	}
	better := func(a, b int) bool {
		if g.seats[a].points != g.seats[b].points {
			return g.seats[a].points > g.seats[b].points
		}
		return survival(a) > survival(b)
	}
	sort.SliceStable(order, func(i, j int) bool { return better(order[i], order[j]) })
	for i, s := range order {
		out[s].Place = i + 1
		if i > 0 && !better(order[i-1], s) {
			out[s].Place = out[order[i-1]].Place
		}
	}
	return out
}
