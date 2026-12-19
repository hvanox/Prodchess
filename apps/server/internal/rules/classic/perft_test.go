package classic

import (
	"testing"

	"github.com/notnil/chess"
)

func perft(p *chess.Position, depth int) int {
	if depth == 0 {
		return 1
	}
	moves := p.ValidMoves()
	if depth == 1 {
		return len(moves)
	}
	n := 0
	for _, m := range moves {
		n += perft(p.Update(m), depth-1)
	}
	return n
}

// Reference counts: https://www.chessprogramming.org/Perft_Results
func TestPerft(t *testing.T) {
	cases := []struct {
		name, fen    string
		depth, nodes int
	}{
		{"start d1", startFEN, 1, 20},
		{"start d2", startFEN, 2, 400},
		{"start d3", startFEN, 3, 8902},
		{"start d4", startFEN, 4, 197281},
		{"kiwipete d3", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 3, 97862},
		{"pos3 d4", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4, 43238},
		{"pos4 d3", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 3, 9467},
		{"pos5 d3", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62379},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if testing.Short() && c.nodes > 100000 {
				t.Skip("slow")
			}
			opt, err := chess.FEN(c.fen)
			if err != nil {
				t.Fatal(err)
			}
			if got := perft(chess.NewGame(opt).Position(), c.depth); got != c.nodes {
				t.Fatalf("perft = %d, want %d", got, c.nodes)
			}
		})
	}
}
