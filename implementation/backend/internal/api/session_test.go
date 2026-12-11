package api

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSessionCookie(t *testing.T) {
	r := httptest.NewRequest("GET", "https://example.invalid/api/bootstrap", nil)
	w := httptest.NewRecorder()
	raw := newToken()
	writeSessionCookie(w, r, raw, 0)
	cookie := w.Result().Cookies()[0]
	if !cookie.Secure || !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || cookie.Path != "/api" || cookie.MaxAge != 0 {
		t.Fatal("unsafe session cookie")
	}
	r.AddCookie(cookie)
	if sessionDigest(r) != digest(raw) || len(sessionDigest(r)) != 64 {
		t.Fatal("session lookup must use a SHA-256 digest")
	}
}

func TestCrossOriginWrites(t *testing.T) {
	s := NewServer(nil)
	t.Setenv("CORS_ALLOWED_ORIGINS", "")
	r := httptest.NewRequest("POST", "/api/auth/logout", nil)
	r.Header.Set("Origin", "https://untrusted.invalid")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != http.StatusForbidden || w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("untrusted form submission allowed")
	}
	r.Header.Set("X-Quiz-Request", "1")
	r.Header.Del("Origin")
	w = httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != http.StatusOK || w.Result().Cookies()[0].MaxAge != -1 {
		t.Fatal("logout must clear the session cookie")
	}
}
