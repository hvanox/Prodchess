package match

import (
	"bytes"
	"encoding/json"
)

func decode(d json.RawMessage, v any) error {
	dec := json.NewDecoder(bytes.NewReader(d))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return errBadMessage
	}
	return nil
}
