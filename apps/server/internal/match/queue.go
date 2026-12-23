// Package match puts players into games: quick-search queues in Redis and private lobbies.
package match

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/game"
	"github.com/prod-chess/server/internal/ws"
)

var (
	errBadMessage   = ws.CodeError("bad_message")
	errUnauthorized = ws.CodeError("unauthorized")
)

// Creator starts games (game.Manager).
type Creator interface {
	Create(ctx context.Context, spec game.Spec) (string, error)
}

// RatingSource gives a player's rating in a mode (1500 when they have none yet).
type RatingSource interface {
	Rating(ctx context.Context, userID string, mode contracts.Mode) (float64, error)
}

const (
	anyWait     = 30 * time.Second // FFA "any": start after the oldest waited this long…
	anyMin      = 3                // …with at least this many players
	anyMax      = 8
	keyQueues   = "mm:queues" // set of queue keys with waiters
	keyQueue    = "mm:q:"     // + queue key: zset userID → join time (ms)
	keyUser     = "mm:u:"     // + userID: the queue key they wait in
	maxInitial  = 3 * 60 * 60 // seconds
	maxIncrease = 180         // seconds
)

// popScript atomically removes the ARGV[1] oldest waiters when at least ARGV[2] are waiting
// and, if ARGV[3] > 0, the oldest has waited since ARGV[3] (ms) or earlier.
var popScript = redis.NewScript(`
local n = redis.call('ZCARD', KEYS[1])
if n < tonumber(ARGV[2]) then return {} end
if tonumber(ARGV[3]) > 0 and n < tonumber(ARGV[1]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  if tonumber(oldest[2]) > tonumber(ARGV[3]) then return {} end
end
local m = redis.call('ZRANGE', KEYS[1], 0, tonumber(ARGV[1]) - 1)
if #m > 0 then redis.call('ZREM', KEYS[1], unpack(m)) end
return m
`)

// Queues is quick search. Waiting lists live in Redis; the sockets to notify live here
// (one server process).
type Queues struct {
	RDB     *redis.Client
	Games   Creator
	Ratings RatingSource // nil: everyone 1500
	Clock   game.Clock

	// opMu serialises Join and Leave, so a closing socket cannot undo a fresh join.
	opMu sync.Mutex

	mu    sync.Mutex
	sinks map[string]map[game.Sink]bool // userID → sockets that joined
	users map[string]contracts.User
}

// queueKey validates a join request and names its queue, e.g. "ffa:any:180+5".
func queueKey(q contracts.QueueJoin) (string, error) {
	tc := q.TimeControl
	if tc.InitialSec <= 0 || tc.InitialSec > maxInitial || tc.IncrementSec < 0 || tc.IncrementSec > maxIncrease {
		return "", errBadMessage
	}
	n := ""
	switch q.Mode {
	case contracts.Mode1v1, contracts.Mode2v2, contracts.Mode4v4:
		if len(q.N) != 0 {
			return "", errBadMessage
		}
	case contracts.ModeFFA:
		switch strings.TrimSpace(string(q.N)) {
		case "4", "6", "8":
			n = string(q.N)
		case `"any"`:
			n = "any"
		default:
			return "", errBadMessage
		}
	default:
		return "", errBadMessage
	}
	return fmt.Sprintf("%s:%s:%d+%d", q.Mode, n, tc.InitialSec, tc.IncrementSec), nil
}

// parseKey is the inverse of queueKey: mode, seats (0 for "any") and time control.
func parseKey(k string) (contracts.Mode, int, contracts.TimeControl, bool) {
	parts := strings.Split(k, ":")
	if len(parts) != 3 {
		return "", 0, contracts.TimeControl{}, false
	}
	mode := contracts.Mode(parts[0])
	var seats int
	switch {
	case parts[1] == "any":
	case parts[1] != "":
		seats, _ = strconv.Atoi(parts[1])
	default:
		seats, _ = game.Seats(mode, 0)
	}
	var tc contracts.TimeControl
	if _, err := fmt.Sscanf(parts[2], "%d+%d", &tc.InitialSec, &tc.IncrementSec); err != nil {
		return "", 0, tc, false
	}
	return mode, seats, tc, true
}

// Reset drops every waiter (on start: their sockets are gone).
func (q *Queues) Reset(ctx context.Context) error {
	keys, err := q.RDB.Keys(ctx, "mm:*").Result()
	if err != nil || len(keys) == 0 {
		return err
	}
	return q.RDB.Del(ctx, keys...).Err()
}

// Join puts u into a queue (moving them out of any other) and notifies s on a match.
func (q *Queues) Join(ctx context.Context, s game.Sink, u contracts.User, req contracts.QueueJoin) error {
	key, err := queueKey(req)
	if err != nil {
		return err
	}
	q.opMu.Lock()
	defer q.opMu.Unlock()
	// The socket is registered first: Tick may match the player the moment Redis has them.
	q.mu.Lock()
	if q.sinks == nil {
		q.sinks, q.users = map[string]map[game.Sink]bool{}, map[string]contracts.User{}
	}
	if q.sinks[u.ID] == nil {
		q.sinks[u.ID] = map[game.Sink]bool{}
	}
	fresh := !q.sinks[u.ID][s]
	q.sinks[u.ID][s] = true
	q.users[u.ID] = u
	q.mu.Unlock()
	if fresh {
		context.AfterFunc(s.Context(), func() { q.dropSink(u, s) })
	}
	if old, err := q.RDB.Get(ctx, keyUser+u.ID).Result(); err == nil && old != key {
		q.RDB.ZRem(ctx, keyQueue+old, u.ID)
	}
	pipe := q.RDB.TxPipeline()
	pipe.Set(ctx, keyUser+u.ID, key, 0)
	pipe.ZAddNX(ctx, keyQueue+key, redis.Z{Score: float64(q.Clock.Now().UnixMilli()), Member: u.ID})
	pipe.SAdd(ctx, keyQueues, key)
	_, err = pipe.Exec(ctx)
	return err
}

// dropSink forgets a closed socket; a player with no sockets left leaves the queue.
func (q *Queues) dropSink(u contracts.User, s game.Sink) {
	q.opMu.Lock()
	defer q.opMu.Unlock()
	q.mu.Lock()
	delete(q.sinks[u.ID], s)
	empty := len(q.sinks[u.ID]) == 0
	q.mu.Unlock()
	if empty {
		if err := q.leave(context.Background(), u); err != nil {
			slog.Error("matchmaking: leave", "err", err)
		}
	}
}

// Leave takes u out of whatever queue they are in.
func (q *Queues) Leave(ctx context.Context, u contracts.User) error {
	q.opMu.Lock()
	defer q.opMu.Unlock()
	return q.leave(ctx, u)
}

func (q *Queues) leave(ctx context.Context, u contracts.User) error {
	q.mu.Lock()
	delete(q.sinks, u.ID)
	delete(q.users, u.ID)
	q.mu.Unlock()
	key, err := q.RDB.Get(ctx, keyUser+u.ID).Result()
	if err == redis.Nil {
		return nil
	}
	if err != nil {
		return err
	}
	pipe := q.RDB.TxPipeline()
	pipe.ZRem(ctx, keyQueue+key, u.ID)
	pipe.Del(ctx, keyUser+u.ID)
	_, err = pipe.Exec(ctx)
	return err
}

func (q *Queues) queued(userID string) bool {
	n, _ := q.RDB.Exists(context.Background(), keyUser+userID).Result()
	return n > 0
}

// Tick forms every game it can. Called once a second by Run, and directly by tests.
func (q *Queues) Tick(ctx context.Context) {
	keys, err := q.RDB.SMembers(ctx, keyQueues).Result()
	if err != nil {
		slog.Error("matchmaking: list queues", "err", err)
		return
	}
	sort.Strings(keys)
	for _, key := range keys {
		mode, seats, tc, ok := parseKey(key)
		if !ok {
			q.RDB.SRem(ctx, keyQueues, key)
			continue
		}
		for {
			take, min, since := seats, seats, int64(0)
			if seats == 0 { // FFA any
				take, min, since = anyMax, anyMin, q.Clock.Now().Add(-anyWait).UnixMilli()
			}
			ids, err := popScript.Run(ctx, q.RDB, []string{keyQueue + key}, take, min, since).StringSlice()
			if err != nil || len(ids) == 0 {
				break
			}
			q.start(ctx, key, mode, tc, ids)
		}
		if n, _ := q.RDB.ZCard(ctx, keyQueue+key).Result(); n == 0 {
			q.RDB.SRem(ctx, keyQueues, key)
		}
	}
}

// Run calls Tick every second until ctx ends.
func (q *Queues) Run(ctx context.Context) {
	t := time.NewTicker(time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			q.Tick(ctx)
		}
	}
}

// requeue puts players back after a match fell through because someone in it had just left.
func (q *Queues) requeue(ctx context.Context, key string, players []contracts.User) {
	slog.Warn("matchmaking: a waiter left while being matched", "queue", key, "requeued", len(players))
	for _, u := range players {
		if err := q.RDB.ZAddNX(ctx, keyQueue+key, redis.Z{Score: float64(q.Clock.Now().UnixMilli()), Member: u.ID}).Err(); err != nil {
			slog.Error("matchmaking: requeue", "err", err)
		}
	}
}

func (q *Queues) start(ctx context.Context, key string, mode contracts.Mode, tc contracts.TimeControl, ids []string) {
	q.mu.Lock()
	players := make([]contracts.User, 0, len(ids))
	sinks := map[game.Sink]bool{}
	for _, id := range ids {
		if len(q.sinks[id]) > 0 {
			players = append(players, q.users[id])
		}
	}
	if len(players) != len(ids) {
		q.mu.Unlock()
		q.requeue(ctx, key, players)
		return
	}
	for _, id := range ids {
		for s := range q.sinks[id] {
			sinks[s] = true
		}
		delete(q.sinks, id)
		delete(q.users, id)
	}
	q.mu.Unlock()
	for _, id := range ids {
		if cur, _ := q.RDB.Get(ctx, keyUser+id).Result(); cur == key {
			q.RDB.Del(ctx, keyUser+id)
		}
	}
	players = seat(ctx, mode, players, q.Ratings)
	id, err := q.Games.Create(ctx, game.Spec{Mode: mode, N: len(players), TimeControl: tc, Rated: true, Players: players})
	for s := range sinks {
		if err != nil {
			_ = s.Send("error", contracts.ErrorMsg{Code: "internal"})
			continue
		}
		_ = s.Send("queue.matched", contracts.QueueMatched{GameID: id})
	}
	if err != nil {
		slog.Error("matchmaking: create game", "queue", key, "err", err)
	}
}

// seat orders players by seat. Team modes: rating snake draft (A B B A A B B A…), team A on
// even seats and B on odd ones, random order inside a team. Other modes: random order.
func seat(ctx context.Context, mode contracts.Mode, players []contracts.User, ratings RatingSource) []contracts.User {
	if mode != contracts.Mode2v2 && mode != contracts.Mode4v4 {
		rand.Shuffle(len(players), func(i, j int) { players[i], players[j] = players[j], players[i] })
		return players
	}
	rating := func(u contracts.User) float64 {
		if ratings == nil {
			return 1500
		}
		r, err := ratings.Rating(ctx, u.ID, mode)
		if err != nil {
			return 1500
		}
		return r
	}
	sorted := slices.Clone(players)
	rand.Shuffle(len(sorted), func(i, j int) { sorted[i], sorted[j] = sorted[j], sorted[i] }) // random among equals
	sort.SliceStable(sorted, func(i, j int) bool { return rating(sorted[i]) > rating(sorted[j]) })
	var teams [2][]contracts.User
	for i, u := range sorted {
		t := (i + 1) / 2 % 2 // 0,1,1,0,0,1,1,0
		teams[t] = append(teams[t], u)
	}
	out := make([]contracts.User, len(players))
	for t := range teams {
		rand.Shuffle(len(teams[t]), func(i, j int) { teams[t][i], teams[t][j] = teams[t][j], teams[t][i] })
		for i, u := range teams[t] {
			out[2*i+t] = u
		}
	}
	return out
}

// Register wires queue.join and queue.leave.
func (q *Queues) Register(h *ws.Hub) {
	h.Register("queue.join", func(c *ws.Conn, d json.RawMessage) error {
		if c.User() == nil {
			return errUnauthorized
		}
		var req contracts.QueueJoin
		if err := decode(d, &req); err != nil {
			return err
		}
		return q.Join(c.Context(), c, *c.User(), req)
	})
	h.Register("queue.leave", func(c *ws.Conn, d json.RawMessage) error {
		if c.User() == nil {
			return errUnauthorized
		}
		var e contracts.Empty
		if err := decode(d, &e); err != nil {
			return err
		}
		return q.Leave(c.Context(), *c.User())
	})
}
