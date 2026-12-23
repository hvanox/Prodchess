package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestThrottle(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	th := newThrottle()
	th.now = func() time.Time { return now }
	var passed atomic.Int32
	var wg sync.WaitGroup
	for range 50 { // all at once
		wg.Go(func() {
			if th.take("1.1.1.1", "Hanya") {
				passed.Add(1)
			}
		})
	}
	wg.Wait()
	if passed.Load() != loginTries {
		t.Fatalf("%d parallel attempts passed", passed.Load())
	}
	if th.take("1.1.1.1", "HANYA") || !th.take("2.2.2.2", "hanya") || !th.take("1.1.1.1", "other") {
		t.Fatal("want this name blocked for this address only, in any case")
	}
	now = now.Add(loginWindow)
	if !th.take("1.1.1.1", "hanya") {
		t.Fatal("still blocked after the window")
	}
}

func TestThrottleManyNames(t *testing.T) {
	th := newThrottle()
	n := 0
	for i := range 100 {
		if th.take("1.1.1.1", string(rune('a'+i))) {
			n++
		}
	}
	if n != loginClientTries {
		t.Fatalf("one address tried %d names", n)
	}
	for i := range 100 {
		if !th.take("172.18.0.4", string(rune('a'+i))) {
			t.Fatal("players behind a silent proxy lock each other out")
		}
	}
	th.succeed("1.1.1.1", "a")
	if !th.take("1.1.1.1", "zz") {
		t.Fatal("a right password must give its attempts back")
	}
}

func TestThrottleStaysBounded(t *testing.T) {
	th := newThrottle()
	for i := range throttleMax + 100 {
		th.take(string(rune(i+0x4e00)), "x")
	}
	if len(th.tries) > throttleMax+1 {
		t.Fatalf("%d counters", len(th.tries))
	}
}

func TestClientAddr(t *testing.T) {
	for _, c := range []struct{ remote, forwarded, want string }{
		{"203.0.113.5:1", "", "203.0.113.5"},
		{"203.0.113.5:1", "9.9.9.9", "203.0.113.5"}, // not our proxy: its header is a claim
		{"127.0.0.1:1", "198.51.100.7", "198.51.100.7"},
		{"172.18.0.4:1", "9.9.9.9, 198.51.100.7, 172.18.0.1", "198.51.100.7"}, // 9.9.9.9 is forged
		{"127.0.0.1:1", "garbage", "127.0.0.1"},
		{"127.0.0.1:1", "::ffff:198.51.100.7", "::ffff:198.51.100.7"},
		{"127.0.0.1:1", "2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"},
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = c.remote
		if c.forwarded != "" {
			r.Header.Set("X-Forwarded-For", c.forwarded)
		}
		if got := clientAddr(r); got != c.want {
			t.Errorf("%s via %q: got %s, want %s", c.remote, c.forwarded, got, c.want)
		}
	}
}

func TestLoginThrottled(t *testing.T) {
	srv, c := authServer(t)
	do(t, c, "POST", srv.URL+"/api/v1/auth/register", `{"username":"hanya","password":"correct horse"}`)
	try := func(from, password string) int {
		req, _ := http.NewRequest("POST", srv.URL+"/api/v1/auth/login", strings.NewReader(`{"username":"hanya","password":"`+password+`"}`))
		req.Header.Set("X-Forwarded-For", from)
		resp, err := c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	for range loginTries {
		if st := try("198.51.100.7", "wrong"); st != http.StatusUnauthorized {
			t.Fatalf("status %d", st)
		}
	}
	if st := try("198.51.100.7", "correct horse"); st != http.StatusTooManyRequests {
		t.Fatalf("guesser got %d", st)
	}
	if st := try("203.0.113.5", "correct horse"); st != http.StatusOK {
		t.Fatalf("the owner got %d", st)
	}
}
