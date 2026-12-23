package httpapi

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

const (
	loginTries       = 10 // per address and name…
	loginClientTries = 50 // …and per address over all names
	loginWindow      = 5 * time.Minute
	throttleMax      = 20_000 // counters kept
)

// throttle slows password guessing. Attempts are counted per client address, so a stranger who
// guesses at somebody's name locks out only themselves, never the owner.
type throttle struct {
	mu    sync.Mutex
	now   func() time.Time
	tries map[string]*tries
}

type tries struct {
	n     int
	since time.Time
}

func newThrottle() *throttle { return &throttle{now: time.Now, tries: map[string]*tries{}} }

// take counts an attempt before the password is checked, so that parallel requests cannot all
// slip under the limit. It reports whether the attempt may go ahead.
func (t *throttle) take(client, name string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	all, one := t.get(client), t.get(client+" "+strings.ToLower(name))
	// an address of our own network is a proxy that did not say whom it speaks for: every player
	// may be behind it, so only the count per name holds there
	if all.n >= loginClientTries && !internal(client) || one.n >= loginTries {
		return false
	}
	all.n++
	one.n++
	return true
}

// succeed forgets the attempts: the password was right.
func (t *throttle) succeed(client, name string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	key := client + " " + strings.ToLower(name)
	if one := t.tries[key]; one != nil {
		if all := t.tries[client]; all != nil {
			all.n = max(0, all.n-one.n)
		}
		delete(t.tries, key)
	}
}

func (t *throttle) get(key string) *tries {
	now := t.now()
	if c := t.tries[key]; c != nil && now.Sub(c.since) < loginWindow {
		return c
	}
	if len(t.tries) >= throttleMax {
		for k, c := range t.tries {
			if now.Sub(c.since) >= loginWindow {
				delete(t.tries, k)
			}
		}
		// still full: drop some, whichever; a batch, so that a flood does not sweep on every request
		for k := range t.tries {
			if len(t.tries) <= throttleMax*3/4 {
				break
			}
			delete(t.tries, k)
		}
	}
	c := &tries{since: now}
	t.tries[key] = c
	return c
}

// clientAddr is the address a request came from. X-Forwarded-For is believed only from a proxy in
// our own network (the web app, a reverse proxy), and there only up to the first outside address
// from the right: anything further left is the client's own claim.
func clientAddr(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	var hops []string
	if internal(host) {
		hops = strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	}
	for i := len(hops) - 1; i >= 0; i-- {
		hop := strings.TrimSpace(hops[i])
		if _, err := netip.ParseAddr(hop); err != nil {
			break
		}
		host = hop
		if !internal(hop) {
			break
		}
	}
	if a, err := netip.ParseAddr(host); err == nil && a.Unmap().Is6() && !internal(host) {
		if net, err := a.WithZone("").Prefix(64); err == nil { // one subscriber owns a whole /64
			return net.String()
		}
	}
	return host
}

func internal(addr string) bool {
	a, err := netip.ParseAddr(addr)
	return err == nil && (a.Unmap().IsLoopback() || a.Unmap().IsPrivate())
}
