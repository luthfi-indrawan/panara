package middleware

import (
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/panara/backend/internal/response"
)

type bucket struct {
	count int
	reset time.Time
}
type Limiter struct {
	mu      sync.Mutex
	entries map[string]bucket
}

func NewLimiter() *Limiter { return &Limiter{entries: make(map[string]bucket)} }
func (l *Limiter) Allow(key string, max int, window time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if len(l.entries) > 10000 {
		for existing, value := range l.entries {
			if !value.reset.After(now) {
				delete(l.entries, existing)
			}
		}
	}
	b, ok := l.entries[key]
	if !ok || !b.reset.After(now) {
		l.entries[key] = bucket{count: 1, reset: now.Add(window)}
		return true
	}
	if b.count >= max {
		return false
	}
	b.count++
	l.entries[key] = b
	return true
}
func ClientIP(c *gin.Context) string {
	host, _, err := net.SplitHostPort(c.Request.RemoteAddr)
	if err == nil {
		return host
	}
	return c.ClientIP()
}
func (l *Limiter) Middleware(max int, window time.Duration, keyFn func(*gin.Context) string) gin.HandlerFunc {
	return func(c *gin.Context) {
		key := keyFn(c)
		if !l.Allow(key, max, window) {
			response.Error(c, http.StatusTooManyRequests, "Terlalu banyak permintaan", "RATE_LIMIT_EXCEEDED: Silakan coba kembali setelah beberapa saat")
			return
		}
		c.Next()
	}
}

func (l *Limiter) Check(key string, max int, window time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if len(l.entries) > 10000 {
		for existing, value := range l.entries {
			if !value.reset.After(now) {
				delete(l.entries, existing)
			}
		}
	}
	b, ok := l.entries[key]
	if !ok || !b.reset.After(now) {
		return true
	}
	return b.count < max
}

func (l *Limiter) Increment(key string, window time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if len(l.entries) > 10000 {
		for existing, value := range l.entries {
			if !value.reset.After(now) {
				delete(l.entries, existing)
			}
		}
	}
	b, ok := l.entries[key]
	if !ok || !b.reset.After(now) {
		l.entries[key] = bucket{count: 1, reset: now.Add(window)}
	} else {
		b.count++
		l.entries[key] = b
	}
}

func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.entries, key)
}
