package match

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/game"
	"github.com/prod-chess/server/internal/ws"
)

var (
	errLobbyNotFound = ws.CodeError("lobby_not_found")
	errLobbyFull     = ws.CodeError("lobby_full")
	errPlayerOffline = ws.CodeError("player_offline")
	lobbyCode        = regexp.MustCompile(`^[A-Z0-9]{6}$`)
)

const (
	codeAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	lobbyTTL     = 2 * time.Hour
	keyLobby     = "lobby:" // + code: LobbyState JSON
)

type lobby struct {
	state contracts.LobbyState
	subs  map[game.Sink]string   // socket → user id
	used  time.Time              // last join or change, for sweep
	away  map[string]*time.Timer // user id → when their grace runs out
}

func newLobbyOf(st contracts.LobbyState) *lobby {
	return &lobby{state: st, subs: map[game.Sink]string{}, away: map[string]*time.Timer{}, used: time.Now()}
}

// present reports whether the user has an open socket in the lobby.
func (lb *lobby) present(userID string) bool {
	for _, id := range lb.subs {
		if id == userID {
			return true
		}
	}
	return false
}

// Lobbies are private games joined by link or 6-character code. State lives in memory
// (one process) with a JSON copy in Redis, so a link still resolves after a restart.
type Lobbies struct {
	RDB   *redis.Client
	Games Creator
	// Grace keeps the seat (and the lobby) of a player whose last socket closed, so a page
	// reload or a network blip does not throw them out. Zero frees the seat at once.
	Grace time.Duration

	mu     sync.Mutex
	byCode map[string]*lobby
	ofSink map[game.Sink]string // socket → lobby code
}

func validTC(tc contracts.TimeControl) bool {
	return tc.InitialSec > 0 && tc.InitialSec <= maxInitial && tc.IncrementSec >= 0 && tc.IncrementSec <= maxIncrease
}

func teamMode(m contracts.Mode) bool { return m == contracts.Mode2v2 || m == contracts.Mode4v4 }

func randomCode() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = codeAlphabet[int(b[i])%len(codeAlphabet)]
	}
	return string(b)
}

// Create opens a lobby with the host on seat 0.
func (l *Lobbies) Create(ctx context.Context, host contracts.User, req contracts.CreateLobbyRequest) (contracts.CreateLobbyResponse, error) {
	if !validTC(req.TimeControl) || (req.Mode == contracts.ModeFFA) != (req.N != nil) {
		return contracts.CreateLobbyResponse{}, errBadMessage
	}
	n := 0
	if req.N != nil {
		n = *req.N
	}
	seats, err := game.Seats(req.Mode, n)
	if err != nil {
		return contracts.CreateLobbyResponse{}, errBadMessage
	}
	st := contracts.LobbyState{Mode: req.Mode, N: seats, TimeControl: req.TimeControl, Rated: req.Rated, HostID: host.ID}
	for i := range seats {
		st.Seats = append(st.Seats, contracts.LobbySeat{Seat: i})
	}
	l.place(&st, host, 0)
	l.mu.Lock()
	defer l.mu.Unlock()
	l.init()
	l.sweep()
	for {
		st.Code = randomCode()
		if _, taken := l.byCode[st.Code]; taken {
			continue
		}
		ok, err := l.RDB.SetNX(ctx, keyLobby+st.Code, "{}", lobbyTTL).Result()
		if err != nil {
			return contracts.CreateLobbyResponse{}, err
		}
		if ok {
			break
		}
	}
	st.ID = "l_" + strings.ToLower(st.Code) + strings.ToLower(randomCode())
	lb := newLobbyOf(st)
	l.byCode[st.Code] = lb
	l.persist(ctx, lb)
	return contracts.CreateLobbyResponse{ID: st.ID, Code: st.Code}, nil
}

func (l *Lobbies) init() {
	if l.byCode == nil {
		l.byCode, l.ofSink = map[string]*lobby{}, map[game.Sink]string{}
	}
}

// sweep forgets lobbies nobody has been in for lobbyTTL; their Redis copy has expired by then.
func (l *Lobbies) sweep() {
	for code, lb := range l.byCode {
		if len(lb.subs) == 0 && time.Since(lb.used) > lobbyTTL {
			delete(l.byCode, code)
		}
	}
}

func (l *Lobbies) place(st *contracts.LobbyState, u contracts.User, seat int) {
	st.Seats[seat].User = &u
	if teamMode(st.Mode) {
		st.Seats[seat].Team = ptrInt(seat % 2)
	}
}

func ptrInt(v int) *int { return &v }

// find returns the lobby for a code (any case), reloading it from Redis after a restart.
// Caller holds l.mu.
func (l *Lobbies) find(ctx context.Context, code string) (*lobby, error) {
	l.init()
	code = strings.ToUpper(strings.TrimSpace(code))
	if !lobbyCode.MatchString(code) {
		return nil, errLobbyNotFound
	}
	if lb, ok := l.byCode[code]; ok {
		return lb, nil
	}
	raw, err := l.RDB.Get(ctx, keyLobby+code).Bytes()
	if err != nil {
		return nil, errLobbyNotFound
	}
	var st contracts.LobbyState
	if json.Unmarshal(raw, &st) != nil || st.Code != code {
		return nil, errLobbyNotFound
	}
	lb := newLobbyOf(st)
	l.byCode[code] = lb
	// the server restarted: whoever does not come back must not hold a seat for ever
	if l.Grace > 0 {
		l.expire(lb, st.HostID, l.Grace)
		for _, seat := range st.Seats {
			if seat.User != nil {
				l.expire(lb, seat.User.ID, l.Grace)
			}
		}
	}
	return lb, nil
}

func (l *Lobbies) persist(ctx context.Context, lb *lobby) {
	lb.used = time.Now()
	b, _ := json.Marshal(lb.state)
	if err := l.RDB.Set(ctx, keyLobby+lb.state.Code, b, lobbyTTL).Err(); err != nil {
		slog.Error("lobby: persist", "code", lb.state.Code, "err", err)
	}
}

func (l *Lobbies) broadcast(lb *lobby) {
	for s := range lb.subs {
		_ = s.Send("lobby.state", lb.state)
	}
}

func (l *Lobbies) drop(ctx context.Context, lb *lobby) {
	delete(l.byCode, lb.state.Code)
	for s := range lb.subs {
		delete(l.ofSink, s)
	}
	l.RDB.Del(ctx, keyLobby+lb.state.Code)
}

// Get is GET /lobbies/{code}.
func (l *Lobbies) Get(ctx context.Context, code string) (contracts.LobbyState, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	lb, err := l.find(ctx, code)
	if err != nil {
		return contracts.LobbyState{}, err
	}
	st := lb.state
	st.Seats = slices.Clone(st.Seats) // the caller reads it after the lock is gone
	return st, nil
}

// Join subscribes a socket to the lobby and sends it the state. Joining does not take a seat.
func (l *Lobbies) Join(s game.Sink, u *contracts.User, code string) error {
	if u == nil {
		return errUnauthorized
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	lb, err := l.find(s.Context(), code)
	if err != nil {
		return err
	}
	if old, ok := l.ofSink[s]; ok && old != lb.state.Code {
		if prev := l.byCode[old]; prev != nil {
			l.unsubscribe(prev, s, 0)
		}
	}
	if _, ok := lb.subs[s]; !ok {
		lb.subs[s] = u.ID
		if t := lb.away[u.ID]; t != nil { // back in time
			t.Stop()
			delete(lb.away, u.ID)
		}
		lb.used = time.Now()
		l.ofSink[s] = lb.state.Code
		go func() {
			<-s.Context().Done()
			l.leave(s)
		}()
	}
	return s.Send("lobby.state", lb.state)
}

// Seat moves the socket's user to a free seat. In team modes the team is seat%2.
func (l *Lobbies) Seat(s game.Sink, u *contracts.User, req contracts.LobbySeatReq) error {
	if u == nil {
		return errUnauthorized
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	lb, ok := l.byCode[l.ofSink[s]]
	if !ok {
		return errLobbyNotFound
	}
	st := &lb.state
	if req.Seat < 0 || req.Seat >= len(st.Seats) || (teamMode(st.Mode) && req.Team != nil && *req.Team != req.Seat%2) {
		return errBadMessage
	}
	if cur := st.Seats[req.Seat].User; cur != nil {
		if cur.ID == u.ID {
			return nil
		}
		return errLobbyFull
	}
	for i := range st.Seats {
		if st.Seats[i].User != nil && st.Seats[i].User.ID == u.ID {
			st.Seats[i].User, st.Seats[i].Team = nil, nil
		}
	}
	l.place(st, *u, req.Seat)
	l.persist(context.Background(), lb) // the change stands even if this socket is closing
	l.broadcast(lb)
	return nil
}

// Start (host only, every seat taken by a player who is here) creates the game and sends everyone queue.matched.
func (l *Lobbies) Start(s game.Sink, u *contracts.User) error {
	if u == nil {
		return errUnauthorized
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	lb, ok := l.byCode[l.ofSink[s]]
	if !ok {
		return errLobbyNotFound
	}
	st := lb.state
	if st.HostID != u.ID {
		return errBadMessage
	}
	players := make([]contracts.User, len(st.Seats))
	for i, seat := range st.Seats {
		if seat.User == nil {
			return errBadMessage
		}
		if !lb.present(seat.User.ID) {
			return errPlayerOffline
		}
		players[i] = *seat.User
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	id, err := l.Games.Create(ctx, game.Spec{Mode: st.Mode, N: st.N, TimeControl: st.TimeControl, Rated: st.Rated, Players: players})
	if err != nil {
		return err
	}
	for sub := range lb.subs {
		_ = sub.Send("queue.matched", contracts.QueueMatched{GameID: id})
	}
	l.drop(ctx, lb)
	return nil
}

func (l *Lobbies) leave(s game.Sink) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if lb, ok := l.byCode[l.ofSink[s]]; ok {
		l.unsubscribe(lb, s, l.Grace)
	}
}

// unsubscribe removes s from the lobby. A user with no socket left there is removed too,
// after grace unless they come back first. Caller holds l.mu.
func (l *Lobbies) unsubscribe(lb *lobby, s game.Sink, grace time.Duration) {
	uid := lb.subs[s]
	delete(lb.subs, s)
	delete(l.ofSink, s)
	if lb.present(uid) {
		return
	}
	if grace <= 0 {
		l.removeUser(lb, uid)
		return
	}
	l.expire(lb, uid, grace)
}

// expire removes an absent user after grace; joining again calls it off. Caller holds l.mu.
func (l *Lobbies) expire(lb *lobby, uid string, grace time.Duration) {
	if t := lb.away[uid]; t != nil {
		t.Stop()
	}
	var t *time.Timer
	t = time.AfterFunc(grace, func() {
		l.mu.Lock()
		defer l.mu.Unlock()
		if lb.away[uid] != t { // came back, or left anew with a timer of its own
			return
		}
		delete(lb.away, uid)
		if l.byCode[lb.state.Code] == lb {
			l.removeUser(lb, uid)
		}
	})
	lb.away[uid] = t
}

// removeUser frees the user's seat; the host role passes to the lowest seated player; a lobby
// with nobody seated is closed. Caller holds l.mu.
func (l *Lobbies) removeUser(lb *lobby, uid string) {
	ctx := context.Background()
	held := lb.state.HostID == uid
	st := &lb.state
	for i := range st.Seats {
		if st.Seats[i].User != nil && st.Seats[i].User.ID == uid {
			st.Seats[i].User, st.Seats[i].Team = nil, nil
			held = true
		}
	}
	if !held {
		return // only looking on: nothing changes for the others
	}
	if st.HostID == uid {
		st.HostID = ""
		for _, seat := range st.Seats {
			if seat.User != nil {
				st.HostID = seat.User.ID
				break
			}
		}
	}
	if st.HostID == "" {
		for sub := range lb.subs {
			_ = sub.Send("error", contracts.ErrorMsg{Code: "lobby_not_found"})
		}
		l.drop(ctx, lb)
		return
	}
	l.persist(ctx, lb)
	l.broadcast(lb)
}

// Register wires lobby.join, lobby.seat and lobby.start.
func (l *Lobbies) Register(h *ws.Hub) {
	h.Register("lobby.join", func(c *ws.Conn, d json.RawMessage) error {
		var req contracts.LobbyJoin
		if err := decode(d, &req); err != nil {
			return err
		}
		return l.Join(c, c.User(), req.Code)
	})
	h.Register("lobby.seat", func(c *ws.Conn, d json.RawMessage) error {
		var req contracts.LobbySeatReq
		if err := decode(d, &req); err != nil {
			return err
		}
		return l.Seat(c, c.User(), req)
	})
	h.Register("lobby.start", func(c *ws.Conn, d json.RawMessage) error {
		var e contracts.Empty
		if err := decode(d, &e); err != nil {
			return err
		}
		return l.Start(c, c.User())
	})
}
