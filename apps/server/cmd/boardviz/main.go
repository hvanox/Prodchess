// Command boardviz writes docs/design/board-moves.html: an interactive, self-contained
// page that shows piece moves on the poly board. The page walks the same step/jump
// tables the server builds (internal/rules/poly), so what it shows is what the server does.
//
//	go run ./cmd/boardviz > ../../docs/design/board-moves.html
//	go run ./cmd/boardviz -fixtures ../../packages/contracts/fixtures/board   # poly.n4.json, poly.n8.json
package main

import (
	_ "embed"
	"encoding/json"
	"flag"
	"path/filepath"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/prod-chess/server/internal/rules/poly"
)

//go:embed page.html
var page string

type vizCell struct {
	ID     string       `json:"id"`
	Poly   [][2]float64 `json:"poly"`
	Shade  string       `json:"shade"`
	Sector int          `json:"sector"`
	Row    int          `json:"row"`
	Col    int          `json:"col"`
}

type vizBoard struct {
	N      int          `json:"n"`
	Cells  []vizCell    `json:"cells"`
	Centre [][2]float64 `json:"centre"`
	// Step[cell][dir] = to*16 + nextDir*2 + cross, or -1.
	Step [][8]int `json:"step"`
	// Jumps[cell] = to*2 + cross for each knight target.
	Jumps [][]int `json:"jumps"`
}

func boards() map[int]vizBoard {
	out := map[int]vizBoard{}
	for n := poly.MinN; n <= poly.MaxN; n++ {
		b, _ := poly.New(n)
		g := b.Geometry()
		vb := vizBoard{N: n, Step: make([][8]int, len(b.Cells)), Jumps: make([][]int, len(b.Cells))}
		for i, c := range b.Cells {
			vb.Cells = append(vb.Cells, vizCell{ID: c.ID, Poly: g.Cells[i].Polygon, Shade: g.Cells[i].Shade, Sector: c.Sector, Row: c.Row, Col: c.Col})
			for d := range poly.Dir(8) {
				vb.Step[i][d] = -1
				if to, nd, ok := b.Step(i, d); ok {
					cross := 0
					if b.Crosses(i, d) {
						cross = 1
					}
					vb.Step[i][d] = to*16 + int(nd)*2 + cross
				}
			}
			vb.Jumps[i] = []int{}
			for _, j := range b.KnightJumps(i) {
				v := j.To * 2
				if j.Cross {
					v++
				}
				vb.Jumps[i] = append(vb.Jumps[i], v)
			}
		}
		vb.Centre = g.Cells[len(g.Cells)-1].Polygon
		out[n] = vb
	}
	return out
}

func render(w io.Writer) error {
	data, err := json.Marshal(boards())
	if err != nil {
		return err
	}
	_, err = io.WriteString(w, strings.Replace(page, "/*BOARDS*/", string(data), 1))
	return err
}

// writeFixtures writes the BoardGeometry contract fixtures, indented like the other fixtures.
func writeFixtures(dir string) error {
	for _, n := range []int{4, 8} {
		b, _ := poly.New(n)
		data, err := json.MarshalIndent(b.Geometry(), "", "  ")
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("poly.n%d.json", n)), append(data, '\n'), 0o644); err != nil {
			return err
		}
	}
	return nil
}

func main() {
	fixtures := flag.String("fixtures", "", "write contract fixtures into this directory instead of the page")
	flag.Parse()
	if *fixtures != "" {
		if err := writeFixtures(*fixtures); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if err := render(os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
