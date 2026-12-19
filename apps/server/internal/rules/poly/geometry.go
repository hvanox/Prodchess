package poly

import (
	"math"

	"github.com/prod-chess/server/internal/contracts"
)

// Radius of the outer polygon; the viewBox is [-Radius, -Radius, 2R, 2R].
const Radius = 100

// rowScale is the ratio between consecutive row lines. Cells stay close to square:
// a row is as deep as its cells are wide (1 - 2·tan(π/N)/10), but the centre never
// shrinks below 18% of the board (only N=3 hits that floor).
func rowScale(n int) float64 {
	f := 1 - 2*math.Tan(math.Pi/float64(n))/Cols
	return math.Max(f, math.Pow(0.18, 1.0/Rows))
}

func round3(v float64) float64 { return math.Round(v*1000)/1000 + 0 } // +0 turns -0 into 0

// Geometry returns the board polygons for the REST contract. Sector 0 is at the bottom,
// sectors and columns run clockwise on screen (SVG, y down). The centre z0 is drawn but
// is not a square: nothing can stand on it.
func (b *Board) Geometry() contracts.BoardGeometry {
	n := b.N
	vert := make([][2]float64, n+1) // outer vertices; vertex s starts sector s
	for i := range vert {
		a := math.Pi/2 + (float64(i)-0.5)*2*math.Pi/float64(n)
		vert[i] = [2]float64{Radius * math.Cos(a), Radius * math.Sin(a)}
	}
	f := rowScale(n)
	point := func(s int, line int, u float64) [2]float64 {
		sc := math.Pow(f, float64(line))
		a, c := vert[s], vert[s+1]
		return [2]float64{round3(sc * (a[0]*(1-u) + c[0]*u)), round3(sc * (a[1]*(1-u) + c[1]*u))}
	}
	g := contracts.BoardGeometry{Variant: "poly", N: n, ViewBox: [4]float64{-Radius, -Radius, 2 * Radius, 2 * Radius}}
	for _, c := range b.Cells {
		u0, u1 := float64(c.Col-1)/Cols, float64(c.Col)/Cols
		cell := contracts.Cell{
			ID: contracts.CellID(c.ID),
			Polygon: [][2]float64{
				point(c.Sector, c.Row-1, u0), point(c.Sector, c.Row-1, u1),
				point(c.Sector, c.Row, u1), point(c.Sector, c.Row, u0),
			},
			Sector: ptr(c.Sector),
		}
		switch {
		case c.Wall:
			cell.Shade = "neutral"
		case (c.Row+c.Col)%2 == 0:
			cell.Shade = "dark"
		default:
			cell.Shade = "light"
		}
		if c.CampOf != NoCamp {
			cell.CampOf = ptr(c.CampOf)
		}
		g.Cells = append(g.Cells, cell)
	}
	centre := contracts.Cell{ID: "z0", Shade: "center"}
	for s := range n {
		centre.Polygon = append(centre.Polygon, point(s, Rows, 0))
	}
	g.Cells = append(g.Cells, centre)
	return g
}

func ptr(v int) *int { return &v }
