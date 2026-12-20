package poly

import (
	"encoding/json"

	"github.com/prod-chess/server/internal/contracts"
)

func ptrCell(id string) *contracts.CellID { c := contracts.CellID(id); return &c }
func ptrType(t byte) *contracts.PieceType {
	p := contracts.PieceType(string(rune(t)))
	return &p
}

// rawSeat encodes a nullable seat for GameEvent.By.
func rawSeat(s *int) json.RawMessage {
	b, _ := json.Marshal(s)
	return b
}

func rawSeats(s []int) json.RawMessage {
	b, _ := json.Marshal(s)
	return b
}
