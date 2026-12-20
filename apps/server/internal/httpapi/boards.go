package httpapi

import (
	"net/http"
	"strconv"

	"github.com/prod-chess/server/internal/rules/classic"
	"github.com/prod-chess/server/internal/rules/poly"
)

const boardCache = "public, max-age=86400"

func classicBoardHandler(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Cache-Control", boardCache)
	writeJSON(w, http.StatusOK, classic.Geometry())
}

func polyBoardHandler(w http.ResponseWriter, r *http.Request) {
	n, err := strconv.Atoi(r.URL.Query().Get("n"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_message")
		return
	}
	b, err := poly.New(n)
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_message")
		return
	}
	w.Header().Set("Cache-Control", boardCache)
	writeJSON(w, http.StatusOK, b.Geometry())
}
