package poly

import (
	"slices"
	"testing"
)

func mustBoard(t *testing.T, n int) *Board {
	t.Helper()
	b, err := New(n)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func idx(t *testing.T, b *Board, id string) int {
	t.Helper()
	i, ok := b.Index(id)
	if !ok {
		t.Fatalf("no cell %s", id)
	}
	return i
}

func TestNewRejectsBadN(t *testing.T) {
	for _, n := range []int{-1, 0, 2, 9} {
		if _, err := New(n); err == nil {
			t.Errorf("New(%d): want error", n)
		}
	}
}

func TestCellCount(t *testing.T) {
	for n := 3; n <= 8; n++ {
		b := mustBoard(t, n)
		if len(b.Cells) != 60*n {
			t.Fatalf("n=%d: %d cells", n, len(b.Cells))
		}
		walls, camp := 0, 0
		for _, c := range b.Cells {
			if c.Wall {
				walls++
			}
			if c.CampOf == 0 {
				camp++
			}
		}
		if walls != 4*n || camp != 16 {
			t.Fatalf("n=%d: walls=%d camp0=%d", n, walls, camp)
		}
	}
}

func TestRingWrapsAcrossSectors(t *testing.T) {
	b := mustBoard(t, 5)
	to, d, ok := b.Step(idx(t, b, "s0r3c10"), CW)
	if !ok || b.Cells[to].ID != "s1r3c1" || d != CW {
		t.Fatalf("got %v %v %v", b.Cells[to].ID, d, ok)
	}
	to, _, ok = b.Step(idx(t, b, "s0r3c1"), CCW)
	if !ok || b.Cells[to].ID != "s4r3c10" {
		t.Fatalf("got %v %v", b.Cells[to].ID, ok)
	}
}

func TestStepOffEdgeAndIntoWall(t *testing.T) {
	b := mustBoard(t, 4)
	if _, _, ok := b.Step(idx(t, b, "s0r1c5"), Out); ok {
		t.Fatal("stepped off the outer edge")
	}
	if _, _, ok := b.Step(idx(t, b, "s0r1c2"), CCW); ok {
		t.Fatal("stepped into a wall")
	}
}

func TestCentrePortal(t *testing.T) {
	b := mustBoard(t, 4)
	from := idx(t, b, "s0r6c3")
	to, d, ok := b.Step(from, In)
	if !ok || b.Cells[to].ID != "s2r6c3" || d != Out || !b.Crosses(from, In) {
		t.Fatalf("n=4 got %s %v %v", b.Cells[to].ID, d, ok)
	}
	b3 := mustBoard(t, 3)
	to, _, _ = b3.Step(idx(t, b3, "s0r6c1"), In)
	if b3.Cells[to].ID != "s1r6c6" {
		t.Fatalf("n=3 got %s", b3.Cells[to].ID)
	}
	// diagonal through the centre keeps its lateral drift
	to, d, _ = b.Step(from, InCW)
	if b.Cells[to].ID != "s2r6c4" || d != OutCW {
		t.Fatalf("diag got %s %v", b.Cells[to].ID, d)
	}
}

func TestRookRingStopsBeforeOrigin(t *testing.T) {
	b := mustBoard(t, 4)
	ray := b.Ray(idx(t, b, "s0r4c1"), CW)
	if len(ray) != 39 {
		t.Fatalf("ray len %d, want 39", len(ray))
	}
}

func TestRayThroughCentreReachesFarEdge(t *testing.T) {
	b := mustBoard(t, 8)
	ray := b.Ray(idx(t, b, "s0r3c5"), In)
	var ids []string
	for _, c := range ray {
		ids = append(ids, b.Cells[c].ID)
	}
	want := []string{"s0r4c5", "s0r5c5", "s0r6c5", "s4r6c5", "s4r5c5", "s4r4c5", "s4r3c5", "s4r2c5", "s4r1c5"}
	if !slices.Equal(ids, want) {
		t.Fatalf("got %v", ids)
	}
}

func TestRaysAreSymmetric(t *testing.T) {
	for n := 3; n <= 8; n++ {
		b := mustBoard(t, n)
		for c := range b.Cells {
			if b.Cells[c].Wall {
				continue
			}
			for d := Dir(0); d < 8; d++ {
				to, nd, ok := b.Step(c, d)
				if !ok {
					continue
				}
				back, _, ok := b.Step(to, nd.Reverse())
				if !ok || back != c {
					t.Fatalf("n=%d %s dir %d -> %s, back -> %v", n, b.Cells[c].ID, d, b.Cells[to].ID, back)
				}
			}
			for _, k := range b.Knight(c) {
				if !slices.Contains(b.Knight(k), c) {
					t.Fatalf("n=%d knight %s->%s not symmetric", n, b.Cells[c].ID, b.Cells[k].ID)
				}
			}
		}
	}
}

func TestWallsUnreachable(t *testing.T) {
	for n := 3; n <= 8; n++ {
		b := mustBoard(t, n)
		for c := range b.Cells {
			for d := Dir(0); d < 8; d++ {
				if to, _, ok := b.Step(c, d); ok && b.Cells[to].Wall {
					t.Fatalf("step into wall %s", b.Cells[to].ID)
				}
			}
			for _, k := range b.Knight(c) {
				if b.Cells[k].Wall {
					t.Fatalf("knight into wall %s", b.Cells[k].ID)
				}
			}
		}
	}
}

func TestKnightAcrossCentre(t *testing.T) {
	b := mustBoard(t, 4)
	var ids []string
	for _, k := range b.Knight(idx(t, b, "s0r6c5")) {
		ids = append(ids, b.Cells[k].ID)
	}
	for _, w := range []string{"s2r6c7", "s2r6c3", "s2r5c6", "s2r5c4", "s0r4c4", "s0r5c7"} {
		if !slices.Contains(ids, w) {
			t.Errorf("missing %s in %v", w, ids)
		}
	}
	if len(ids) != 8 {
		t.Errorf("want 8 knight moves, got %v", ids)
	}
}

func TestKnightJumpsMarkCentreCrossing(t *testing.T) {
	b := mustBoard(t, 4)
	cross := map[string]bool{}
	for _, j := range b.KnightJumps(idx(t, b, "s0r6c5")) {
		cross[b.Cells[j.To].ID] = j.Cross
	}
	if !cross["s2r6c7"] || !cross["s2r5c4"] || cross["s0r4c4"] || len(cross) != 8 {
		t.Fatalf("got %v", cross)
	}
}
