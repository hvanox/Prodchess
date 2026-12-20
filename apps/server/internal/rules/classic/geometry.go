// Package classic holds the 8×8 board (FIDE rules, 1v1).
package classic

import "github.com/prod-chess/server/internal/contracts"

// Geometry returns the 8×8 board: a1 bottom-left, viewBox 0 0 8 8, one unit per square.
func Geometry() contracts.BoardGeometry {
	g := contracts.BoardGeometry{Variant: "classic", N: 2, ViewBox: [4]float64{0, 0, 8, 8}}
	for f := range 8 {
		for r := range 8 {
			x, y := float64(f), float64(7-r)
			shade := "light"
			if (f+r)%2 == 0 {
				shade = "dark"
			}
			g.Cells = append(g.Cells, contracts.Cell{
				ID:      contracts.CellID(string(rune('a'+f)) + string(rune('1'+r))),
				Polygon: [][2]float64{{x, y}, {x + 1, y}, {x + 1, y + 1}, {x, y + 1}},
				Shade:   shade,
			})
		}
	}
	return g
}
