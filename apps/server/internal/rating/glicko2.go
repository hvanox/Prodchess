// Package rating implements Glicko-2 (Glickman 2012) and how each mode maps a finished
// game onto it (spec §3.4). One game is one rating period.
package rating

import (
	"math"

	"github.com/prod-chess/server/internal/contracts"
)

const (
	scale = 173.7178
	tau   = 0.5
	eps   = 1e-6
	// MinRD keeps ratings responsive (Lichess uses the same floor); MaxRD is a new player's RD.
	MinRD = 45.0
	MaxRD = 350.0
)

// Player is a rating on the Glicko scale.
type Player struct{ R, RD, Vol float64 }

// Default is a new player.
var Default = Player{R: 1500, RD: MaxRD, Vol: 0.06}

// Game is one result against an opponent; Weight scales how much evidence it carries.
type Game struct {
	Opp    Player
	Score  float64 // 1 win, 0.5 draw, 0 loss
	Weight float64
}

func g(phi float64) float64 { return 1 / math.Sqrt(1+3*phi*phi/(math.Pi*math.Pi)) }

// Update applies one rating period with (weighted) games.
func Update(p Player, games []Game) Player {
	mu, phi, sigma := (p.R-1500)/scale, p.RD/scale, p.Vol
	if len(games) == 0 {
		return clamp(Player{R: p.R, RD: math.Sqrt(phi*phi+sigma*sigma) * scale, Vol: sigma})
	}
	var vInv, sum float64
	for _, gm := range games {
		muJ, phiJ := (gm.Opp.R-1500)/scale, gm.Opp.RD/scale
		gj := g(phiJ)
		e := 1 / (1 + math.Exp(-gj*(mu-muJ)))
		vInv += gm.Weight * gj * gj * e * (1 - e)
		sum += gm.Weight * gj * (gm.Score - e)
	}
	v := 1 / vInv
	delta := v * sum

	// new volatility: Illinois algorithm (step 5 of the paper)
	a := math.Log(sigma * sigma)
	f := func(x float64) float64 {
		ex := math.Exp(x)
		d := phi*phi + v + ex
		return ex*(delta*delta-phi*phi-v-ex)/(2*d*d) - (x-a)/(tau*tau)
	}
	A := a
	var B float64
	if delta*delta > phi*phi+v {
		B = math.Log(delta*delta - phi*phi - v)
	} else {
		k := 1.0
		for f(a-k*tau) < 0 {
			k++
		}
		B = a - k*tau
	}
	fA, fB := f(A), f(B)
	for math.Abs(B-A) > eps {
		C := A + (A-B)*fA/(fB-fA)
		fC := f(C)
		if fC*fB <= 0 {
			A, fA = B, fB
		} else {
			fA /= 2
		}
		B, fB = C, fC
	}
	sigmaNew := math.Exp(A / 2)

	phiStar := math.Sqrt(phi*phi + sigmaNew*sigmaNew)
	phiNew := 1 / math.Sqrt(1/(phiStar*phiStar)+1/v)
	muNew := mu + phiNew*phiNew*sum
	return clamp(Player{R: muNew*scale + 1500, RD: phiNew * scale, Vol: sigmaNew})
}

func clamp(p Player) Player {
	p.RD = math.Min(MaxRD, math.Max(MinRD, p.RD))
	return p
}

func score(mine, theirs int) float64 {
	switch {
	case mine < theirs:
		return 1
	case mine > theirs:
		return 0
	}
	return 0.5
}

// Rate returns everyone's new rating after a game; places[i] is seat i's final place.
//   - 1v1: an ordinary game.
//   - FFA: a game against every other player by place, each weighted 1/(N−1), so one FFA
//     game carries as much evidence as one 1v1 game.
//   - 2v2/4v4 (team = seat%2): one game against the opposing team as a composite player
//     (mean rating, root-mean-square RD), scored by the team result.
func Rate(mode contracts.Mode, players []Player, places []int) []Player {
	n := len(players)
	out := make([]Player, n)
	for i := range players {
		var games []Game
		switch mode {
		case contracts.Mode2v2, contracts.Mode4v4:
			var r, rd2 float64
			k := 0
			for j := range players {
				if j%2 != i%2 {
					r += players[j].R
					rd2 += players[j].RD * players[j].RD
					k++
				}
			}
			opp := Player{R: r / float64(k), RD: math.Sqrt(rd2 / float64(k)), Vol: Default.Vol}
			games = []Game{{Opp: opp, Score: score(places[i], places[(i+1)%n]), Weight: 1}}
		default:
			w := 1 / float64(n-1)
			for j := range players {
				if j != i {
					games = append(games, Game{Opp: players[j], Score: score(places[i], places[j]), Weight: w})
				}
			}
		}
		out[i] = Update(players[i], games)
	}
	return out
}
