package main

import (
	"bytes"
	"encoding/json"
	"regexp"
	"strings"
	"testing"
)

func TestRenderEmbedsAllBoards(t *testing.T) {
	var buf bytes.Buffer
	if err := render(&buf); err != nil {
		t.Fatal(err)
	}
	html := buf.String()
	if !strings.HasPrefix(html, "<!DOCTYPE html>") {
		t.Fatal("not an html document")
	}
	m := regexp.MustCompile(`(?s)<script id="boards" type="application/json">(.*?)</script>`).FindStringSubmatch(html)
	if m == nil {
		t.Fatal("no boards data")
	}
	var boards map[string]struct {
		Cells []struct{ ID string }
		Step  [][8]int
		Jumps [][]int
	}
	if err := json.Unmarshal([]byte(m[1]), &boards); err != nil {
		t.Fatal(err)
	}
	for n := 3; n <= 8; n++ {
		b, ok := boards[string(rune('0'+n))]
		if !ok || len(b.Cells) != 60*n || len(b.Step) != 60*n || len(b.Jumps) != 60*n {
			t.Fatalf("n=%d missing or wrong size", n)
		}
	}
}
