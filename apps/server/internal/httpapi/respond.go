package httpapi

import (
	"encoding/json"
	"net/http"

	"github.com/prod-chess/server/internal/contracts"
)

func writeJSON(w http.ResponseWriter, status int, v any) {
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Robots-Tag", "noindex") // data for the pages, not a page itself
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// writeError sends the contract error body {"error": code}.
func writeError(w http.ResponseWriter, status int, code contracts.ErrorCode) {
	writeJSON(w, status, contracts.APIError{Error: code})
}
