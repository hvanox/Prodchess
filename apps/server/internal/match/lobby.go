package match

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"regexp"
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
	lobbyCode        = regexp.MustCompile(`^[A-Z0-9]{6}$`)
)

const (
	codeAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	lobbyTTL     = 2 * time.Hour
	keyLobby     = "lobby:" // + code: LobbyState JSON
)

type lobby struct {
	state contracts.LobbyState
	subs  map[game.Sink]string // socket → user id
}

// Lobbies are private games joined by link or 6-character code. State lives in memory
// (one process) with a JSON copy in Redis, so a link still resolves after a restart.
type Lobbies struct {
	RDB   *redis.Client
	Games Creator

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
	lb := &lobby{state: st, subs: map[game.Sink]string{}}
	l.byCode[st.Code] = lb
	l.persist(ctx, lb)
	return contracts.CreateLobbyResponse{ID: st.ID, Code: st.Code}, nil
}

func (l *Lobbies) init() {
	if l.byCode == nil {
		l.byCode, l.ofSink = map[string]*lobby{}, map[game.Sink]string{}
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
	lb := &lobby{state: st, subs: map[game.Sink]string{}}
	l.byCode[code] = lb
	return lb, nil
}

func (l *Lobbies) persist(ctx context.Context, lb *lobby) {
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
	return lb.state, nil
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
			l.leaveLocked(context.Background(), prev, s)
		}
	}
	if _, ok := lb.subs[s]; !ok {
		lb.subs[s] = u.ID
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
	l.persist(s.Context(), lb)
	l.broadcast(lb)
	return nil
}

// Start (host only, every seat taken) creates the game and sends everyone queue.matched.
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
		l.leaveLocked(context.Background(), lb, s)
	}
}

// leaveLocked unsubscribes s. A user with no socket left loses their seat; the host role
// passes to the lowest seated player; a lobby with nobody seated is closed.
func (l *Lobbies) leaveLocked(ctx context.Context, lb *lobby, s game.Sink) {
	uid := lb.subs[s]
	delete(lb.subs, s)
	delete(l.ofSink, s)
	for _, other := range lb.subs {
		if other == uid {
			return
		}
	}
	st := &lb.state
	for i := range st.Seats {
		if st.Seats[i].User != nil && st.Seats[i].User.ID == uid {
			st.Seats[i].User, st.Seats[i].Team = nil, nil
		}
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
