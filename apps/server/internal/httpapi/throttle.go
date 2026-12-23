package httpapi

import (
	"strings"
	"sync"
	"time"
)

const (
	loginFailures = 10 // wrong passwords for one name…
	loginWindow   = 5 * time.Minute
	throttleMax   = 10_000 // names remembered before old ones are swept
)

// throttle slows password guessing: after loginFailures wrong passwords for a name, further
// attempts are refused until the window since the first of them has passed.
// Kept by name, not by address: every request arrives from the web app's proxy.
type throttle struct {
	mu    sync.Mutex
	now   func() time.Time
	fails map[string]*failures
}

type failures struct {
	n     int
	since time.Time
}

func newThrottle() *throttle { return &throttle{now: time.Now, fails: map[string]*failures{}} }

func (t *throttle) blocked(name string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	f := t.fails[strings.ToLower(name)]
	return f != nil && f.n >= loginFailures && t.now().Sub(f.since) < loginWindow
}

func (t *throttle) fail(name string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	now, key := t.now(), strings.ToLower(name)
	if len(t.fails) >= throttleMax {
		for k, f := range t.fails {
			if now.Sub(f.since) >= loginWindow {
				delete(t.fails, k)
			}
		}
	}
	f := t.fails[key]
	if f == nil || now.Sub(f.since) >= loginWindow {
		if f == nil && len(t.fails) >= throttleMax {
			return // under a flood of made-up names, memory stays bounded
		}
		f = &failures{since: now}
		t.fails[key] = f
	}
	f.n++
}

func (t *throttle) reset(name string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.fails, strings.ToLower(name))
}
