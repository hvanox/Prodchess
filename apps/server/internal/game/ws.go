package game

import (
	"bytes"
	"encoding/json"

	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/ws"
)

func decode(d json.RawMessage, v any) error {
	dec := json.NewDecoder(bytes.NewReader(d))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return errBadMessage
	}
	return nil
}

func ref(d json.RawMessage) (string, error) {
	var r contracts.GameRef
	if err := decode(d, &r); err != nil || r.GameID == "" {
		return "", errBadMessage
	}
	return r.GameID, nil
}

// Register wires the game.* client messages (contract: packages/contracts/src/ws.ts).
func (m *Manager) Register(h *ws.Hub) {
	h.Register("game.watch", func(c *ws.Conn, d json.RawMessage) error {
		id, err := ref(d)
		if err != nil {
			return err
		}
		return m.Watch(c, c.User(), id)
	})
	h.Register("game.unwatch", func(c *ws.Conn, d json.RawMessage) error {
		id, err := ref(d)
		if err != nil {
			return err
		}
		return m.Unwatch(c, id)
	})
	h.Register("game.move", func(c *ws.Conn, d json.RawMessage) error {
		var mv contracts.GameMove
		if err := decode(d, &mv); err != nil || mv.GameID == "" || mv.From == "" || mv.To == "" || mv.Ply < 0 {
			return errBadMessage
		}
		return m.Move(c.User(), mv)
	})
	h.Register("game.chat", func(c *ws.Conn, d json.RawMessage) error {
		var msg contracts.GameChatSend
		if err := decode(d, &msg); err != nil || msg.GameID == "" {
			return errBadMessage
		}
		return m.Chat(c.User(), msg)
	})
	h.Register("game.resign", func(c *ws.Conn, d json.RawMessage) error {
		id, err := ref(d)
		if err != nil {
			return err
		}
		return m.Resign(c.User(), id)
	})
}
