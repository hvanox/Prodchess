package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/prod-chess/server/internal/auth"
	"github.com/prod-chess/server/internal/contracts"
	"github.com/prod-chess/server/internal/db/dbtest"
	"github.com/prod-chess/server/internal/ws"
)

func authServer(t *testing.T) (*httptest.Server, *http.Client) {
	t.Helper()
	srv := httptest.NewServer(NewRouter(Deps{Version: "test", Hub: ws.NewHub(), Auth: &auth.Service{DB: dbtest.New(t)}}))
	t.Cleanup(srv.Close)
	jar, _ := cookiejar.New(nil)
	return srv, &http.Client{Jar: jar}
}

func do(t *testing.T, c *http.Client, method, url, body string) (int, []byte, *http.Response) {
	t.Helper()
	req, _ := http.NewRequest(method, url, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, b, resp
}

func strict(t *testing.T, b []byte, v any) {
	t.Helper()
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		t.Fatalf("decode %s: %v", b, err)
	}
}

func apiErr(t *testing.T, b []byte) string {
	t.Helper()
	var e contracts.APIError
	strict(t, b, &e)
	return string(e.Error)
}

func TestRegisterLoginMe(t *testing.T) {
	srv, c := authServer(t)
	st, b, resp := do(t, c, "POST", srv.URL+"/api/v1/auth/register", `{"username":"lotti","password":"axolotl!"}`)
	if st != 201 {
		t.Fatalf("register %d %s", st, b)
	}
	var u contracts.User
	strict(t, b, &u)
	ck := resp.Cookies()
	if len(ck) != 1 || ck[0].Name != "pc_session" || !ck[0].HttpOnly || ck[0].SameSite != http.SameSiteLaxMode || ck[0].Path != "/" || ck[0].MaxAge <= 0 {
		t.Fatalf("cookie %+v", ck)
	}
	st, b, _ = do(t, c, "GET", srv.URL+"/api/v1/me", "")
	var me contracts.User
	strict(t, b, &me)
	if st != 200 || me != u {
		t.Fatalf("me %d %+v", st, me)
	}
	// fresh client logs in
	jar, _ := cookiejar.New(nil)
	c2 := &http.Client{Jar: jar}
	if st, b, _ := do(t, c2, "GET", srv.URL+"/api/v1/me", ""); st != 401 || apiErr(t, b) != "unauthorized" {
		t.Fatalf("anon me %d %s", st, b)
	}
	if st, b, _ := do(t, c2, "POST", srv.URL+"/api/v1/auth/login", `{"username":"LOTTI","password":"axolotl!"}`); st != 200 {
		t.Fatalf("login %d %s", st, b)
	}
	if st, _, _ := do(t, c2, "GET", srv.URL+"/api/v1/me", ""); st != 200 {
		t.Fatalf("me after login %d", st)
	}
	st, b, _ = do(t, c2, "POST", srv.URL+"/api/v1/auth/register", `{"username":"Lotti","password":"axolotl!"}`)
	if st != 409 || apiErr(t, b) != "username_taken" {
		t.Fatalf("dup %d %s", st, b)
	}
	st, b, _ = do(t, c2, "POST", srv.URL+"/api/v1/auth/login", `{"username":"lotti","password":"nope-nope"}`)
	if st != 401 || apiErr(t, b) != "bad_credentials" {
		t.Fatalf("bad login %d %s", st, b)
	}
}

func TestAuthBadBody(t *testing.T) {
	srv, c := authServer(t)
	cases := map[string]string{
		"broken json":  `{"username":`,
		"extra field":  `{"username":"abc","password":"password1","x":1}`,
		"wrong type":   `{"username":1,"password":"password1"}`,
		"two values":   `{"username":"abc","password":"password1"}{}`,
		"huge":         `{"username":"abc","password":"` + strings.Repeat("a", 5000) + `"}`,
		"too long pwd": `{"username":"abc","password":"` + strings.Repeat("a", 200) + `"}`,
	}
	for name, body := range cases {
		st, b, _ := do(t, c, "POST", srv.URL+"/api/v1/auth/register", body)
		if st != 400 || apiErr(t, b) != "bad_message" {
			t.Errorf("%s: %d %s", name, st, b)
		}
	}
	for body, code := range map[string]string{
		`{"username":"a b","password":"password1"}`: "invalid_username",
		`{"username":"abc","password":"short"}`:     "weak_password",
	} {
		st, b, _ := do(t, c, "POST", srv.URL+"/api/v1/auth/register", body)
		if st != 400 || apiErr(t, b) != code {
			t.Errorf("%s: %d %s", body, st, b)
		}
	}
}

func TestLogoutRevokesSession(t *testing.T) {
	srv, c := authServer(t)
	_, _, resp := do(t, c, "POST", srv.URL+"/api/v1/auth/register", `{"username":"zed","password":"password1"}`)
	old := resp.Cookies()[0]
	st, _, resp := do(t, c, "POST", srv.URL+"/api/v1/auth/logout", "")
	if st != 204 || len(resp.Cookies()) != 1 || resp.Cookies()[0].MaxAge >= 0 {
		t.Fatalf("logout %d %+v", st, resp.Cookies())
	}
	req, _ := http.NewRequest("GET", srv.URL+"/api/v1/me", nil)
	req.AddCookie(&http.Cookie{Name: old.Name, Value: old.Value})
	r, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	r.Body.Close()
	if r.StatusCode != 401 {
		t.Fatalf("old cookie still works: %d", r.StatusCode)
	}
	if st, _, _ := do(t, c, "POST", srv.URL+"/api/v1/auth/logout", ""); st != 204 {
		t.Fatalf("logout when logged out: %d", st)
	}
}

func TestProfileEndpoint(t *testing.T) {
	srv, c := authServer(t)
	do(t, c, "POST", srv.URL+"/api/v1/auth/register", `{"username":"Quinn","password":"password1"}`)
	st, b, _ := do(t, c, "GET", srv.URL+"/api/v1/users/quinn", "")
	var p contracts.Profile
	strict(t, b, &p)
	if st != 200 || p.User.Username != "Quinn" || len(p.Ratings) != 4 {
		t.Fatalf("profile %d %s", st, b)
	}
	st, b, _ = do(t, c, "GET", srv.URL+"/api/v1/users/nobody_here", "")
	if st != 404 || apiErr(t, b) != "user_not_found" {
		t.Fatalf("missing profile %d %s", st, b)
	}
}

func TestSessionUser(t *testing.T) {
	svc := &auth.Service{DB: dbtest.New(t)}
	u, tok, err := svc.Register(t.Context(), "sockety", "password1")
	if err != nil {
		t.Fatal(err)
	}
	resolve := SessionUser(svc)
	r := httptest.NewRequest("GET", "/ws", nil)
	if resolve(r) != nil {
		t.Fatal("anonymous request resolved to a user")
	}
	r.AddCookie(&http.Cookie{Name: SessionCookie, Value: tok})
	if got := resolve(r); got == nil || got.ID != u.ID {
		t.Fatalf("got %+v", got)
	}
	r = httptest.NewRequest("GET", "/ws", nil)
	r.AddCookie(&http.Cookie{Name: SessionCookie, Value: "forged"})
	if resolve(r) != nil {
		t.Fatal("forged cookie resolved")
	}
}
