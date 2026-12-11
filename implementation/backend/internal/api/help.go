package api

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"quizzability-backend/internal/help"
)

// HelpConfig controls preview/pilot activation of Sustainability Quiz Help.
type HelpConfig struct {
	Enabled        bool
	PilotCompanyID string
}

type helpRateLimiter struct {
	mu      sync.Mutex
	buckets map[string][]time.Time
	limit   int
	window  time.Duration
}

func newHelpRateLimiter(limit int, window time.Duration) *helpRateLimiter {
	return &helpRateLimiter{
		buckets: make(map[string][]time.Time),
		limit:   limit,
		window:  window,
	}
}

func (rl *helpRateLimiter) Allow(userID string, now time.Time) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	cutoff := now.Add(-rl.window)
	// Periodically prune idle keys to prevent unbounded map growth
	if len(rl.buckets) > 256 {
		for k, entries := range rl.buckets {
			if len(entries) == 0 || !entries[len(entries)-1].After(cutoff) {
				delete(rl.buckets, k)
			}
		}
	}

	prev := rl.buckets[userID]
	kept := prev[:0]
	for _, ts := range prev {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= rl.limit {
		rl.buckets[userID] = kept
		return false
	}
	rl.buckets[userID] = append(kept, now)
	return true
}

// dbRulesReader adapts the server's live scoring config and fixed sharing rule to help.RulesReader.
type dbRulesReader struct {
	server *Server
}

func (r dbRulesReader) GetQuizRules(ctx context.Context) (help.ProductRulesSnapshot, error) {
	cfg, err := r.server.loadScoringConfig(ctx)
	if err != nil {
		return help.ProductRulesSnapshot{}, err
	}
	return help.ProductRulesSnapshot{
		PassingThreshold: cfg.PassingThreshold,
		MidBandThreshold: cfg.MidBandThreshold,
		TopBandThreshold: cfg.TopBandThreshold,
		PassPoints:       cfg.PassPoints,
		MidPoints:        cfg.MidPoints,
		TopPoints:        cfg.TopPoints,
		ShareThreshold:   ShareThreshold,
	}, nil
}

// ResolvedHelpLink is the wire DTO returned to the React client.
type ResolvedHelpLink struct {
	Label    string `json:"label"`
	To       string `json:"to,omitempty"`
	URL      string `json:"url,omitempty"`
	Domain   string `json:"domain,omitempty"`
	External bool   `json:"external,omitempty"`
}

// HelpChatResponse is the wire DTO returned by POST /api/help/chat.
type HelpChatResponse struct {
	Status      string             `json:"status"`
	Intent      string             `json:"intent,omitempty"`
	Goal        int                `json:"goal,omitempty"`
	Text        string             `json:"text"`
	Links       []ResolvedHelpLink `json:"links,omitempty"`
	Suggestions []string           `json:"suggestions,omitempty"`
}

func (s *Server) isHelpEnabledForUser(u *AuthUser) bool {
	if !s.helpCfg.Enabled || s.helpAgent == nil || u == nil {
		return false
	}
	pilotCo := strings.TrimSpace(s.helpCfg.PilotCompanyID)
	if pilotCo == "" || u.CompanyID != pilotCo {
		return false
	}
	return true
}

func (s *Server) handleArticles(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"version":    help.CorpusVersion,
		"categories": help.CuratedArticleCategories(),
		"articles":   help.CuratedArticles(),
	})
}

func (s *Server) handleHelpChat(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	if !s.isHelpEnabledForUser(u) {
		writeError(w, http.StatusNotFound, "help assistant is not enabled")
		return
	}

	if s.helpLimiter != nil && !s.helpLimiter.Allow(u.ID, time.Now().UTC()) {
		writeError(w, http.StatusTooManyRequests, "too many help requests; please wait a moment")
		return
	}

	var body struct {
		Message        string      `json:"message"`
		Screen         help.Screen `json:"screen"`
		Goal           int         `json:"goal"`
		Language       string      `json:"language"`
		PreviousIntent string      `json:"previousIntent"`
		PreviousGoal   int         `json:"previousGoal"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid help request body")
		return
	}

	msg := strings.TrimSpace(body.Message)
	if msg == "" || len([]rune(msg)) > help.MaxMessageLength {
		writeError(w, http.StatusBadRequest, "message must be between 1 and 500 characters")
		return
	}
	if !help.IsAllowedScreen(body.Screen) {
		writeError(w, http.StatusBadRequest, "help assistant is not available on this screen")
		return
	}
	if body.Goal < 0 || body.Goal > 17 {
		writeError(w, http.StatusBadRequest, "goal must be between 1 and 17")
		return
	}
	if body.Language != "" && !help.IsSupportedLanguage(body.Language) {
		writeError(w, http.StatusBadRequest, "unsupported language")
		return
	}
	if body.PreviousGoal < 0 || body.PreviousGoal > 17 {
		body.PreviousGoal = 0
	}

	started := time.Now()
	reply := s.helpAgent.Reply(r.Context(), help.ReplyRequest{
		Message:        msg,
		Screen:         body.Screen,
		Goal:           body.Goal,
		Language:       body.Language,
		PreviousIntent: body.PreviousIntent,
		PreviousGoal:   body.PreviousGoal,
	})
	// Log category and timing only — never raw user text or transcripts
	log.Printf("[help] screen=%s status=%s category=%s duration_ms=%d", body.Screen, reply.Status, reply.Category, time.Since(started).Milliseconds())

	resolvedLinks := resolveHelpLinks(reply.Links, u.Role == "admin")
	writeJSON(w, http.StatusOK, HelpChatResponse{
		Status:      reply.Status,
		Intent:      reply.Intent,
		Goal:        reply.Goal,
		Text:        reply.Text,
		Links:       resolvedLinks,
		Suggestions: reply.Suggestions,
	})
}

func resolveHelpLinks(raw []help.ReplyLink, isAdmin bool) []ResolvedHelpLink {
	if len(raw) == 0 {
		return nil
	}
	allowedExternal := make(map[string]help.ArticleResource)
	for _, art := range help.CuratedArticles() {
		allowedExternal[art.URL] = art
	}

	out := make([]ResolvedHelpLink, 0, len(raw))
	for _, link := range raw {
		if link.ExternalURL != "" {
			if art, ok := allowedExternal[link.ExternalURL]; ok {
				out = append(out, ResolvedHelpLink{
					Label:    art.Title,
					URL:      art.URL,
					Domain:   art.Domain,
					External: true,
				})
			}
			continue
		}
		route, ok := resolveDestinationRoute(link.DestinationKey, isAdmin)
		if !ok {
			continue
		}
		out = append(out, ResolvedHelpLink{
			Label: link.Label,
			To:    route,
		})
	}
	return out
}

func resolveDestinationRoute(key help.DestinationKey, isAdmin bool) (string, bool) {
	switch key {
	case help.DestQuizzes:
		return "/quizzes", true
	case help.DestStarterQuiz:
		return "/quizzes/starter", true
	case help.DestPastResults:
		return "/past-results", true
	case help.DestArticles:
		return "/articles", true
	case help.DestQuizBuilder:
		if !isAdmin {
			return "", false
		}
		return "/builder", true
	case help.DestManageUsers:
		if !isAdmin {
			return "", false
		}
		return "/users", true
	default:
		return "", false
	}
}
