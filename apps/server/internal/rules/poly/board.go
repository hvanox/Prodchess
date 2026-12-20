// Package poly models the N-sided PRODchess board (spec §3.1) as a graph of cells.
//
// The playing field is a cylinder: 6 rings (rows; row 1 is the outer edge) of 10·N cells.
// A cell's ring position is k = sector*10 + col-1, increasing clockwise. The centre is a
// portal, not a cell: stepping inward from row 6 continues on the diametrically opposite
// side (k+5N), now moving outward. Neutral cells (cols 1 and 10 in rows 1–2) are walls.
package poly

import (
	"fmt"
	"sync"
)

const (
	Rows   = 6
	Cols   = 10
	MinN   = 3
	MaxN   = 8
	NoCamp = -1
	noCell = -1
)

// Dir is one of the 8 step directions. In/Out are radial (toward / away from the centre),
// CW/CCW move along the ring.
type Dir int

const (
	In Dir = iota
	Out
	CW
	CCW
	InCW
	InCCW
	OutCW
	OutCCW
)

var dirDelta = [8][2]int{{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {1, -1}, {-1, 1}, {-1, -1}}

func dirOf(dr, dk int) Dir {
	for d, v := range dirDelta {
		if v[0] == dr && v[1] == dk {
			return Dir(d)
		}
	}
	panic("poly: bad direction")
}

// Reverse is the opposite direction.
func (d Dir) Reverse() Dir { return dirOf(-dirDelta[d][0], -dirDelta[d][1]) }

// Cell is one playable or wall square.
type Cell struct {
	ID     string
	Sector int
	Row    int // 1..6, 1 = outer edge
	Col    int // 1..10, clockwise
	Wall   bool
	CampOf int // seat whose starting camp this is, or NoCamp
}

type link struct {
	to    int
	dir   Dir
	cross bool
}

// Board is immutable once built; share it freely.
type Board struct {
	N      int
	Cells  []Cell
	index  map[string]int
	step   [][8]link
	knight [][]int
	jumps  [][]Jump
}

// Jump is a knight target; Cross is true when the jump goes through the centre.
type Jump struct {
	To    int
	Cross bool
}

var (
	cacheMu sync.Mutex
	cache   = map[int]*Board{}
)

// New returns the board for n players (3..8). Boards are cached.
func New(n int) (*Board, error) {
	if n < MinN || n > MaxN {
		return nil, fmt.Errorf("poly: n=%d out of range %d..%d", n, MinN, MaxN)
	}
	cacheMu.Lock()
	defer cacheMu.Unlock()
	if b, ok := cache[n]; ok {
		return b, nil
	}
	b := build(n)
	cache[n] = b
	return b, nil
}

// CellIndex returns the index of the cell at sector s, row r, col c (all in range).
func CellIndex(s, r, c int) int { return s*Rows*Cols + (r-1)*Cols + (c - 1) }

func build(n int) *Board {
	b := &Board{N: n, index: map[string]int{}}
	for s := range n {
		for r := 1; r <= Rows; r++ {
			for c := 1; c <= Cols; c++ {
				cell := Cell{ID: fmt.Sprintf("s%dr%dc%d", s, r, c), Sector: s, Row: r, Col: c, CampOf: NoCamp}
				edge := c == 1 || c == Cols
				if r <= 2 && edge {
					cell.Wall = true
				} else if r <= 2 {
					cell.CampOf = s
				}
				b.index[cell.ID] = len(b.Cells)
				b.Cells = append(b.Cells, cell)
			}
		}
	}
	b.step = make([][8]link, len(b.Cells))
	b.knight = make([][]int, len(b.Cells))
	b.jumps = make([][]Jump, len(b.Cells))
	for i := range b.Cells {
		for d := range Dir(8) {
			to, cross := b.offset(i, dirDelta[d][0], dirDelta[d][1])
			nd := d
			if cross {
				nd = dirOf(-dirDelta[d][0], dirDelta[d][1])
			}
			b.step[i][d] = link{to: to, dir: nd, cross: cross}
		}
		for _, o := range [8][2]int{{1, 2}, {1, -2}, {-1, 2}, {-1, -2}, {2, 1}, {2, -1}, {-2, 1}, {-2, -1}} {
			if to, cross := b.offset(i, o[0], o[1]); to != noCell {
				b.knight[i] = append(b.knight[i], to)
				b.jumps[i] = append(b.jumps[i], Jump{To: to, Cross: cross})
			}
		}
	}
	return b
}

// offset moves dr rows inward and dk ring positions clockwise from cell i, passing through
// the centre portal if needed. Returns noCell off the edge or onto a wall.
func (b *Board) offset(i, dr, dk int) (int, bool) {
	c := b.Cells[i]
	if c.Wall {
		return noCell, false
	}
	ring := Cols * b.N
	r := c.Row + dr
	k := c.Sector*Cols + c.Col - 1 + dk
	cross := false
	if r > Rows {
		r = 2*Rows + 1 - r
		k += ring / 2
		cross = true
	}
	if r < 1 {
		return noCell, false
	}
	k = ((k % ring) + ring) % ring
	to := CellIndex(k/Cols, r, k%Cols+1)
	if b.Cells[to].Wall {
		return noCell, false
	}
	return to, cross
}

// Index looks up a cell by id.
func (b *Board) Index(id string) (int, bool) {
	i, ok := b.index[id]
	return i, ok
}

// Step moves one cell from c in direction d. nd is the direction to keep going in
// (it flips from inward to outward after crossing the centre).
func (b *Board) Step(c int, d Dir) (to int, nd Dir, ok bool) {
	l := b.step[c][d]
	return l.to, l.dir, l.to != noCell
}

// Crosses reports whether the step from c in direction d goes through the centre.
func (b *Board) Crosses(c int, d Dir) bool { return b.step[c][d].cross }

// Ray lists the cells a slider from c would pass in direction d on an empty board,
// stopping at the edge, a wall, or before returning to c.
func (b *Board) Ray(c int, d Dir) []int {
	var out []int
	cur := c
	for {
		to, nd, ok := b.Step(cur, d)
		if !ok || to == c {
			return out
		}
		out = append(out, to)
		cur, d = to, nd
	}
}

// Knight lists knight targets from c (walls excluded, centre crossing included).
func (b *Board) Knight(c int) []int { return b.knight[c] }

// KnightJumps is Knight with centre-crossing flags.
func (b *Board) KnightJumps(c int) []Jump { return b.jumps[c] }
