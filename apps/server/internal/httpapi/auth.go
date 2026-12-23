package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/ws"
)

// SessionCookie is the contract name of the session cookie.
const SessionCookie = "pc_session"

const maxBody = 4 << 10

type authAPI struct {
	svc    *auth.Service
	secure bool
	logins *throttle
}

var codeStatus = map[string]int{
	"bad_message": 400, "invalid_username": 400, "weak_password": 400,
	"unauthorized": 401, "bad_credentials": 401, "user_not_found": 404, "username_taken": 409,
	"game_not_found": 404, "lobby_not_found": 404,
}

// fail maps service errors to contract responses. Unexpected errors are logged and sent as
// 500 with internal.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	var ce auth.CodeError
	if errors.As(err, &ce) {
		if st, ok := codeStatus[string(ce)]; ok {
			writeError(w, st, contracts.ErrorCode(ce))
			return
		}
	}
	var we ws.CodeError
	if errors.As(err, &we) {
		if st, ok := codeStatus[string(we)]; ok {
			writeError(w, st, contracts.ErrorCode(we))
			return
		}
	}
	if errors.Is(err, context.Canceled) {
		return // the client went away
	}
	slog.Error("request failed", "path", r.URL.Path, "err", err)
	writeError(w, http.StatusInternalServerError, "internal")
}

// decodeStrict reads exactly one JSON value with no unknown fields, at most maxBody bytes.
func decodeStrict(w http.ResponseWriter, r *http.Request, v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil || dec.Decode(&struct{}{}) != io.EOF {
		writeError(w, http.StatusBadRequest, "bad_message")
		return false
	}
	return true
}

func (a *authAPI) setSession(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name: SessionCookie, Value: token, Path: "/", MaxAge: int(auth.SessionTTL.Seconds()),
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: a.secure,
	})
}

func (a *authAPI) register(w http.ResponseWriter, r *http.Request) {
	var req contracts.RegisterRequest
	if !decodeStrict(w, r, &req) {
		return
	}
	u, tok, err := a.svc.Register(r.Context(), req.Username, req.Password)
	if err != nil {
		fail(w, r, err)
		return
	}
	a.setSession(w, tok)
	writeJSON(w, http.StatusCreated, u)
}

func (a *authAPI) login(w http.ResponseWriter, r *http.Request) {
	var req contracts.LoginRequest
	if !decodeStrict(w, r, &req) {
		return
	}
	if a.logins.blocked(req.Username) {
		writeError(w, http.StatusTooManyRequests, "rate_limited")
		return
	}
	u, tok, err := a.svc.Login(r.Context(), req.Username, req.Password)
	if err != nil {
		if errors.Is(err, auth.CodeError("bad_credentials")) {
			a.logins.fail(req.Username)
		}
		fail(w, r, err)
		return
	}
	a.logins.reset(req.Username)
	a.setSession(w, tok)
	writeJSON(w, http.StatusOK, u)
}

func (a *authAPI) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(SessionCookie); err == nil {
		if err := a.svc.Logout(r.Context(), c.Value); err != nil {
			fail(w, r, err)
			return
		}
	}
	http.SetCookie(w, &http.Cookie{Name: SessionCookie, Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: a.secure})
	w.WriteHeader(http.StatusNoContent)
}

func (a *authAPI) me(w http.ResponseWriter, r *http.Request) {
	c, err := r.Cookie(SessionCookie)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	u, err := a.svc.UserBySession(r.Context(), c.Value)
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (a *authAPI) profile(w http.ResponseWriter, r *http.Request) {
	p, err := a.svc.Profile(r.Context(), r.PathValue("username"))
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// SessionUser resolves the WebSocket upgrade request's session cookie (for ws.Hub.Auth).
func SessionUser(svc *auth.Service) func(*http.Request) *contracts.User {
	return func(r *http.Request) *contracts.User {
		c, err := r.Cookie(SessionCookie)
		if err != nil {
			return nil
		}
		u, err := svc.UserBySession(r.Context(), c.Value)
		if err != nil {
			return nil
		}
		return &u
	}
}
