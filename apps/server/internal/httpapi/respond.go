package httpapi

import (
	"encoding/json"
	"net/http"

	"github.com/prod-chess/server/internal/contracts"
)

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// writeError sends the contract error body {"error": code}.
func writeError(w http.ResponseWriter, status int, code contracts.ErrorCode) {
	writeJSON(w, status, contracts.APIError{Error: code})
}
