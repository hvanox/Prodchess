package classic

import (
	"errors"
	"sort"

	"github.com/notnil/chess"

	"github.com/prod-chess/server/internal/contracts"
)

const startFEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

// ErrIllegal is returned for any move that is not legal in the current position
// (wrong side, game over, missing or bogus promotion…). Its text is the contract code.
var ErrIllegal = errors.New("illegal_move")

// Outcome is the game state. Winner is the winning seat (0 white, 1 black), nil for a draw.
type Outcome struct {
	Over   bool
	Winner *int
	// Reason: "checkmate", "stalemate", "threefold", "fifty_moves", "insufficient_material", "fivefold", "seventy_five_moves".
	Reason string
}

// Result describes what a move did.
type Result struct {
	Captured *contracts.PieceType
	Check    bool
	Outcome  Outcome
}

// Game is one 1v1 game under FIDE rules; draws by repetition and the 50-move rule are
// applied automatically, as on Lichess. Not safe for concurrent use.
type Game struct{ g *chess.Game }

func NewGame() *Game { return &Game{g: chess.NewGame()} }

// FromFEN starts from a FEN position (tests, analysis).
func FromFEN(fen string) (*Game, error) {
	opt, err := chess.FEN(fen)
	if err != nil {
		return nil, err
	}
	return &Game{g: chess.NewGame(opt)}, nil
}

// Replay rebuilds a game from its recorded moves.
func Replay(moves []contracts.LegalMove) (*Game, error) {
	g := NewGame()
	for _, m := range moves {
		if _, err := g.Move(m); err != nil {
			return nil, err
		}
	}
	return g, nil
}

var pieceType = map[chess.PieceType]contracts.PieceType{
	chess.King: "K", chess.Queen: "Q", chess.Rook: "R", chess.Bishop: "B", chess.Knight: "N", chess.Pawn: "P",
}

func seatOf(c chess.Color) int {
	if c == chess.Black {
		return 1
	}
	return 0
}

// Turn is the seat to move.
func (g *Game) Turn() int { return seatOf(g.g.Position().Turn()) }

func toLegal(m *chess.Move) contracts.LegalMove {
	l := contracts.LegalMove{From: contracts.CellID(m.S1().String()), To: contracts.CellID(m.S2().String())}
	if m.Promo() != chess.NoPieceType {
		p := pieceType[m.Promo()]
		l.Promo = &p
	}
	return l
}

// LegalMoves lists the moves of the side to move; empty once the game is over.
func (g *Game) LegalMoves() []contracts.LegalMove {
	if g.g.Outcome() != chess.NoOutcome {
		return []contracts.LegalMove{}
	}
	ms := g.g.ValidMoves()
	out := make([]contracts.LegalMove, len(ms))
	for i, m := range ms {
		out[i] = toLegal(m)
	}
	return out
}

func (g *Game) find(m contracts.LegalMove) *chess.Move {
	if g.g.Outcome() != chess.NoOutcome {
		return nil
	}
	for _, v := range g.g.ValidMoves() {
		l := toLegal(v)
		if l.From == m.From && l.To == m.To && (l.Promo == nil) == (m.Promo == nil) && (l.Promo == nil || *l.Promo == *m.Promo) {
			return v
		}
	}
	return nil
}

// Move plays m for the side to move.
func (g *Game) Move(m contracts.LegalMove) (Result, error) {
	v := g.find(m)
	if v == nil {
		return Result{}, ErrIllegal
	}
	var r Result
	if p := g.g.Position().Board().Piece(v.S2()); p != chess.NoPiece {
		t := pieceType[p.Type()]
		r.Captured = &t
	} else if v.HasTag(chess.EnPassant) {
		t := contracts.PieceType("P")
		r.Captured = &t
	}
	if err := g.g.Move(v); err != nil {
		return Result{}, ErrIllegal
	}
	r.Check = v.HasTag(chess.Check)
	if g.g.Outcome() == chess.NoOutcome {
		for _, d := range g.g.EligibleDraws() {
			if d == chess.ThreefoldRepetition || d == chess.FiftyMoveRule {
				_ = g.g.Draw(d)
				break
			}
		}
	}
	r.Outcome = g.Outcome()
	return r, nil
}

var reasons = map[chess.Method]string{
	chess.Checkmate: "checkmate", chess.Stalemate: "stalemate", chess.ThreefoldRepetition: "threefold",
	chess.FiftyMoveRule: "fifty_moves", chess.InsufficientMaterial: "insufficient_material",
	chess.FivefoldRepetition: "fivefold", chess.SeventyFiveMoveRule: "seventy_five_moves",
}

// Outcome reports whether and how the game ended (resignation and flags are the game actor's job).
func (g *Game) Outcome() Outcome {
	switch g.g.Outcome() {
	case chess.NoOutcome:
		return Outcome{}
	case chess.WhiteWon:
		w := 0
		return Outcome{Over: true, Winner: &w, Reason: reasons[g.g.Method()]}
	case chess.BlackWon:
		w := 1
		return Outcome{Over: true, Winner: &w, Reason: reasons[g.g.Method()]}
	default:
		return Outcome{Over: true, Reason: reasons[g.g.Method()]}
	}
}

// InCheck reports whether the side to move is in check (from the last move; false for a
// fresh FEN position).
func (g *Game) InCheck() bool {
	ms := g.g.Moves()
	return len(ms) > 0 && ms[len(ms)-1].HasTag(chess.Check)
}

// Pieces lists every piece on the board in contract form, sorted by cell.
func (g *Game) Pieces() []contracts.Piece {
	var out []contracts.Piece
	for sq, p := range g.g.Position().Board().SquareMap() {
		out = append(out, contracts.Piece{Cell: contracts.CellID(sq.String()), Type: pieceType[p.Type()], Seat: seatOf(p.Color())})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Cell < out[j].Cell })
	return out
}

func (g *Game) FEN() string { return g.g.FEN() }
