package httpapi

import (
	"net/http"
	"testing"
	"time"
)

func TestThrottle(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	th := newThrottle()
	th.now = func() time.Time { return now }
	for range loginFailures {
		if th.blocked("Hanya") {
			t.Fatal("blocked too early")
		}
		th.fail("hanya")
	}
	if !th.blocked("HANYA") || th.blocked("other") {
		t.Fatal("want only this name blocked, in any case")
	}
	now = now.Add(loginWindow)
	if th.blocked("hanya") {
		t.Fatal("still blocked after the window")
	}
}

func TestLoginThrottledAfterWrongPasswords(t *testing.T) {
	srv, c := authServer(t)
	do(t, c, "POST", srv.URL+"/api/v1/auth/register", `{"username":"hanya","password":"correct horse"}`)
	for range loginFailures {
		if st, b, _ := do(t, c, "POST", srv.URL+"/api/v1/auth/login", `{"username":"hanya","password":"wrong"}`); st != http.StatusUnauthorized {
			t.Fatalf("%d %s", st, b)
		}
	}
	if st, b, _ := do(t, c, "POST", srv.URL+"/api/v1/auth/login", `{"username":"hanya","password":"correct horse"}`); st != http.StatusTooManyRequests {
		t.Fatalf("%d %s", st, b)
	}
}
