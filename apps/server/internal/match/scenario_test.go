package match

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/game"
	"github.com/prod-chess/server/internal/ws"
)

type nopStore struct{}

func (nopStore) CreateGame(context.Context, game.SavedGame) error             { return nil }
func (nopStore) Append(context.Context, string, game.LogRecord) error         { return nil }
func (nopStore) AppendChat(context.Context, string, contracts.ChatLine) error { return nil }
func (nopStore) LoadLive(context.Context) ([]game.SavedGame, error)           { return nil, nil }
func (nopStore) Finish(_ context.Context, _ string, r []contracts.SeatResult, _ time.Time, _ bool) ([]contracts.SeatResult, error) {
	return r, nil
}

type client struct {
	t   *testing.T
	ctx context.Context
	c   *websocket.Conn
}

func (c *client) send(s string) {
	if err := c.c.Write(c.ctx, websocket.MessageText, []byte(s)); err != nil {
		c.t.Fatal(err)
	}
}

// next reads frames until one of type typ arrives.
func (c *client) next(typ string) json.RawMessage {
	for {
		_, b, err := c.c.Read(c.ctx)
		if err != nil {
			c.t.Fatalf("waiting for %s: %v", typ, err)
		}
		var e contracts.Envelope
		_ = json.Unmarshal(b, &e)
		if e.T == "error" {
			c.t.Fatalf("waiting for %s got error %s", typ, e.D)
		}
		if e.T == typ {
			return e.D
		}
	}
}

func scenario(t *testing.T, n int) ([]*client, []contracts.User, *Lobbies) {
	us := users(n)
	games := game.NewManager(nopStore{}, nil)
	rdb := newRedis(t)
	q := &Queues{RDB: rdb, Games: games, Clock: realClock{}}
	l := &Lobbies{RDB: rdb, Games: games}
	hub := ws.NewHub()
	hub.Auth = func(r *http.Request) *contracts.User {
		for i := range us {
			if r.Header.Get("X-User") == us[i].ID {
				return &us[i]
			}
		}
		return nil
	}
	games.Register(hub)
	q.Register(hub)
	l.Register(hub)
	srv := httptest.NewServer(ws.Handler(hub))
	t.Cleanup(srv.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	t.Cleanup(cancel)
	go func() { // the matcher, faster than production for the test
		for ctx.Err() == nil {
			q.Tick(ctx)
			time.Sleep(10 * time.Millisecond)
		}
	}()
	var cs []*client
	for i := range us {
		h := http.Header{}
		h.Set("X-User", us[i].ID)
		c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http"), &websocket.DialOptions{HTTPHeader: h})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { c.CloseNow() })
		cs = append(cs, &client{t: t, ctx: ctx, c: c})
	}
	return cs, us, l
}

type realClock struct{}

func (realClock) Now() time.Time                         { return time.Now() }
func (realClock) After(d time.Duration) <-chan time.Time { return time.After(d) }

// Eight players hit "4v4" quick search and all land, seated once each, in the same game.
func TestScenarioEightClientsQuickSearch4v4(t *testing.T) {
	cs, _, _ := scenario(t, 8)
	for _, c := range cs {
		c.send(`{"t":"queue.join","d":{"mode":"4v4","timeControl":{"initialSec":180,"incrementSec":5}}}`)
	}
	var gameID string
	for i, c := range cs {
		var m contracts.QueueMatched
		_ = json.Unmarshal(c.next("queue.matched"), &m)
		if i > 0 && m.GameID != gameID {
			t.Fatalf("client %d matched into %s, others into %s", i, m.GameID, gameID)
		}
		gameID = m.GameID
	}
	seen := map[int]bool{}
	for _, c := range cs {
		c.send(`{"t":"game.watch","d":{"gameId":"` + gameID + `"}}`)
		var snap contracts.GameSnapshot
		_ = json.Unmarshal(c.next("game.snapshot"), &snap)
		if snap.YourSeat == nil || seen[*snap.YourSeat] || snap.Mode != "4v4" || snap.N != 8 || snap.Seats[*snap.YourSeat].Team == nil {
			t.Fatalf("snapshot %+v", snap)
		}
		seen[*snap.YourSeat] = true
	}
}

// Eight friends gather in a private 4v4 lobby by code; the host starts the game.
func TestScenarioEightClientsLobby(t *testing.T) {
	cs, us, l := scenario(t, 8)
	res, err := l.Create(context.Background(), us[0], contracts.CreateLobbyRequest{Mode: "4v4", TimeControl: contracts.TimeControl{InitialSec: 300}, Rated: false})
	if err != nil {
		t.Fatal(err)
	}
	for i, c := range cs {
		c.send(`{"t":"lobby.join","d":{"code":"` + strings.ToLower(res.Code) + `"}}`)
		c.next("lobby.state")
		if i > 0 {
			c.send(`{"t":"lobby.seat","d":{"seat":` + string(rune('0'+i)) + `}}`)
			var st contracts.LobbyState
			for st.Seats == nil || st.Seats[i].User == nil {
				_ = json.Unmarshal(c.next("lobby.state"), &st)
			}
		}
	}
	cs[0].send(`{"t":"lobby.start","d":{}}`)
	var gameID string
	for i, c := range cs {
		var m contracts.QueueMatched
		_ = json.Unmarshal(c.next("queue.matched"), &m)
		if m.GameID == "" || (i > 0 && m.GameID != gameID) {
			t.Fatalf("client %d: %+v", i, m)
		}
		gameID = m.GameID
	}
	cs[5].send(`{"t":"game.watch","d":{"gameId":"` + gameID + `"}}`)
	var snap contracts.GameSnapshot
	_ = json.Unmarshal(cs[5].next("game.snapshot"), &snap)
	if *snap.YourSeat != 5 || snap.TimeControl.InitialSec != 300 || snap.Seats[5].User.ID != us[5].ID {
		t.Fatalf("snapshot %+v", snap)
	}
}
