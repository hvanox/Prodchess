package match

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/ws"
)

type lenv struct {
	l     *Lobbies
	games *fakeGames
	users []contracts.User
	sinks []*sink
	code  string
}

func newLobby(t *testing.T, n int, req contracts.CreateLobbyRequest) *lenv {
	t.Helper()
	e := &lenv{games: &fakeGames{}, users: users(n)}
	e.l = &Lobbies{RDB: newRedis(t), Games: e.games}
	for range n {
		e.sinks = append(e.sinks, newSink())
	}
	res, err := e.l.Create(context.Background(), e.users[0], req)
	if err != nil {
		t.Fatal(err)
	}
	e.code = res.Code
	return e
}

func (e *lenv) join(t *testing.T, i int) {
	t.Helper()
	if err := e.l.Join(e.sinks[i], &e.users[i], e.code); err != nil {
		t.Fatalf("join %d: %v", i, err)
	}
}

func (e *lenv) seat(i, seat int) error {
	return e.l.Seat(e.sinks[i], &e.users[i], contracts.LobbySeatReq{Seat: seat})
}

var lobby4v4 = contracts.CreateLobbyRequest{Mode: "4v4", TimeControl: blitz, Rated: false}

func TestLobbyFlow4v4(t *testing.T) {
	e := newLobby(t, 8, lobby4v4)
	st, err := e.l.Get(context.Background(), e.code)
	if err != nil || st.N != 8 || st.HostID != "u0" || st.Seats[0].User == nil || *st.Seats[0].Team != 0 || st.Seats[1].User != nil {
		t.Fatalf("fresh lobby %+v %v", st, err)
	}
	for i := range 8 {
		e.join(t, i)
	}
	for i := 1; i < 8; i++ {
		if err := e.seat(i, i); err != nil {
			t.Fatalf("seat %d: %v", i, err)
		}
	}
	got := lastFrame[contracts.LobbyState](t, e.sinks[3], "lobby.state")
	if got.Seats[7].User == nil || got.Seats[7].User.ID != "u7" || *got.Seats[7].Team != 1 {
		t.Fatalf("state %+v", got.Seats[7])
	}
	if err := e.l.Start(e.sinks[0], &e.users[0]); err != nil {
		t.Fatal(err)
	}
	spec := e.games.specs[0]
	if spec.Mode != "4v4" || spec.N != 8 || spec.Rated || spec.Players[5].ID != "u5" {
		t.Fatalf("spec %+v", spec)
	}
	for i := range 8 {
		if e.sinks[i].matched() != "g_1" {
			t.Fatalf("client %d not sent to the game", i)
		}
	}
	if _, err := e.l.Get(context.Background(), e.code); !errors.Is(err, ws.CodeError("lobby_not_found")) {
		t.Fatalf("started lobby still listed: %v", err)
	}
}

func TestLobbySeatTaken(t *testing.T) {
	e := newLobby(t, 3, contracts.CreateLobbyRequest{Mode: "ffa", N: ptr(3), TimeControl: blitz})
	e.join(t, 1)
	e.join(t, 2)
	if err := e.seat(1, 2); err != nil {
		t.Fatal(err)
	}
	if err := e.seat(2, 2); !errors.Is(err, ws.CodeError("lobby_full")) {
		t.Fatalf("taken seat: %v", err)
	}
	if err := e.seat(2, 0); !errors.Is(err, ws.CodeError("lobby_full")) {
		t.Fatalf("host seat: %v", err)
	}
	if err := e.seat(1, 1); err != nil { // moving frees the old seat
		t.Fatal(err)
	}
	if err := e.seat(2, 2); err != nil {
		t.Fatalf("freed seat: %v", err)
	}
	if err := e.seat(2, 3); !errors.Is(err, ws.CodeError("bad_message")) {
		t.Fatalf("seat out of range: %v", err)
	}
}

func TestLobbyTeamMustMatchSeat(t *testing.T) {
	e := newLobby(t, 2, contracts.CreateLobbyRequest{Mode: "2v2", TimeControl: blitz})
	e.join(t, 1)
	if err := e.l.Seat(e.sinks[1], &e.users[1], contracts.LobbySeatReq{Seat: 3, Team: ptr(0)}); !errors.Is(err, ws.CodeError("bad_message")) {
		t.Fatalf("seat 3 is team 1: %v", err)
	}
	if err := e.l.Seat(e.sinks[1], &e.users[1], contracts.LobbySeatReq{Seat: 2, Team: ptr(0)}); err != nil {
		t.Fatal(err)
	}
}

func TestLobbyStartRules(t *testing.T) {
	e := newLobby(t, 2, contracts.CreateLobbyRequest{Mode: "1v1", TimeControl: blitz, Rated: true})
	e.join(t, 0)
	e.join(t, 1)
	if err := e.l.Start(e.sinks[0], &e.users[0]); !errors.Is(err, ws.CodeError("bad_message")) {
		t.Fatalf("start with empty seat: %v", err)
	}
	_ = e.seat(1, 1)
	if err := e.l.Start(e.sinks[1], &e.users[1]); !errors.Is(err, ws.CodeError("bad_message")) {
		t.Fatalf("non-host start: %v", err)
	}
	if err := e.l.Start(e.sinks[0], &e.users[0]); err != nil || !e.games.specs[0].Rated {
		t.Fatalf("start: %v", err)
	}
}

func TestLobbyHostLeaves(t *testing.T) {
	e := newLobby(t, 3, contracts.CreateLobbyRequest{Mode: "ffa", N: ptr(3), TimeControl: blitz})
	for i := range 3 {
		e.join(t, i)
	}
	_ = e.seat(1, 2)
	_ = e.seat(2, 1)
	e.sinks[0].cancel()
	waitFor(t, func() bool {
		st, err := e.l.Get(context.Background(), e.code)
		return err == nil && st.HostID == "u2"
	})
	st, _ := e.l.Get(context.Background(), e.code)
	if st.Seats[0].User != nil {
		t.Fatal("host's seat not freed")
	}
	e.sinks[1].cancel()
	e.sinks[2].cancel()
	waitFor(t, func() bool {
		_, err := e.l.Get(context.Background(), e.code)
		return errors.Is(err, ws.CodeError("lobby_not_found"))
	})
}

func TestLobbyCreateValidation(t *testing.T) {
	l := &Lobbies{RDB: newRedis(t), Games: &fakeGames{}}
	u := users(1)[0]
	for _, req := range []contracts.CreateLobbyRequest{
		{Mode: "ffa", TimeControl: blitz},
		{Mode: "ffa", N: ptr(9), TimeControl: blitz},
		{Mode: "1v1", N: ptr(4), TimeControl: blitz},
		{Mode: "2v2", TimeControl: contracts.TimeControl{}},
		{Mode: "x", TimeControl: blitz},
	} {
		if _, err := l.Create(context.Background(), u, req); !errors.Is(err, ws.CodeError("bad_message")) {
			t.Errorf("%+v: %v", req, err)
		}
	}
}

func TestLobbyCodeLookup(t *testing.T) {
	e := newLobby(t, 2, lobby4v4)
	if !lobbyCode.MatchString(e.code) {
		t.Fatalf("code %q", e.code)
	}
	if err := e.l.Join(e.sinks[1], &e.users[1], toLower(e.code)); err != nil {
		t.Fatalf("lower-case code: %v", err)
	}
	if err := e.l.Join(e.sinks[1], &e.users[1], "ZZZZZZ"); !errors.Is(err, ws.CodeError("lobby_not_found")) {
		t.Fatalf("unknown code: %v", err)
	}
	if err := e.l.Join(e.sinks[1], nil, e.code); !errors.Is(err, ws.CodeError("unauthorized")) {
		t.Fatalf("anonymous: %v", err)
	}
	if st := lastFrame[contracts.LobbyState](t, e.sinks[1], "lobby.state"); st.Code != e.code {
		t.Fatalf("join did not send state: %+v", st)
	}
}

func ptr[T any](v T) *T { return &v }

func TestLobbySurvivesReload(t *testing.T) {
	e := newLobby(t, 2, contracts.CreateLobbyRequest{Mode: "1v1", TimeControl: blitz})
	e.l.Grace = 60 * time.Millisecond
	e.join(t, 0)
	e.sinks[0].cancel() // the host reloads the page…
	waitFor(t, func() bool { e.l.mu.Lock(); defer e.l.mu.Unlock(); return len(e.l.ofSink) == 0 })
	e.sinks[0] = newSink()
	e.join(t, 0) // …and is back within the grace period
	time.Sleep(120 * time.Millisecond)
	st, err := e.l.Get(context.Background(), e.code)
	if err != nil || st.HostID != "u0" || st.Seats[0].User == nil {
		t.Fatalf("host lost the lobby: %+v %v", st, err)
	}
	e.sinks[0].cancel() // gone for good
	waitFor(t, func() bool {
		_, err := e.l.Get(context.Background(), e.code)
		return errors.Is(err, ws.CodeError("lobby_not_found"))
	})
}

func TestLobbyDoesNotStartWithoutAPlayer(t *testing.T) {
	e := newLobby(t, 2, contracts.CreateLobbyRequest{Mode: "1v1", TimeControl: blitz})
	e.l.Grace = time.Minute
	e.join(t, 0)
	e.join(t, 1)
	_ = e.seat(1, 1)
	e.sinks[1].cancel()
	waitFor(t, func() bool { e.l.mu.Lock(); defer e.l.mu.Unlock(); return len(e.l.ofSink) == 1 })
	if err := e.l.Start(e.sinks[0], &e.users[0]); !errors.Is(err, ws.CodeError("player_offline")) {
		t.Fatalf("start: %v", err)
	}
	e.sinks[1] = newSink()
	e.join(t, 1)
	if err := e.l.Start(e.sinks[0], &e.users[0]); err != nil {
		t.Fatalf("start once back: %v", err)
	}
}

func TestLobbyForgottenWhenNobodyCame(t *testing.T) {
	e := newLobby(t, 1, lobby4v4)
	e.l.byCode[e.code].used = time.Now().Add(-lobbyTTL - time.Minute)
	if _, err := e.l.Create(context.Background(), e.users[0], lobby4v4); err != nil {
		t.Fatal(err)
	}
	if _, kept := e.l.byCode[e.code]; kept {
		t.Fatal("abandoned lobby still in memory")
	}
}

// Each absence gets a full grace period: the timer of an earlier one must not end a later one.
func TestLobbyGraceStartsAnew(t *testing.T) {
	e := newLobby(t, 1, lobby4v4)
	e.l.Grace = 300 * time.Millisecond
	drop := func() {
		e.sinks[0].cancel()
		waitFor(t, func() bool { e.l.mu.Lock(); defer e.l.mu.Unlock(); return len(e.l.ofSink) == 0 })
		e.sinks[0] = newSink()
	}
	e.join(t, 0)
	drop()
	time.Sleep(50 * time.Millisecond)
	e.join(t, 0)
	time.Sleep(150 * time.Millisecond)
	drop()
	time.Sleep(200 * time.Millisecond) // 400 ms after the first drop, 200 ms after the second
	if _, err := e.l.Get(context.Background(), e.code); err != nil {
		t.Fatalf("lobby closed by the first absence: %v", err)
	}
}

func TestLobbyAfterRestartFreesSeatsOfThoseWhoDoNotReturn(t *testing.T) {
	e := newLobby(t, 2, contracts.CreateLobbyRequest{Mode: "1v1", TimeControl: blitz})
	e.join(t, 0)
	e.join(t, 1)
	_ = e.seat(1, 1)
	e.l = &Lobbies{RDB: e.l.RDB, Games: e.games, Grace: 50 * time.Millisecond}
	e.sinks[0] = newSink()
	e.join(t, 0) // only the host is back
	waitFor(t, func() bool {
		st, err := e.l.Get(context.Background(), e.code)
		return err == nil && st.Seats[1].User == nil && st.Seats[0].User != nil && st.HostID == "u0"
	})
}
