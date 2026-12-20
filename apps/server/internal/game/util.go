package game

import "encoding/json"

func ptr[T any](v T) *T { return &v }

func seatJSON(s *int) json.RawMessage {
	b, _ := json.Marshal(s)
	return b
}

func seatsJSON(s []int) json.RawMessage {
	b, _ := json.Marshal(s)
	return b
}
