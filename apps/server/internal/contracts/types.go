// Package contracts mirrors packages/contracts (the TypeScript/zod source of truth).
// Every type here must decode the JSON fixtures in packages/contracts/fixtures with
// DisallowUnknownFields and re-encode to the same JSON (see fixtures_test.go).
//
// Conventions: optional TS fields (`x?: T`) are pointers/slices with `omitempty`;
// nullable TS fields (`x: T | null`) are pointers WITHOUT omitempty.
package contracts

import "encoding/json"

type (
	Mode      string // "1v1" | "2v2" | "4v4" | "ffa"
	PieceType string // "K" | "Q" | "R" | "B" | "N" | "P"
	CellID    string
	ErrorCode string
)

const (
	Mode1v1 Mode = "1v1"
	Mode2v2 Mode = "2v2"
	Mode4v4 Mode = "4v4"
	ModeFFA Mode = "ffa"
)

// ErrorCodes must stay identical to ERROR_CODES in packages/contracts/src/errors.ts.
var ErrorCodes = []ErrorCode{
	"bad_message", "unauthorized", "not_your_turn", "player_out", "illegal_move", "stale_ply",
	"game_not_found", "username_taken", "invalid_username", "weak_password", "bad_credentials",
	"lobby_full", "lobby_not_found", "rate_limited", "user_not_found", "player_offline", "internal",
}

// ---- board ----

type Cell struct {
	ID      CellID       `json:"id"`
	Polygon [][2]float64 `json:"polygon"`
	Shade   string       `json:"shade"`
	Sector  *int         `json:"sector"`
	CampOf  *int         `json:"campOf"`
}

type BoardGeometry struct {
	Variant string     `json:"variant"`
	N       int        `json:"n"`
	ViewBox [4]float64 `json:"viewBox"`
	Cells   []Cell     `json:"cells"`
}

type TimeControl struct {
	InitialSec   int `json:"initialSec"`
	IncrementSec int `json:"incrementSec"`
}

// ---- REST ----

type User struct {
	ID        string `json:"id"`
	Username  string `json:"username"`
	CreatedAt string `json:"createdAt"`
}

type RegisterRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type LoginRequest = RegisterRequest

type Rating struct {
	Mode   Mode    `json:"mode"`
	Rating float64 `json:"rating"`
	RD     float64 `json:"rd"`
	Games  int     `json:"games"`
}

type Profile struct {
	User    User     `json:"user"`
	Ratings []Rating `json:"ratings"`
	Stats   struct {
		Played int `json:"played"`
		Won    int `json:"won"`
	} `json:"stats"`
}

type SummaryPlayer struct {
	Seat     int    `json:"seat"`
	Username string `json:"username"`
	Team     *int   `json:"team"`
	Place    *int   `json:"place"`
}

type GameSummary struct {
	ID        string          `json:"id"`
	Mode      Mode            `json:"mode"`
	N         int             `json:"n"`
	Rated     bool            `json:"rated"`
	Status    string          `json:"status"`
	StartedAt string          `json:"startedAt"`
	Players   []SummaryPlayer `json:"players"`
}

type GamesPage struct {
	Items      []GameSummary `json:"items"`
	NextCursor *string       `json:"nextCursor"`
}

type MoveRecord struct {
	Ply   int        `json:"ply"`
	Seat  int        `json:"seat"`
	From  CellID     `json:"from"`
	To    CellID     `json:"to"`
	Promo *PieceType `json:"promo,omitempty"`
	AtMs  int64      `json:"atMs"`
}

type SeatResult struct {
	Seat        int      `json:"seat"`
	Place       int      `json:"place"`
	Points      int      `json:"points"`
	RatingDelta *float64 `json:"ratingDelta,omitempty"`
}

// ChatLine is a stored chat message (Seat nil for spectators).
type ChatLine struct {
	Seat     *int   `json:"seat"`
	Username string `json:"username"`
	Text     string `json:"text"`
	AtMs     int64  `json:"atMs"`
}

type GameRecord struct {
	Summary     GameSummary  `json:"summary"`
	TimeControl TimeControl  `json:"timeControl"`
	Moves       []MoveRecord `json:"moves"`
	Results     []SeatResult `json:"results"` // nullable: nil encodes as null
	Chat        []ChatLine   `json:"chat"`
	Outs        []OutRecord  `json:"outs"`
}

// OutRecord is an elimination after Ply moves.
type OutRecord struct {
	Ply    int    `json:"ply"`
	Seat   int    `json:"seat"`
	Reason string `json:"reason"`
}

type LeaderboardItem struct {
	Rank   int     `json:"rank"`
	User   User    `json:"user"`
	Rating float64 `json:"rating"`
}

type Leaderboard struct {
	Mode  Mode              `json:"mode"`
	Items []LeaderboardItem `json:"items"`
}

type CreateLobbyRequest struct {
	Mode        Mode        `json:"mode"`
	N           *int        `json:"n,omitempty"`
	TimeControl TimeControl `json:"timeControl"`
	Rated       bool        `json:"rated"`
}

type CreateLobbyResponse struct {
	ID   string `json:"id"`
	Code string `json:"code"`
}

type LobbySeat struct {
	Seat int   `json:"seat"`
	User *User `json:"user"`
	Team *int  `json:"team"`
}

type LobbyState struct {
	ID          string      `json:"id"`
	Code        string      `json:"code"`
	Mode        Mode        `json:"mode"`
	N           int         `json:"n"`
	TimeControl TimeControl `json:"timeControl"`
	Rated       bool        `json:"rated"`
	HostID      string      `json:"hostId"`
	Seats       []LobbySeat `json:"seats"`
}

type LiveGames struct {
	Items []GameSummary `json:"items"`
}

type APIError struct {
	Error ErrorCode `json:"error"`
}

// ---- WebSocket ----

// Envelope is every WS frame. D is decoded per T by the hub.
type Envelope struct {
	T   string          `json:"t"`
	D   json.RawMessage `json:"d"`
	RID *string         `json:"rid,omitempty"`
}

type Empty struct{}

type LegalMove struct {
	From  CellID     `json:"from"`
	To    CellID     `json:"to"`
	Promo *PieceType `json:"promo,omitempty"`
}

type Piece struct {
	Cell CellID    `json:"cell"`
	Type PieceType `json:"type"`
	Seat int       `json:"seat"`
	Dead bool      `json:"dead"`
}

type SeatState struct {
	Seat    int    `json:"seat"`
	User    User   `json:"user"`
	Team    *int   `json:"team"`
	Status  string `json:"status"` // "alive" | "out"
	Points  int    `json:"points"`
	ClockMs int64  `json:"clockMs"`
}

type GameSnapshot struct {
	GameID      string      `json:"gameId"`
	Mode        Mode        `json:"mode"`
	N           int         `json:"n"`
	TimeControl TimeControl `json:"timeControl"`
	Seats       []SeatState `json:"seats"`
	Pieces      []Piece     `json:"pieces"`
	TurnSeat    int         `json:"turnSeat"`
	Ply         int         `json:"ply"`
	Round       int         `json:"round"`
	LegalMoves  []LegalMove `json:"legalMoves"`
	YourSeat    *int        `json:"yourSeat"`
	// FirstMoveMs is left of the first-move window of the seat to move; absent once it has moved.
	FirstMoveMs *int64 `json:"firstMoveMs,omitempty"`
}

// GameEvent is a flat union keyed by K ("check" | "capture" | "out" | "promote").
// Fields are present according to K; see GameEvent in ws.ts.
type GameEvent struct {
	K    string `json:"k"`
	Seat int    `json:"seat"`
	// By is an array of seats for "check" and a nullable seat for "out"; use CheckBy/OutBy.
	By     json.RawMessage `json:"by,omitempty"`
	Victim *int            `json:"victim,omitempty"`
	Piece  *PieceType      `json:"piece,omitempty"`
	Points *int            `json:"points,omitempty"`
	Reason *string         `json:"reason,omitempty"`
	Cell   *CellID         `json:"cell,omitempty"`
}

type QueueJoin struct {
	Mode        Mode            `json:"mode"`
	N           json.RawMessage `json:"n,omitempty"` // 4 | 6 | 8 | "any"
	TimeControl TimeControl     `json:"timeControl"`
}

type LobbyJoin struct {
	Code string `json:"code"`
}

type LobbySeatReq struct {
	Seat int  `json:"seat"`
	Team *int `json:"team,omitempty"`
}

type GameRef struct {
	GameID string `json:"gameId"`
}

type GameMove struct {
	GameID string     `json:"gameId"`
	From   CellID     `json:"from"`
	To     CellID     `json:"to"`
	Promo  *PieceType `json:"promo,omitempty"`
	Ply    int        `json:"ply"`
}

type GameChatSend struct {
	GameID string `json:"gameId"`
	Text   string `json:"text"`
}

type QueueMatched = GameRef

type MovedMove struct {
	Seat  int        `json:"seat"`
	From  CellID     `json:"from"`
	To    CellID     `json:"to"`
	Promo *PieceType `json:"promo,omitempty"`
}

type GameMoved struct {
	GameID     string      `json:"gameId"`
	Ply        int         `json:"ply"`
	Move       MovedMove   `json:"move"`
	ClocksMs   []int64     `json:"clocksMs"`
	TurnSeat   int         `json:"turnSeat"`
	Round      int         `json:"round"`
	LegalMoves []LegalMove `json:"legalMoves,omitempty"`
	Events     []GameEvent `json:"events"`
	// FirstMoveMs is left of the first-move window of the seat to move; absent once it has moved.
	FirstMoveMs *int64 `json:"firstMoveMs,omitempty"`
}

// GameUpdate is a state change without a move (resign, flag, disconnect).
type GameUpdate struct {
	GameID     string      `json:"gameId"`
	Ply        int         `json:"ply"`
	ClocksMs   []int64     `json:"clocksMs"`
	TurnSeat   int         `json:"turnSeat"`
	Round      int         `json:"round"`
	LegalMoves []LegalMove `json:"legalMoves,omitempty"`
	Events     []GameEvent `json:"events"`
	// FirstMoveMs is left of the first-move window of the seat to move; absent once it has moved.
	FirstMoveMs *int64 `json:"firstMoveMs,omitempty"`
}

type GameOver struct {
	GameID string `json:"gameId"`
	// Aborted: a 1v1 game cancelled before both players moved (unrated).
	Aborted bool `json:"aborted,omitempty"`
	// Draw is why a 1v1 game was drawn; empty when somebody won.
	Draw    string       `json:"draw,omitempty"`
	Results []SeatResult `json:"results"`
}

type GameChatRecv struct {
	GameID   string `json:"gameId"`
	Seat     *int   `json:"seat"`
	Username string `json:"username"`
	Text     string `json:"text"`
	At       string `json:"at"`
}

type ErrorMsg struct {
	Code ErrorCode `json:"code"`
}

// CheckBy returns the checking seats of a "check" event.
func (e GameEvent) CheckBy() ([]int, error) {
	var by []int
	err := json.Unmarshal(e.By, &by)
	return by, err
}

// OutBy returns the seat credited with an "out" event, or nil.
func (e GameEvent) OutBy() (*int, error) {
	var by *int
	err := json.Unmarshal(e.By, &by)
	return by, err
}
