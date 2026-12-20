package contracts

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

const fixturesDir = "../../../../packages/contracts/fixtures"

// Payload type per WS message type, by direction ("game.chat" differs per direction).
var c2s = map[string]func() any{
	"queue.join": func() any { return &QueueJoin{} }, "queue.leave": func() any { return &Empty{} },
	"lobby.join": func() any { return &LobbyJoin{} }, "lobby.seat": func() any { return &LobbySeatReq{} },
	"lobby.start": func() any { return &Empty{} }, "game.watch": func() any { return &GameRef{} },
	"game.unwatch": func() any { return &GameRef{} }, "game.move": func() any { return &GameMove{} },
	"game.resign": func() any { return &GameRef{} }, "game.chat": func() any { return &GameChatSend{} },
	"ping": func() any { return &Empty{} },
}

var s2c = map[string]func() any{
	"queue.matched": func() any { return &QueueMatched{} }, "lobby.state": func() any { return &LobbyState{} },
	"game.snapshot": func() any { return &GameSnapshot{} }, "game.moved": func() any { return &GameMoved{} },
	"game.update": func() any { return &GameUpdate{} },
	"game.over":   func() any { return &GameOver{} }, "game.chat": func() any { return &GameChatRecv{} },
	"error": func() any { return &ErrorMsg{} }, "pong": func() any { return &Empty{} },
}

var rest = map[string]func() any{
	"user.json": func() any { return &User{} }, "register.request.json": func() any { return &RegisterRequest{} },
	"profile.json": func() any { return &Profile{} }, "games.page.json": func() any { return &GamesPage{} },
	"game.record.json": func() any { return &GameRecord{} }, "leaderboard.json": func() any { return &Leaderboard{} },
	"lobby.create.request.json":  func() any { return &CreateLobbyRequest{} },
	"lobby.create.response.json": func() any { return &CreateLobbyResponse{} },
	"lobby.state.json":           func() any { return &LobbyState{} }, "live.json": func() any { return &LiveGames{} },
	"error.username_taken.json": func() any { return &APIError{} },
}

func strictRoundTrip(t *testing.T, raw []byte, v any) {
	t.Helper()
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		t.Fatalf("decode: %v", err)
	}
	out, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	var want, got any
	_ = json.Unmarshal(raw, &want)
	_ = json.Unmarshal(out, &got)
	if !reflect.DeepEqual(want, got) {
		t.Fatalf("round trip mismatch\nwant: %s\n got: %s", raw, out)
	}
}

func jsonFiles(t *testing.T, sub string) []string {
	t.Helper()
	m, err := filepath.Glob(filepath.Join(fixturesDir, sub, "*.json"))
	if err != nil || len(m) == 0 {
		t.Fatalf("no fixtures in %s: %v", sub, err)
	}
	return m
}

func TestRESTFixturesRoundTrip(t *testing.T) {
	for _, f := range jsonFiles(t, "rest") {
		name := filepath.Base(f)
		mk, ok := rest[name]
		if !ok {
			t.Errorf("%s: no Go type registered", name)
			continue
		}
		t.Run(name, func(t *testing.T) {
			raw, _ := os.ReadFile(f)
			strictRoundTrip(t, raw, mk())
		})
	}
}

func TestWSFixturesRoundTrip(t *testing.T) {
	for dir, types := range map[string]map[string]func() any{"ws/c2s": c2s, "ws/s2c": s2c} {
		for _, f := range jsonFiles(t, dir) {
			t.Run(dir+"/"+filepath.Base(f), func(t *testing.T) {
				raw, _ := os.ReadFile(f)
				var env Envelope
				strictRoundTrip(t, raw, &env)
				mk, ok := types[env.T]
				if !ok {
					t.Fatalf("unknown type %q", env.T)
				}
				if !strings.HasPrefix(filepath.Base(f), env.T) {
					t.Fatalf("file name does not start with %q", env.T)
				}
				strictRoundTrip(t, env.D, mk())
			})
		}
	}
}

func TestBoardFixtures(t *testing.T) {
	for _, f := range jsonFiles(t, "board") {
		t.Run(filepath.Base(f), func(t *testing.T) {
			raw, _ := os.ReadFile(f)
			var g BoardGeometry
			strictRoundTrip(t, raw, &g)
		})
	}
}

func TestEventByAccessors(t *testing.T) {
	raw, _ := os.ReadFile(filepath.Join(fixturesDir, "ws/s2c/game.moved.json"))
	var env Envelope
	_ = json.Unmarshal(raw, &env)
	var m GameMoved
	if err := json.Unmarshal(env.D, &m); err != nil {
		t.Fatal(err)
	}
	if by, err := m.Events[0].CheckBy(); err != nil || !slices.Equal(by, []int{0, 6}) {
		t.Fatalf("check by = %v, %v", by, err)
	}
	if by, err := m.Events[3].OutBy(); err != nil || by != nil {
		t.Fatalf("flag out by = %v, %v; want nil", by, err)
	}
}

func TestErrorCodesMatchTS(t *testing.T) {
	src, err := os.ReadFile("../../../../packages/contracts/src/errors.ts")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range ErrorCodes {
		if !bytes.Contains(src, []byte(`"`+string(c)+`"`)) {
			t.Errorf("error code %q missing in errors.ts", c)
		}
	}
	if n := bytes.Count(src, []byte("\n  \"")); n != len(ErrorCodes) {
		t.Errorf("errors.ts has %d codes, Go has %d", n, len(ErrorCodes))
	}
}
