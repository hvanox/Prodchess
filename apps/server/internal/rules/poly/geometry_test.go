package poly

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"reflect"
	"testing"

	"github.com/prod-chess/server/internal/contracts"
)

func TestGeometryContract(t *testing.T) {
	for n := 3; n <= 8; n++ {
		g := mustBoard(t, n).Geometry()
		raw, err := json.Marshal(g)
		if err != nil {
			t.Fatal(err)
		}
		dec := json.NewDecoder(bytes.NewReader(raw))
		dec.DisallowUnknownFields()
		var back contracts.BoardGeometry
		if err := dec.Decode(&back); err != nil {
			t.Fatal(err)
		}
		if g.Variant != "poly" || g.N != n || len(g.Cells) != 60*n+1 {
			t.Fatalf("n=%d: variant=%s n=%d cells=%d", n, g.Variant, g.N, len(g.Cells))
		}
		shades := map[string]int{}
		for _, c := range g.Cells {
			shades[c.Shade]++
			if c.CampOf != nil && (c.Sector == nil || *c.CampOf != *c.Sector) {
				t.Fatalf("%s: camp outside its sector", c.ID)
			}
		}
		if shades["neutral"] != 4*n || shades["center"] != 1 || shades["light"] != shades["dark"] {
			t.Fatalf("n=%d shades %v", n, shades)
		}
		last := g.Cells[len(g.Cells)-1]
		if last.ID != "z0" || len(last.Polygon) != n || last.Sector != nil {
			t.Fatalf("centre cell %+v", last)
		}
	}
}

func TestPolygonsInsideViewBox(t *testing.T) {
	for n := 3; n <= 8; n++ {
		g := mustBoard(t, n).Geometry()
		for _, c := range g.Cells {
			for _, p := range c.Polygon {
				if math.Abs(p[0]) > 100 || math.Abs(p[1]) > 100 {
					t.Fatalf("n=%d %s point %v outside viewBox", n, c.ID, p)
				}
			}
		}
	}
}

func TestSectorZeroAtBottom(t *testing.T) {
	g := mustBoard(t, 6).Geometry()
	b := mustBoard(t, 6)
	i, _ := b.Index("s0r1c5")
	for _, p := range g.Cells[i].Polygon {
		if p[1] < 50 {
			t.Fatalf("s0r1c5 should be near the bottom edge, got %v", g.Cells[i].Polygon)
		}
	}
	// clockwise on screen (y down): c10 of sector 0 is left of c1
	a, _ := b.Index("s0r1c1")
	z, _ := b.Index("s0r1c10")
	if g.Cells[z].Polygon[0][0] >= g.Cells[a].Polygon[0][0] {
		t.Fatal("columns should run right-to-left along the bottom sector (clockwise)")
	}
}

func shared(a, b [][2]float64) int {
	n := 0
	for _, p := range a {
		for _, q := range b {
			if math.Abs(p[0]-q[0]) < 1e-6 && math.Abs(p[1]-q[1]) < 1e-6 {
				n++
			}
		}
	}
	return n
}

func TestNeighbourPolygonsShareEdge(t *testing.T) {
	for n := 3; n <= 8; n++ {
		b := mustBoard(t, n)
		g := b.Geometry()
		for c := range b.Cells {
			for _, d := range []Dir{In, Out, CW, CCW} {
				to, _, ok := b.Step(c, d)
				if !ok || b.Crosses(c, d) {
					continue
				}
				if s := shared(g.Cells[c].Polygon, g.Cells[to].Polygon); s != 2 {
					t.Fatalf("n=%d %s/%s share %d vertices", n, b.Cells[c].ID, b.Cells[to].ID, s)
				}
			}
		}
	}
}

// The contract fixtures are generated from this package (go run ./cmd/boardviz -fixtures ...).
func TestFixturesMatchGenerator(t *testing.T) {
	for _, n := range []int{4, 8} {
		raw, err := os.ReadFile(fmt.Sprintf("../../../../../packages/contracts/fixtures/board/poly.n%d.json", n))
		if err != nil {
			t.Fatal(err)
		}
		want, _ := json.Marshal(mustBoard(t, n).Geometry())
		var a, b any
		_ = json.Unmarshal(raw, &a)
		_ = json.Unmarshal(want, &b)
		if !reflect.DeepEqual(a, b) {
			t.Fatalf("poly.n%d.json is stale: run `go run ./cmd/boardviz -fixtures ../../packages/contracts/fixtures/board`", n)
		}
	}
}
