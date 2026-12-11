package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
	"golang.org/x/sync/errgroup"

	"quizzability-backend/internal/help"
	"quizzability-backend/internal/scoring"
)

// ShareThreshold is a fixed, server-owned product rule (90% exact score inclusive),
// independent of configurable leaderboard point bands.
const ShareThreshold = 90

type ServerConfig struct {
	DemoRoleSwitchEnabled bool
	DemoAdminEmail        string
	Help                  HelpConfig
	HelpAgent             *help.Agent
}

type Server struct {
	pool                  *pgxpool.Pool
	mux                   *http.ServeMux
	demoRoleSwitchEnabled bool
	demoAdminEmail        string
	helpCfg               HelpConfig
	helpAgent             *help.Agent
	helpLimiter           *helpRateLimiter
	authLimiter           *helpRateLimiter
}

func NewServer(pool *pgxpool.Pool) *Server {
	return NewServerWithConfig(pool, ServerConfig{})
}

func NewServerWithConfig(pool *pgxpool.Pool, cfg ServerConfig) *Server {
	demoEmail := strings.TrimSpace(strings.ToLower(cfg.DemoAdminEmail))
	s := &Server{
		pool:                  pool,
		mux:                   http.NewServeMux(),
		demoRoleSwitchEnabled: cfg.DemoRoleSwitchEnabled,
		demoAdminEmail:        demoEmail,
		helpCfg:               cfg.Help,
		helpAgent:             cfg.HelpAgent,
		helpLimiter:           newHelpRateLimiter(10, time.Minute),
		authLimiter:           newHelpRateLimiter(20, time.Minute),
	}
	if s.helpAgent == nil {
		corpus := help.NewStaticCorpus()
		s.helpAgent = help.NewAgent(help.Toolset{
			Search:    corpus,
			Rules:     dbRulesReader{server: s},
			Resources: corpus,
		}, &help.FakeModel{})
	}
	s.routes()
	return s
}

// RulesReader returns a read-only adapter to live scoring settings and the fixed sharing rule.
func (s *Server) RulesReader() help.RulesReader {
	return dbRulesReader{server: s}
}

// SetHelpAgent attaches a constructed help agent (typically wired from main.go).
func (s *Server) SetHelpAgent(agent *help.Agent) {
	s.helpAgent = agent
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Defensive security headers
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")

	w.Header().Set("Cache-Control", "no-store")
	origin := r.Header.Get("Origin")
	if origin != "" {
		w.Header().Add("Vary", "Origin")
		for _, allowed := range strings.Split(os.Getenv("CORS_ALLOWED_ORIGINS"), ",") {
			if origin != "null" && origin != "*" && origin == strings.TrimSpace(allowed) {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Quiz-Request")
				break
			}
		}
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	// Cross-origin scripts need an approved CORS preflight to set this header.
	if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-Quiz-Request") != "1" {
		writeError(w, http.StatusForbidden, "missing request header")
		return
	}
	// Cap JSON request bodies at 1 MB
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	s.mux.ServeHTTP(w, r)
}

func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err != nil || host == "" {
		return strings.TrimSpace(r.RemoteAddr)
	}
	return host
}

func (s *Server) routes() {
	s.mux.HandleFunc("GET /api/health", s.handleHealth)

	// Auth
	s.mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	s.mux.HandleFunc("POST /api/auth/register", s.handleRegister)
	s.mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	s.mux.HandleFunc("GET /api/auth/me", s.requireAuth(s.handleMe))
	s.mux.HandleFunc("POST /api/auth/switch-role", s.requireAuth(s.handleSwitchRole))

	// Bootstrap (all app state in one authenticated round-trip)
	s.mux.HandleFunc("GET /api/bootstrap", s.requireAuth(s.handleBootstrap))

	// Live Presence Heartbeat
	s.mux.HandleFunc("POST /api/presence/heartbeat", s.requireAuth(s.handlePresenceHeartbeat))
	s.mux.HandleFunc("POST /api/presence/leave", s.requireAuth(s.handlePresenceLeave))

	// Account
	s.mux.HandleFunc("PUT /api/account/profile", s.requireAuth(s.handleUpdateProfile))
	s.mux.HandleFunc("PUT /api/account/password", s.requireAuth(s.handleUpdatePassword))

	// Drafts & Attempts
	s.mux.HandleFunc("PUT /api/drafts/{quizId}", s.requireAuth(s.handleSaveDraft))
	s.mux.HandleFunc("DELETE /api/drafts/{quizId}", s.requireAuth(s.handleClearDraft))
	s.mux.HandleFunc("POST /api/attempts", s.requireAuth(s.handleSubmitAttempt))
	s.mux.HandleFunc("GET /api/attempts/{attemptId}", s.requireAuth(s.handleGetAttempt))

	// Curated Articles & Sustainability Quiz Help Pilot
	s.mux.HandleFunc("GET /api/articles", s.requireAuth(s.handleArticles))
	s.mux.HandleFunc("POST /api/help/chat", s.requireAuth(s.handleHelpChat))

	// Admin: Quiz Builder & Users
	s.mux.HandleFunc("GET /api/builder/question-bank", s.requireAdmin(s.handleGetQuestionBank))
	s.mux.HandleFunc("GET /api/builder/quizzes/{quizId}", s.requireAdmin(s.handleGetBuilderQuiz))
	s.mux.HandleFunc("POST /api/builder/quizzes", s.requireAdmin(s.handleSaveCustomQuiz))
	s.mux.HandleFunc("PUT /api/builder/quizzes/{quizId}", s.requireAdmin(s.handleSaveCustomQuiz))
	s.mux.HandleFunc("DELETE /api/builder/quizzes/{quizId}", s.requireAdmin(s.handleDeleteCustomQuiz))
	s.mux.HandleFunc("POST /api/users", s.requireAdmin(s.handleAddUser))
}

// ---------- Models matching frontend src/types/api.ts ----------

type AuthUser struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Initials     string `json:"initials"`
	Email        string `json:"email"`
	Phone        string `json:"phone"`
	Organisation string `json:"organisation"`
	Website      string `json:"website"`
	CompanyID    string `json:"companyId"`
	Cohort       string `json:"cohort"`
	Role         string `json:"role"`
}

// LearnerQuizQuestion structurally omits correctIndex, explanation, sourceExcerpt, sourceTitle, and sourceUrl.
type LearnerQuizQuestion struct {
	ID          string   `json:"id"`
	Area        string   `json:"area"`
	SdgNum      int      `json:"sdgNum"`
	Prompt      string   `json:"prompt"`
	Options     []string `json:"options"`
	InfoExcerpt string   `json:"infoExcerpt,omitempty"`
}

// canonicalQuestion is strictly server-side (used for grading and trusted editorial code).
type canonicalQuestion struct {
	ID             string
	Area           string
	SdgNum         int
	Prompt         string
	Options        []string
	CorrectIndex   int
	InfoExcerpt    string
	Explanation    string
	SourceExcerpt  string
	SourceTitle    string
	SourceURL      string
	BankQuestionID string
}

// BankQuestionDTO is a key-free question bank entry served to authorized editors.
type BankQuestionDTO struct {
	ID          string   `json:"id"`
	SdgNum      int      `json:"sdgNum"`
	SdgLabel    string   `json:"sdgLabel"`
	Area        string   `json:"area"`
	Prompt      string   `json:"prompt"`
	Options     []string `json:"options"`
	InfoExcerpt string   `json:"infoExcerpt,omitempty"`
}

// BuilderQuizQuestionDTO represents an existing question on a custom quiz being edited.
type BuilderQuizQuestionDTO struct {
	ID             string   `json:"id"`
	BankQuestionID string   `json:"bankQuestionId,omitempty"`
	IsLegacy       bool     `json:"isLegacy"`
	SdgNum         int      `json:"sdgNum"`
	Area           string   `json:"area"`
	Prompt         string   `json:"prompt"`
	Options        []string `json:"options"`
	InfoExcerpt    string   `json:"infoExcerpt,omitempty"`
}

type QuizDefinition struct {
	ID               string                `json:"id"`
	Code             string                `json:"code"`
	SdgNum           *int                  `json:"sdgNum,omitempty"`
	Kind             string                `json:"kind"`
	Title            string                `json:"title"`
	ShortTitle       string                `json:"shortTitle"`
	QuestionCount    int                   `json:"questionCount"`
	OverviewPrompt   string                `json:"overviewPrompt"`
	ImageURL         string                `json:"imageUrl,omitempty"`
	FallbackLabel    string                `json:"fallbackLabel"`
	Takeaway         string                `json:"takeaway,omitempty"`
	Questions        []LearnerQuizQuestion `json:"questions"`
	Version          int                   `json:"version"`
	UpdatedAt        string                `json:"updatedAt,omitempty"`
	CompletionsLabel string                `json:"completionsLabel,omitempty"`
}

type QuizDraft struct {
	QuizID       string         `json:"quizId"`
	Answers      map[string]int `json:"answers"`
	CurrentIndex int            `json:"currentIndex"`
	QuizVersion  int            `json:"quizVersion"`
	Incompatible bool           `json:"incompatible,omitempty"`
	UpdatedAt    string         `json:"updatedAt"`
}

type RecordedAnswer struct {
	QuestionID    string `json:"questionId"`
	Prompt        string `json:"prompt"`
	Area          string `json:"area"`
	SelectedIndex int    `json:"selectedIndex"`
	SelectedText  string `json:"selectedText"`
	CorrectIndex  int    `json:"correctIndex"`
	CorrectText   string `json:"correctText"`
	IsCorrect     bool   `json:"isCorrect"`
	Explanation   string `json:"explanation,omitempty"`
	SourceExcerpt string `json:"sourceExcerpt,omitempty"`
	SourceTitle   string `json:"sourceTitle,omitempty"`
	SourceURL     string `json:"sourceUrl,omitempty"`
}

// QuizAttemptSummary is returned in /api/bootstrap without recorded answer snapshots.
type QuizAttemptSummary struct {
	ID           string `json:"id"`
	QuizID       string `json:"quizId"`
	QuizTitle    string `json:"quizTitle"`
	SdgNum       *int   `json:"sdgNum,omitempty"`
	QuizVersion  int    `json:"quizVersion"`
	SubmittedAt  string `json:"submittedAt"`
	CorrectCount int    `json:"correctCount"`
	ScoredTotal  int    `json:"scoredTotal"`
	Percentage   int    `json:"percentage"`
	IsPerfect    bool   `json:"isPerfect"`
}

type QuizAttempt struct {
	ID           string           `json:"id"`
	QuizID       string           `json:"quizId"`
	QuizTitle    string           `json:"quizTitle"`
	SdgNum       *int             `json:"sdgNum,omitempty"`
	QuizVersion  int              `json:"quizVersion"`
	SubmittedAt  string           `json:"submittedAt"`
	CorrectCount int              `json:"correctCount"`
	ScoredTotal  int              `json:"scoredTotal"`
	Percentage   int              `json:"percentage"`
	IsPerfect    bool             `json:"isPerfect"`
	Answers      []RecordedAnswer `json:"answers"`
}

type PresenceMember struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Initials       string  `json:"initials"`
	CompanyID      string  `json:"companyId"`
	StatusText     string  `json:"statusText"`
	ActiveQuizID   *string `json:"activeQuizId,omitempty"`
	ActiveQuizStep *string `json:"activeQuizStep,omitempty"`
	IsDemo         bool    `json:"isDemo,omitempty"`
}

type CohortMember struct {
	ID                 string          `json:"id"`
	Name               string          `json:"name"`
	Initials           string          `json:"initials"`
	Email              string          `json:"email"`
	Cohort             string          `json:"cohort"`
	CompanyID          string          `json:"companyId"`
	BestSdgPercentages map[int]float64 `json:"bestSdgPercentages"`
}

// ---------- Helpers & Auth Middleware ----------

type ctxKey string

const userCtxKey ctxKey = "auth_user"

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func newToken() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func computeInitials(name string) string {
	parts := strings.Fields(name)
	if len(parts) == 0 {
		return "QU"
	}
	res := ""
	for i := 0; i < len(parts) && i < 2; i++ {
		runes := []rune(parts[i])
		if len(runes) > 0 {
			res += strings.ToUpper(string(runes[0]))
		}
	}
	return res
}

const sessionCookie = "quiz_session"

func digest(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func sessionDigest(r *http.Request) string {
	c, err := r.Cookie(sessionCookie)
	if err != nil || len(c.Value) != 48 {
		return ""
	}
	return digest(c.Value)
}

func writeSessionCookie(w http.ResponseWriter, r *http.Request, token string, maxAge int) {
	host, _, _ := net.SplitHostPort(r.Host)
	local := host == "localhost" || host == "127.0.0.1" || host == "::1"
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: token, Path: "/api", MaxAge: maxAge,
		HttpOnly: true, Secure: r.TLS != nil || !local, SameSite: http.SameSiteStrictMode})
}

func (s *Server) startSession(w http.ResponseWriter, r *http.Request, u AuthUser, remember bool, status int) {
	token := newToken()
	lifetime := 12 * time.Hour
	maxAge := 0
	if remember {
		lifetime = 7 * 24 * time.Hour
		maxAge = int(lifetime.Seconds())
	}
	if _, err := s.pool.Exec(r.Context(), "INSERT INTO sessions (token,user_id,expires_at) VALUES ($1,$2,$3)", digest(token), u.ID, time.Now().Add(lifetime)); err != nil {
		writeError(w, http.StatusInternalServerError, "could not create session")
		return
	}
	writeSessionCookie(w, r, token, maxAge)
	writeJSON(w, status, map[string]any{"user": u})
}

func (s *Server) getUserFromRequest(r *http.Request) (*AuthUser, error) {
	token := sessionDigest(r)
	if token == "" {
		return nil, pgx.ErrNoRows
	}

	var u AuthUser
	err := s.pool.QueryRow(r.Context(), `
		SELECT u.id, u.name, u.initials, u.email, u.phone, u.organisation, u.website, u.company_id, u.cohort, u.role
		FROM sessions s
		JOIN users u ON u.id = s.user_id
		WHERE s.token = $1 AND s.expires_at > NOW()
	`, token).Scan(&u.ID, &u.Name, &u.Initials, &u.Email, &u.Phone, &u.Organisation, &u.Website, &u.CompanyID, &u.Cohort, &u.Role)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Server) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, err := s.getUserFromRequest(r)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		ctx := context.WithValue(r.Context(), userCtxKey, u)
		next(w, r.WithContext(ctx))
	}
}

func (s *Server) requireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return s.requireAuth(func(w http.ResponseWriter, r *http.Request) {
		u := r.Context().Value(userCtxKey).(*AuthUser)
		if u.Role != "admin" {
			writeError(w, http.StatusForbidden, "admin access required")
			return
		}
		next(w, r)
	})
}

// ---------- Handlers ----------

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if err := s.pool.Ping(ctx); err != nil {
		writeError(w, http.StatusServiceUnavailable, "database unavailable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "database": "postgresql"})
}

func (s *Server) canSwitchDemoRole(u *AuthUser) bool {
	if !s.demoRoleSwitchEnabled || s.demoAdminEmail == "" || u == nil {
		return false
	}
	// Bind demo role switching to immutable user ID AND configured demo email
	return u.ID == "u-self" && strings.EqualFold(strings.TrimSpace(u.Email), s.demoAdminEmail)
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	if s.authLimiter != nil && !s.authLimiter.Allow("login:"+clientIP(r), time.Now().UTC()) {
		writeError(w, http.StatusTooManyRequests, "too many sign-in attempts; please wait a moment")
		return
	}
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Role     string `json:"role"`
		Remember bool   `json:"remember"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	email := strings.TrimSpace(strings.ToLower(body.Email))
	if email == "" || body.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password are required")
		return
	}

	var u AuthUser
	var pwHash string
	err := s.pool.QueryRow(r.Context(), `
		SELECT id, name, initials, email, password_hash, phone, organisation, website, company_id, cohort, role
		FROM users WHERE LOWER(email) = $1
	`, email).Scan(&u.ID, &u.Name, &u.Initials, &u.Email, &pwHash, &u.Phone, &u.Organisation, &u.Website, &u.CompanyID, &u.Cohort, &u.Role)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "incorrect email or password")
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(pwHash), []byte(body.Password)); err != nil {
		writeError(w, http.StatusUnauthorized, "incorrect email or password")
		return
	}

	// Only allow role override when demo role switching is explicitly enabled for the configured demo account
	if s.canSwitchDemoRole(&u) && (body.Role == "admin" || body.Role == "learner") && body.Role != u.Role {
		u.Role = body.Role
		_, _ = s.pool.Exec(r.Context(), `UPDATE users SET role = $1 WHERE id = $2`, u.Role, u.ID)
	}

	s.startSession(w, r, u, body.Remember, http.StatusOK)
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	if s.authLimiter != nil && !s.authLimiter.Allow("register:"+clientIP(r), time.Now().UTC()) {
		writeError(w, http.StatusTooManyRequests, "too many registration attempts; please wait a moment")
		return
	}
	var body struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	name := strings.TrimSpace(body.Name)
	email := strings.TrimSpace(strings.ToLower(body.Email))
	if name == "" || !strings.Contains(email, "@") || len(body.Password) < 8 {
		writeError(w, http.StatusBadRequest, "valid name, email, and 8+ character password required")
		return
	}

	pwHash, err := bcrypt.GenerateFromPassword([]byte(body.Password), bcrypt.DefaultCost)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	id := fmt.Sprintf("u-%d-%s", time.Now().UnixMilli(), newToken()[:6])
	initials := computeInitials(name)
	// Self-registered accounts start in an isolated personal tenant (never auto-joined into existing companies)
	u := AuthUser{
		ID:           id,
		Name:         name,
		Initials:     initials,
		Email:        email,
		Organisation: "Personal Workspace",
		CompanyID:    "co-personal-" + id,
		Cohort:       "Personal",
		Role:         "learner",
	}

	_, err = s.pool.Exec(r.Context(), `
		INSERT INTO users (id, name, initials, email, password_hash, organisation, company_id, cohort, role)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
	`, u.ID, u.Name, u.Initials, u.Email, string(pwHash), u.Organisation, u.CompanyID, u.Cohort, u.Role)
	if err != nil {
		writeError(w, http.StatusConflict, "an account with this email already exists")
		return
	}

	s.startSession(w, r, u, false, http.StatusCreated)
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	writeSessionCookie(w, r, "", -1)
	if token := sessionDigest(r); token != "" {
		if _, err := s.pool.Exec(r.Context(), "DELETE FROM sessions WHERE token=$1", token); err != nil {
			writeError(w, http.StatusInternalServerError, "could not revoke session")
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) handleSwitchRole(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	if !s.canSwitchDemoRole(u) {
		writeError(w, http.StatusForbidden, "role switching is disabled")
		return
	}
	var body struct {
		Role string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Role != "admin" && body.Role != "learner") {
		writeError(w, http.StatusBadRequest, "role must be admin or learner")
		return
	}
	if _, err := s.pool.Exec(r.Context(), `UPDATE users SET role = $1 WHERE id = $2`, body.Role, u.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to switch role")
		return
	}
	u.Role = body.Role
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) handleUpdateProfile(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	var body struct {
		Name         string `json:"name"`
		Email        string `json:"email"`
		Phone        string `json:"phone"`
		Organisation string `json:"organisation"`
		Website      string `json:"website"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid payload")
		return
	}
	name := strings.TrimSpace(body.Name)
	email := strings.ToLower(strings.TrimSpace(body.Email))
	if name == "" || !strings.Contains(email, "@") {
		writeError(w, http.StatusBadRequest, "name and valid email are required")
		return
	}
	initials := computeInitials(name)
	_, err := s.pool.Exec(r.Context(), `
		UPDATE users SET name=$1, initials=$2, email=$3, phone=$4, organisation=$5, website=$6 WHERE id=$7
	`, name, initials, email, strings.TrimSpace(body.Phone), strings.TrimSpace(body.Organisation), strings.TrimSpace(body.Website), u.ID)
	if err != nil {
		writeError(w, http.StatusConflict, "could not update profile (email may already be in use)")
		return
	}
	u.Name = name
	u.Initials = initials
	u.Email = email
	u.Phone = strings.TrimSpace(body.Phone)
	u.Organisation = strings.TrimSpace(body.Organisation)
	u.Website = strings.TrimSpace(body.Website)
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) handleUpdatePassword(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	if s.authLimiter != nil && !s.authLimiter.Allow("pw:"+u.ID, time.Now().UTC()) {
		writeError(w, http.StatusTooManyRequests, "too many password attempts; please wait a moment")
		return
	}
	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.NewPassword) < 8 {
		writeError(w, http.StatusBadRequest, "new password must be at least 8 characters")
		return
	}
	var currentHash string
	if err := s.pool.QueryRow(r.Context(), `SELECT password_hash FROM users WHERE id=$1`, u.ID).Scan(&currentHash); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load user")
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(currentHash), []byte(body.CurrentPassword)); err != nil {
		writeError(w, http.StatusBadRequest, "current password is incorrect")
		return
	}
	newHash, err := bcrypt.GenerateFromPassword([]byte(body.NewPassword), bcrypt.DefaultCost)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	currentToken := sessionDigest(r)
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update password")
		return
	}
	defer tx.Rollback(r.Context())

	if _, err := tx.Exec(r.Context(), `UPDATE users SET password_hash=$1 WHERE id=$2`, string(newHash), u.ID); err != nil {
		log.Print("[auth] update password failed")
		writeError(w, http.StatusInternalServerError, "failed to update password")
		return
	}
	// Revoke all other active sessions for this user
	if _, err := tx.Exec(r.Context(), `DELETE FROM sessions WHERE user_id=$1 AND token<>$2`, u.ID, currentToken); err != nil {
		log.Print("[auth] session revocation failed")
		writeError(w, http.StatusInternalServerError, "failed to update password")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update password")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleBootstrap(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)

	var (
		standardQuizzes []QuizDefinition
		customQuizzes   []QuizDefinition
		attempts        []QuizAttemptSummary
		drafts          map[string]QuizDraft
		presence        []PresenceMember
		leaderboard     []scoring.LeaderboardRow
		cohortMembers   []CohortMember
		scoringCfg      scoring.BandConfig
	)

	// Run independent PostgreSQL reads concurrently to cut bootstrap latency
	g, gctx := errgroup.WithContext(r.Context())

	g.Go(func() error {
		var err error
		standardQuizzes, customQuizzes, err = s.loadQuizzes(gctx, u.CompanyID)
		if err != nil {
			return fmt.Errorf("failed to load quizzes: %w", err)
		}
		return nil
	})
	g.Go(func() error {
		var err error
		attempts, err = s.loadUserAttempts(gctx, u.ID)
		if err != nil {
			return fmt.Errorf("failed to load attempts: %w", err)
		}
		return nil
	})
	g.Go(func() error {
		var err error
		drafts, err = s.loadUserDrafts(gctx, u.ID)
		if err != nil {
			return fmt.Errorf("failed to load drafts: %w", err)
		}
		return nil
	})
	g.Go(func() error {
		var err error
		presence, err = s.loadCompanyPresence(gctx, u.CompanyID, u.ID)
		if err != nil {
			return fmt.Errorf("failed to load presence: %w", err)
		}
		return nil
	})
	g.Go(func() error {
		var err error
		leaderboard, cohortMembers, scoringCfg, err = s.loadLeaderboardAndMembers(gctx, u.CompanyID, u.ID)
		if err != nil {
			return fmt.Errorf("failed to load leaderboard: %w", err)
		}
		return nil
	})

	if err := g.Wait(); err != nil {
		log.Print("[bootstrap] failed")
		writeError(w, http.StatusInternalServerError, "failed to load application data")
		return
	}

	// Only expose peer emails & per-SDG score breakdown to company admins
	visibleCohortMembers := []CohortMember{}
	if u.Role == "admin" {
		visibleCohortMembers = cohortMembers
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"user":                  u,
		"standardQuizzes":       standardQuizzes,
		"customQuizzes":         customQuizzes,
		"attempts":              attempts,
		"drafts":                drafts,
		"companyPresence":       presence,
		"leaderboard":           leaderboard,
		"cohortMembers":         visibleCohortMembers,
		"scoringConfig":         scoringCfg,
		"productRules":          map[string]int{"shareThreshold": ShareThreshold},
		"demoRoleSwitchEnabled": s.canSwitchDemoRole(u),
		"helpAssistantEnabled":  s.isHelpEnabledForUser(u),
	})
}

func (s *Server) handlePresenceHeartbeat(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	ctx := r.Context()

	var body struct {
		ActiveQuizID   *string `json:"activeQuizId"`
		ActiveQuizStep *string `json:"activeQuizStep"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid heartbeat payload")
		return
	}

	var activeQuizID *string
	var activeQuizStep *string
	statusText := "Online"

	if body.ActiveQuizID != nil && strings.TrimSpace(*body.ActiveQuizID) != "" {
		qid := strings.TrimSpace(*body.ActiveQuizID)
		if len(qid) > 64 {
			qid = qid[:64]
		}
		activeQuizID = &qid
		statusText = "Taking a quiz"
		if body.ActiveQuizStep != nil && strings.TrimSpace(*body.ActiveQuizStep) != "" {
			step := strings.TrimSpace(*body.ActiveQuizStep)
			if len(step) > 64 {
				step = step[:64]
			}
			activeQuizStep = &step
		}
	}

	_, err := s.pool.Exec(ctx, `
		INSERT INTO presence_sessions (user_id, name, initials, company_id, status_text, active_quiz_id, active_quiz_step, last_seen_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
		ON CONFLICT (user_id) DO UPDATE
		SET name = EXCLUDED.name,
		    initials = EXCLUDED.initials,
		    company_id = EXCLUDED.company_id,
		    status_text = EXCLUDED.status_text,
		    active_quiz_id = EXCLUDED.active_quiz_id,
		    active_quiz_step = EXCLUDED.active_quiz_step,
		    last_seen_at = NOW()
	`, u.ID, u.Name, u.Initials, u.CompanyID, statusText, activeQuizID, activeQuizStep)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to record presence")
		return
	}

	presence, err := s.loadCompanyPresence(ctx, u.CompanyID, u.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load presence")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"companyPresence": presence,
	})
}

func (s *Server) handlePresenceLeave(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	_, _ = s.pool.Exec(r.Context(), `DELETE FROM presence_sessions WHERE user_id = $1`, u.ID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

type quizEligibility struct {
	ID        string
	Kind      string
	Title     string
	SdgNum    *int
	Version   int
	CompanyID *string
}

type quizQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// checkQuizEligible enforces company visibility, custom quiz ownership, and Final quiz unlock policy.
func (s *Server) checkQuizEligible(ctx context.Context, q quizQuerier, u *AuthUser, quizID string, lockShare bool) (*quizEligibility, int, string) {
	query := `SELECT id, kind, title, sdg_num, version, company_id FROM quizzes WHERE id = $1`
	if lockShare {
		query += ` FOR SHARE`
	}
	var qe quizEligibility
	if err := q.QueryRow(ctx, query, quizID).Scan(&qe.ID, &qe.Kind, &qe.Title, &qe.SdgNum, &qe.Version, &qe.CompanyID); err != nil {
		return nil, http.StatusNotFound, "quiz not found"
	}
	if qe.CompanyID != nil && *qe.CompanyID != u.CompanyID {
		return nil, http.StatusNotFound, "quiz not found"
	}
	if qe.Kind == "final" {
		cfg, err := s.loadScoringConfig(ctx)
		if err != nil {
			return nil, http.StatusInternalServerError, "failed to check quiz eligibility"
		}
		passedSDGs, err := s.countPassedSDGs(ctx, q, u.ID, cfg.PassingThreshold)
		if err != nil {
			return nil, http.StatusInternalServerError, "failed to check quiz eligibility"
		}
		if passedSDGs < 17 {
			return nil, http.StatusForbidden, "final quiz is locked until all 17 topic quizzes are passed"
		}
	}
	return &qe, http.StatusOK, ""
}

func (s *Server) countPassedSDGs(ctx context.Context, q quizQuerier, userID string, passingThreshold int) (int, error) {
	rows, err := q.Query(ctx, `
		SELECT sdg_num, correct_count, scored_total
		FROM quiz_attempts
		WHERE user_id = $1 AND sdg_num BETWEEN 1 AND 17 AND scored_total > 0
	`, userID)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	passed := make(map[int]bool)
	for rows.Next() {
		var sdgNum, correct, total int
		if err := rows.Scan(&sdgNum, &correct, &total); err != nil {
			return 0, err
		}
		if scoring.ExactPercentage(correct, total) >= float64(passingThreshold) {
			passed[sdgNum] = true
		}
	}
	return len(passed), nil
}

func (s *Server) handleSaveDraft(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	quizID := r.PathValue("quizId")
	qe, status, errMsg := s.checkQuizEligible(r.Context(), s.pool, u, quizID, false)
	if status != http.StatusOK {
		writeError(w, status, errMsg)
		return
	}

	var body struct {
		Answers      map[string]int `json:"answers"`
		CurrentIndex int            `json:"currentIndex"`
		QuizVersion  int            `json:"quizVersion"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid draft body")
		return
	}
	if body.QuizVersion > 0 && body.QuizVersion != qe.Version {
		writeError(w, http.StatusConflict, "this quiz was updated; please restart from the latest version")
		return
	}
	if body.Answers == nil {
		body.Answers = map[string]int{}
	}

	questions, err := s.loadCanonicalQuestionsForQuiz(r.Context(), s.pool, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load quiz questions")
		return
	}
	optionCountByID := make(map[string]int, len(questions))
	for _, q := range questions {
		optionCountByID[q.ID] = len(q.Options)
	}
	for qid, sel := range body.Answers {
		optCount, ok := optionCountByID[qid]
		if !ok || sel < 0 || sel >= optCount {
			writeError(w, http.StatusBadRequest, "invalid answer selection in draft")
			return
		}
	}
	if body.CurrentIndex < 0 {
		body.CurrentIndex = 0
	}
	if len(questions) > 0 && body.CurrentIndex >= len(questions) {
		body.CurrentIndex = len(questions) - 1
	}

	ansBytes, _ := json.Marshal(body.Answers)
	now := time.Now().UTC()
	_, err = s.pool.Exec(r.Context(), `
		INSERT INTO quiz_drafts (user_id, quiz_id, answers_json, current_index, quiz_version, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (user_id, quiz_id) DO UPDATE
		SET answers_json = EXCLUDED.answers_json,
		    current_index = EXCLUDED.current_index,
		    quiz_version = EXCLUDED.quiz_version,
		    updated_at = EXCLUDED.updated_at
	`, u.ID, quizID, ansBytes, body.CurrentIndex, qe.Version, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save draft")
		return
	}
	writeJSON(w, http.StatusOK, QuizDraft{
		QuizID:       quizID,
		Answers:      body.Answers,
		CurrentIndex: body.CurrentIndex,
		QuizVersion:  qe.Version,
		UpdatedAt:    now.Format(time.RFC3339),
	})
}

func (s *Server) handleClearDraft(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	quizID := r.PathValue("quizId")
	if _, status, errMsg := s.checkQuizEligible(r.Context(), s.pool, u, quizID, false); status != http.StatusOK {
		writeError(w, status, errMsg)
		return
	}
	_, _ = s.pool.Exec(r.Context(), `DELETE FROM quiz_drafts WHERE user_id=$1 AND quiz_id=$2`, u.ID, quizID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleGetAttempt(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	attemptID := r.PathValue("attemptId")
	if strings.TrimSpace(attemptID) == "" {
		writeError(w, http.StatusNotFound, "attempt not found")
		return
	}

	var a QuizAttempt
	var ansBytes []byte
	var ts time.Time
	err := s.pool.QueryRow(r.Context(), `
		SELECT id, quiz_id, quiz_title, sdg_num, quiz_version, correct_count, scored_total, percentage, is_perfect, answers_json, submitted_at
		FROM quiz_attempts
		WHERE id = $1 AND user_id = $2
	`, attemptID, u.ID).Scan(
		&a.ID, &a.QuizID, &a.QuizTitle, &a.SdgNum, &a.QuizVersion,
		&a.CorrectCount, &a.ScoredTotal, &a.Percentage, &a.IsPerfect,
		&ansBytes, &ts,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusNotFound, "attempt not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to load attempt")
		return
	}
	a.SubmittedAt = ts.UTC().Format(time.RFC3339)
	_ = json.Unmarshal(ansBytes, &a.Answers)
	if a.Answers == nil {
		a.Answers = []RecordedAnswer{}
	}
	writeJSON(w, http.StatusOK, a)
}

func (s *Server) handleSubmitAttempt(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	ctx := r.Context()

	var body struct {
		QuizID      string         `json:"quizId"`
		QuizVersion int            `json:"quizVersion"`
		Answers     map[string]int `json:"answers"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.QuizID) == "" {
		writeError(w, http.StatusBadRequest, "quizId, quizVersion, and complete answers are required")
		return
	}
	if body.QuizVersion <= 0 {
		writeError(w, http.StatusBadRequest, "quizVersion is required")
		return
	}
	if len(body.Answers) == 0 {
		writeError(w, http.StatusBadRequest, "all quiz questions must be answered before submitting")
		return
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start submission transaction")
		return
	}
	defer tx.Rollback(ctx)

	qe, status, errMsg := s.checkQuizEligible(ctx, tx, u, body.QuizID, true)
	if status != http.StatusOK {
		writeError(w, status, errMsg)
		return
	}
	if body.QuizVersion != qe.Version {
		writeError(w, http.StatusConflict, "this quiz was updated while you were taking it; please restart the quiz")
		return
	}

	questions, err := s.loadCanonicalQuestionsForQuiz(ctx, tx, body.QuizID)
	if err != nil || len(questions) == 0 {
		writeError(w, http.StatusInternalServerError, "quiz has no questions")
		return
	}

	// Reject missing, unknown, or out-of-range answers before grading
	if len(body.Answers) != len(questions) {
		writeError(w, http.StatusBadRequest, "every question in the quiz must have exactly one selected answer")
		return
	}

	recorded := make([]RecordedAnswer, 0, len(questions))
	correctCount := 0
	for _, q := range questions {
		sel, exists := body.Answers[q.ID]
		if !exists || sel < 0 || sel >= len(q.Options) {
			writeError(w, http.StatusBadRequest, "invalid or missing answer for quiz question")
			return
		}
		corrIdx := q.CorrectIndex
		isCorrect := sel == corrIdx
		if isCorrect {
			correctCount++
		}
		selText := q.Options[sel]
		corrText := ""
		if corrIdx >= 0 && corrIdx < len(q.Options) {
			corrText = q.Options[corrIdx]
		}
		recorded = append(recorded, RecordedAnswer{
			QuestionID:    q.ID,
			Prompt:        q.Prompt,
			Area:          q.Area,
			SelectedIndex: sel,
			SelectedText:  selText,
			CorrectIndex:  corrIdx,
			CorrectText:   corrText,
			IsCorrect:     isCorrect,
			Explanation:   q.Explanation,
			SourceExcerpt: q.SourceExcerpt,
			SourceTitle:   q.SourceTitle,
			SourceURL:     q.SourceURL,
		})
	}

	scoredTotal := len(recorded)
	exactPct := scoring.ExactPercentage(correctCount, scoredTotal)
	roundedPct := int(exactPct + 0.5)
	isPerfect := scoring.IsConfirmedPerfect(correctCount, scoredTotal)
	quizTitle := qe.Title
	if qe.SdgNum != nil {
		quizTitle = fmt.Sprintf("SDG %d · %s", *qe.SdgNum, qe.Title)
	}

	attemptID := fmt.Sprintf("att-%d-%s", time.Now().UnixMilli(), newToken()[:6])
	now := time.Now().UTC()
	ansBytes, _ := json.Marshal(recorded)

	_, err = tx.Exec(ctx, `
		INSERT INTO quiz_attempts (id, user_id, quiz_id, quiz_title, sdg_num, quiz_version, correct_count, scored_total, percentage, is_perfect, answers_json, submitted_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
	`, attemptID, u.ID, body.QuizID, quizTitle, qe.SdgNum, qe.Version, correctCount, scoredTotal, roundedPct, isPerfect, ansBytes, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to store attempt")
		return
	}

	// Clear saved draft after submission and clear active quiz from live presence (keeping user online)
	if _, err := tx.Exec(ctx, `DELETE FROM quiz_drafts WHERE user_id=$1 AND quiz_id=$2`, u.ID, body.QuizID); err != nil {
		log.Print("[attempts] delete draft failed")
		writeError(w, http.StatusInternalServerError, "failed to finalize attempt")
		return
	}
	if _, err := tx.Exec(ctx, `
		UPDATE presence_sessions
		SET active_quiz_id = NULL, active_quiz_step = NULL, status_text = 'Online', last_seen_at = NOW()
		WHERE user_id = $1
	`, u.ID); err != nil {
		log.Print("[attempts] update presence failed")
		writeError(w, http.StatusInternalServerError, "failed to finalize attempt")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit attempt")
		return
	}

	leaderboard, cohortMembers, scoringCfg, err := s.loadLeaderboardAndMembers(ctx, u.CompanyID, u.ID)
	if err != nil {
		log.Print("[attempts] load leaderboard failed")
		writeError(w, http.StatusInternalServerError, "failed to load updated leaderboard")
		return
	}

	visibleCohortMembers := []CohortMember{}
	if u.Role == "admin" {
		visibleCohortMembers = cohortMembers
	}

	attempt := QuizAttempt{
		ID:           attemptID,
		QuizID:       body.QuizID,
		QuizTitle:    quizTitle,
		SdgNum:       qe.SdgNum,
		QuizVersion:  qe.Version,
		SubmittedAt:  now.Format(time.RFC3339),
		CorrectCount: correctCount,
		ScoredTotal:  scoredTotal,
		Percentage:   roundedPct,
		IsPerfect:    isPerfect,
		Answers:      recorded,
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"attempt":       attempt,
		"leaderboard":   leaderboard,
		"cohortMembers": visibleCohortMembers,
		"scoringConfig": scoringCfg,
	})
}

func (s *Server) handleGetQuestionBank(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `
		SELECT id, sdg_num, sdg_label, area, prompt, options_json, info_excerpt
		FROM question_bank
		ORDER BY sdg_num ASC, id ASC
	`)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load question bank")
		return
	}
	defer rows.Close()

	items := make([]BankQuestionDTO, 0)
	for rows.Next() {
		var item BankQuestionDTO
		var optsBytes []byte
		if err := rows.Scan(&item.ID, &item.SdgNum, &item.SdgLabel, &item.Area, &item.Prompt, &optsBytes, &item.InfoExcerpt); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to scan question bank")
			return
		}
		_ = json.Unmarshal(optsBytes, &item.Options)
		items = append(items, item)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleGetBuilderQuiz(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	quizID := r.PathValue("quizId")

	var id, title, desc string
	var version int
	err := s.pool.QueryRow(r.Context(), `
		SELECT id, title, overview_prompt, version
		FROM quizzes
		WHERE id = $1 AND kind = 'custom' AND company_id = $2
	`, quizID, u.CompanyID).Scan(&id, &title, &desc, &version)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusNotFound, "custom quiz not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to load custom quiz")
		return
	}

	rows, err := s.pool.Query(r.Context(), `
		SELECT id, bank_question_id, sdg_num, area, prompt, options_json, info_excerpt
		FROM quiz_questions
		WHERE quiz_id = $1
		ORDER BY position ASC
	`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load quiz questions")
		return
	}
	defer rows.Close()

	qs := make([]BuilderQuizQuestionDTO, 0)
	for rows.Next() {
		var q BuilderQuizQuestionDTO
		var optsBytes []byte
		if err := rows.Scan(&q.ID, &q.BankQuestionID, &q.SdgNum, &q.Area, &q.Prompt, &optsBytes, &q.InfoExcerpt); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to scan quiz questions")
			return
		}
		_ = json.Unmarshal(optsBytes, &q.Options)
		q.IsLegacy = strings.TrimSpace(q.BankQuestionID) == ""
		qs = append(qs, q)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":          id,
		"title":       title,
		"description": desc,
		"version":     version,
		"questions":   qs,
	})
}

type builderSelection struct {
	Kind string `json:"kind"` // "bank" or "existing"
	ID   string `json:"id"`
}

func (s *Server) handleSaveCustomQuiz(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	ctx := r.Context()

	var body struct {
		ID          string             `json:"id"`
		Title       string             `json:"title"`
		Description string             `json:"description"`
		Selections  []builderSelection `json:"selections"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid payload")
		return
	}
	title := strings.TrimSpace(body.Title)
	if title == "" || len(body.Selections) == 0 {
		writeError(w, http.StatusBadRequest, "title and at least one question selection are required")
		return
	}

	quizID := r.PathValue("quizId")
	if quizID == "" {
		quizID = strings.TrimSpace(body.ID)
	}
	isNew := quizID == ""
	if isNew {
		quizID = fmt.Sprintf("custom-%d-%s", time.Now().UnixMilli(), newToken()[:6])
	}

	desc := strings.TrimSpace(body.Description)
	if desc == "" {
		desc = "Custom sustainability quiz built from Sustainability Quiz’s verified SDG question bank."
	}
	today := time.Now().Format("02/01/2006")

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "db tx failed")
		return
	}
	defer tx.Rollback(ctx)

	existingByID := make(map[string]canonicalQuestion)
	existingOrder := make([]string, 0)
	currentVersion := 1

	if !isNew {
		// Validate destination is a custom quiz in editor's company inside the write transaction
		if err := tx.QueryRow(ctx, `
			SELECT version FROM quizzes WHERE id = $1 AND kind = 'custom' AND company_id = $2 FOR UPDATE
		`, quizID, u.CompanyID).Scan(&currentVersion); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				writeError(w, http.StatusNotFound, "custom quiz not found")
				return
			}
			writeError(w, http.StatusInternalServerError, "failed to verify custom quiz ownership")
			return
		}

		existingQs, err := s.loadCanonicalQuestionsForQuiz(ctx, tx, quizID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to load existing quiz questions")
			return
		}
		for _, eq := range existingQs {
			existingByID[eq.ID] = eq
			existingOrder = append(existingOrder, eq.ID)
		}
	}

	// Load canonical question bank inside transaction
	bankRows, err := tx.Query(ctx, `
		SELECT id, area, sdg_num, prompt, options_json, correct_index, info_excerpt, explanation, source_excerpt, source_title, source_url
		FROM question_bank
	`)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load canonical question bank")
		return
	}
	bankByID := make(map[string]canonicalQuestion)
	for bankRows.Next() {
		var q canonicalQuestion
		var optsBytes []byte
		if err := bankRows.Scan(&q.ID, &q.Area, &q.SdgNum, &q.Prompt, &optsBytes, &q.CorrectIndex, &q.InfoExcerpt, &q.Explanation, &q.SourceExcerpt, &q.SourceTitle, &q.SourceURL); err != nil {
			bankRows.Close()
			writeError(w, http.StatusInternalServerError, "failed to scan question bank")
			return
		}
		_ = json.Unmarshal(optsBytes, &q.Options)
		q.BankQuestionID = q.ID
		bankByID[q.ID] = q
	}
	bankRows.Close()

	// Validate all selections before modifying any rows
	type resolvedItem struct {
		question    canonicalQuestion
		rowID       string
		isPreserved bool
	}
	resolved := make([]resolvedItem, 0, len(body.Selections))
	seenKeys := make(map[string]bool)
	for _, sel := range body.Selections {
		selID := strings.TrimSpace(sel.ID)
		if selID == "" {
			writeError(w, http.StatusBadRequest, "selection id is required")
			return
		}
		switch sel.Kind {
		case "existing":
			if isNew {
				writeError(w, http.StatusBadRequest, "cannot reference existing question on a new quiz")
				return
			}
			eq, ok := existingByID[selID]
			if !ok {
				writeError(w, http.StatusBadRequest, "selection references a question that does not belong to this quiz")
				return
			}
			key := "existing:" + eq.ID
			if seenKeys[key] {
				writeError(w, http.StatusBadRequest, "duplicate question in selection")
				return
			}
			seenKeys[key] = true
			resolved = append(resolved, resolvedItem{question: eq, rowID: eq.ID, isPreserved: true})

		case "bank":
			bq, ok := bankByID[selID]
			if !ok {
				writeError(w, http.StatusBadRequest, "selection references an unknown bank question")
				return
			}
			key := "bank:" + bq.ID
			if seenKeys[key] {
				writeError(w, http.StatusBadRequest, "duplicate bank question in selection")
				return
			}
			seenKeys[key] = true
			// If an existing row on this quiz already links to this bank item, preserve its row ID
			preservedID := ""
			for _, eq := range existingByID {
				if eq.BankQuestionID == bq.ID {
					preservedID = eq.ID
					break
				}
			}
			if preservedID != "" {
				resolved = append(resolved, resolvedItem{question: existingByID[preservedID], rowID: preservedID, isPreserved: true})
			} else {
				newRowID := fmt.Sprintf("%s-q-%s", quizID, newToken()[:8])
				resolved = append(resolved, resolvedItem{question: bq, rowID: newRowID, isPreserved: false})
			}

		default:
			writeError(w, http.StatusBadRequest, "selection kind must be 'bank' or 'existing'")
			return
		}
	}

	// Determine whether assessment questions changed (ordering or membership)
	assessmentChanged := isNew || len(resolved) != len(existingOrder)
	if !assessmentChanged {
		for i, item := range resolved {
			if !item.isPreserved || item.rowID != existingOrder[i] {
				assessmentChanged = true
				break
			}
		}
	}

	if isNew {
		var cnt int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM quizzes WHERE kind='custom' AND company_id=$1`, u.CompanyID).Scan(&cnt)
		code := fmt.Sprintf("C%d", cnt+1)
		_, err = tx.Exec(ctx, `
			INSERT INTO quizzes (id, code, kind, title, short_title, overview_prompt, fallback_label, takeaway, version, company_id, updated_at, completions_label)
			VALUES ($1,$2,'custom',$3,$3,$4,'Company Quiz',$5,1,$6,$7,'')
		`, quizID, code, title, desc, "Small everyday sustainability actions add up — when we share what we know, we help our communities build a healthier, fairer future. #Sustainability #SDGs", u.CompanyID, today)
	} else if assessmentChanged {
		currentVersion++
		_, err = tx.Exec(ctx, `
			UPDATE quizzes SET title=$1, short_title=$1, overview_prompt=$2, updated_at=$3, version=$4 WHERE id=$5 AND company_id=$6
		`, title, desc, today, currentVersion, quizID, u.CompanyID)
	} else {
		// Title or description edit only: preserve assessment rows, version, and drafts
		_, err = tx.Exec(ctx, `
			UPDATE quizzes SET title=$1, short_title=$1, overview_prompt=$2, updated_at=$3 WHERE id=$4 AND company_id=$5
		`, title, desc, today, quizID, u.CompanyID)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save quiz")
		return
	}

	if assessmentChanged {
		keepIDs := make(map[string]bool, len(resolved))
		for _, item := range resolved {
			keepIDs[item.rowID] = true
		}
		for _, oldID := range existingOrder {
			if !keepIDs[oldID] {
				if _, err := tx.Exec(ctx, `DELETE FROM quiz_questions WHERE id = $1 AND quiz_id = $2`, oldID, quizID); err != nil {
					writeError(w, http.StatusInternalServerError, "failed to remove unselected questions")
					return
				}
			}
		}

		for idx, item := range resolved {
			if item.isPreserved {
				if _, err := tx.Exec(ctx, `UPDATE quiz_questions SET position = $1 WHERE id = $2 AND quiz_id = $3`, idx, item.rowID, quizID); err != nil {
					writeError(w, http.StatusInternalServerError, "failed to reorder questions")
					return
				}
			} else {
				optsBytes, _ := json.Marshal(item.question.Options)
				if _, err := tx.Exec(ctx, `
					INSERT INTO quiz_questions (id, quiz_id, position, area, sdg_num, prompt, options_json, correct_index, info_excerpt, explanation, source_excerpt, source_title, source_url, bank_question_id)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
				`, item.rowID, quizID, idx, item.question.Area, item.question.SdgNum, item.question.Prompt, optsBytes, item.question.CorrectIndex, item.question.InfoExcerpt, item.question.Explanation, item.question.SourceExcerpt, item.question.SourceTitle, item.question.SourceURL, item.question.BankQuestionID); err != nil {
					writeError(w, http.StatusInternalServerError, "failed to insert selected questions")
					return
				}
			}
		}

		// Invalidate incompatible drafts for this quiz
		if _, err := tx.Exec(ctx, `DELETE FROM quiz_drafts WHERE quiz_id = $1 AND quiz_version <> $2`, quizID, currentVersion); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to invalidate incompatible drafts")
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "commit failed")
		return
	}

	_, customQuizzes, _ := s.loadQuizzes(ctx, u.CompanyID)
	writeJSON(w, http.StatusOK, map[string]any{"customQuizzes": customQuizzes})
}

func (s *Server) handleDeleteCustomQuiz(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	quizID := r.PathValue("quizId")
	tag, err := s.pool.Exec(r.Context(), `DELETE FROM quizzes WHERE id=$1 AND kind='custom' AND company_id=$2`, quizID, u.CompanyID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete quiz")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "custom quiz not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleAddUser(w http.ResponseWriter, r *http.Request) {
	u := r.Context().Value(userCtxKey).(*AuthUser)
	var body struct {
		Name   string `json:"name"`
		Email  string `json:"email"`
		Cohort string `json:"cohort"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid payload")
		return
	}
	name := strings.TrimSpace(body.Name)
	email := strings.TrimSpace(strings.ToLower(body.Email))
	cohort := strings.TrimSpace(body.Cohort)
	if name == "" || !strings.Contains(email, "@") {
		writeError(w, http.StatusBadRequest, "name and valid email are required")
		return
	}
	if cohort == "" {
		cohort = "Cohort A"
	}

	tempPassword := newToken()[:32]
	pwHash, err := bcrypt.GenerateFromPassword([]byte(tempPassword), bcrypt.DefaultCost)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to provision user credentials")
		return
	}
	id := fmt.Sprintf("u-%d-%s", time.Now().UnixMilli(), newToken()[:6])
	_, err = s.pool.Exec(r.Context(), `
		INSERT INTO users (id, name, initials, email, password_hash, organisation, company_id, cohort, role)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'learner')
	`, id, name, computeInitials(name), email, string(pwHash), u.Organisation, u.CompanyID, cohort)
	if err != nil {
		writeError(w, http.StatusConflict, "user with this email already exists")
		return
	}

	leaderboard, cohortMembers, _, err := s.loadLeaderboardAndMembers(r.Context(), u.CompanyID, u.ID)
	if err != nil {
		log.Print("[users] load leaderboard failed")
		writeError(w, http.StatusInternalServerError, "failed to load updated cohort")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"leaderboard":       leaderboard,
		"cohortMembers":     cohortMembers,
		"temporaryPassword": tempPassword,
	})
}

// ---------- Query Helpers ----------

func (s *Server) loadQuizzes(ctx context.Context, companyID string) ([]QuizDefinition, []QuizDefinition, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, code, sdg_num, kind, title, short_title, overview_prompt, image_url, fallback_label, takeaway, version, updated_at, completions_label
		FROM quizzes
		WHERE company_id IS NULL OR company_id = $1
		ORDER BY
			CASE kind WHEN 'starter' THEN 1 WHEN 'sdg' THEN 2 WHEN 'final' THEN 3 ELSE 4 END,
			COALESCE(sdg_num, 999),
			id
	`, companyID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	// Load learner-safe question payloads (structurally omits correct_index, explanation, and sources before submission)
	qRows, err := s.pool.Query(ctx, `
		SELECT qq.id, qq.quiz_id, qq.area, qq.sdg_num, qq.prompt, qq.options_json, qq.info_excerpt
		FROM quiz_questions qq
		JOIN quizzes q ON q.id = qq.quiz_id
		WHERE q.company_id IS NULL OR q.company_id = $1
		ORDER BY qq.quiz_id, qq.position ASC
	`, companyID)
	if err != nil {
		return nil, nil, err
	}
	defer qRows.Close()

	questionsByQuiz := make(map[string][]LearnerQuizQuestion)
	for qRows.Next() {
		var q LearnerQuizQuestion
		var quizID string
		var optsBytes []byte
		if err := qRows.Scan(&q.ID, &quizID, &q.Area, &q.SdgNum, &q.Prompt, &optsBytes, &q.InfoExcerpt); err != nil {
			return nil, nil, err
		}
		_ = json.Unmarshal(optsBytes, &q.Options)
		questionsByQuiz[quizID] = append(questionsByQuiz[quizID], q)
	}

	standard := make([]QuizDefinition, 0)
	custom := make([]QuizDefinition, 0)

	for rows.Next() {
		var q QuizDefinition
		if err := rows.Scan(&q.ID, &q.Code, &q.SdgNum, &q.Kind, &q.Title, &q.ShortTitle, &q.OverviewPrompt, &q.ImageURL, &q.FallbackLabel, &q.Takeaway, &q.Version, &q.UpdatedAt, &q.CompletionsLabel); err != nil {
			return nil, nil, err
		}
		qs := questionsByQuiz[q.ID]
		if qs == nil {
			qs = []LearnerQuizQuestion{}
		}
		q.Questions = qs
		q.QuestionCount = len(qs)
		if strings.HasPrefix(q.ImageURL, "/assets/") {
			q.ImageURL = ""
		}
		if q.Kind == "custom" {
			custom = append(custom, q)
		} else {
			standard = append(standard, q)
		}
	}
	return standard, custom, nil
}

func (s *Server) loadCanonicalQuestionsForQuiz(ctx context.Context, q quizQuerier, quizID string) ([]canonicalQuestion, error) {
	rows, err := q.Query(ctx, `
		SELECT id, area, sdg_num, prompt, options_json, correct_index, info_excerpt, explanation, source_excerpt, source_title, source_url, bank_question_id
		FROM quiz_questions
		WHERE quiz_id = $1
		ORDER BY position ASC
	`, quizID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]canonicalQuestion, 0)
	for rows.Next() {
		var item canonicalQuestion
		var optsBytes []byte
		if err := rows.Scan(
			&item.ID, &item.Area, &item.SdgNum, &item.Prompt, &optsBytes,
			&item.CorrectIndex, &item.InfoExcerpt, &item.Explanation,
			&item.SourceExcerpt, &item.SourceTitle, &item.SourceURL, &item.BankQuestionID,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(optsBytes, &item.Options)
		res = append(res, item)
	}
	return res, nil
}

func (s *Server) loadUserAttempts(ctx context.Context, userID string) ([]QuizAttemptSummary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, quiz_id, quiz_title, sdg_num, quiz_version, correct_count, scored_total, percentage, is_perfect, submitted_at
		FROM quiz_attempts
		WHERE user_id = $1
		ORDER BY submitted_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]QuizAttemptSummary, 0)
	for rows.Next() {
		var a QuizAttemptSummary
		var ts time.Time
		if err := rows.Scan(&a.ID, &a.QuizID, &a.QuizTitle, &a.SdgNum, &a.QuizVersion, &a.CorrectCount, &a.ScoredTotal, &a.Percentage, &a.IsPerfect, &ts); err != nil {
			return nil, err
		}
		a.SubmittedAt = ts.UTC().Format(time.RFC3339)
		res = append(res, a)
	}
	return res, nil
}

func (s *Server) loadUserDrafts(ctx context.Context, userID string) (map[string]QuizDraft, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT d.quiz_id, d.answers_json, d.current_index, d.quiz_version, q.version, d.updated_at
		FROM quiz_drafts d
		JOIN quizzes q ON q.id = d.quiz_id
		WHERE d.user_id = $1
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make(map[string]QuizDraft)
	for rows.Next() {
		var d QuizDraft
		var currentQuizVersion int
		var ansBytes []byte
		var ts time.Time
		if err := rows.Scan(&d.QuizID, &ansBytes, &d.CurrentIndex, &d.QuizVersion, &currentQuizVersion, &ts); err != nil {
			return nil, err
		}
		d.UpdatedAt = ts.UTC().Format(time.RFC3339)
		d.Incompatible = d.QuizVersion != currentQuizVersion
		_ = json.Unmarshal(ansBytes, &d.Answers)
		if d.Answers == nil {
			d.Answers = map[string]int{}
		}
		res[d.QuizID] = d
	}
	return res, nil
}

func (s *Server) loadScoringConfig(ctx context.Context) (scoring.BandConfig, error) {
	cfg := scoring.DefaultBandConfig()
	err := s.pool.QueryRow(ctx, `
		SELECT passing_threshold, mid_band_threshold, top_band_threshold, pass_points, mid_points, top_points
		FROM leaderboard_settings WHERE id = 1
	`).Scan(&cfg.PassingThreshold, &cfg.MidBandThreshold, &cfg.TopBandThreshold, &cfg.PassPoints, &cfg.MidPoints, &cfg.TopPoints)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return cfg, nil
		}
		return scoring.BandConfig{}, fmt.Errorf("failed to load leaderboard_settings: %w", err)
	}
	if err := scoring.ValidateBandConfig(cfg); err != nil {
		return scoring.BandConfig{}, err
	}
	return cfg, nil
}

func (s *Server) loadCompanyPresence(ctx context.Context, companyID, selfID string) ([]PresenceMember, error) {
	// Active sessions within the last 8 seconds, excluding the current user
	rows, err := s.pool.Query(ctx, `
		SELECT user_id, name, initials, company_id, status_text, active_quiz_id, active_quiz_step
		FROM presence_sessions
		WHERE company_id = $1
		  AND user_id <> $2
		  AND last_seen_at > NOW() - INTERVAL '8 seconds'
		ORDER BY last_seen_at DESC
	`, companyID, selfID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]PresenceMember, 0)
	seen := make(map[string]bool)
	for rows.Next() {
		var p PresenceMember
		if err := rows.Scan(&p.ID, &p.Name, &p.Initials, &p.CompanyID, &p.StatusText, &p.ActiveQuizID, &p.ActiveQuizStep); err != nil {
			return nil, err
		}
		if !seen[p.ID] {
			seen[p.ID] = true
			res = append(res, p)
		}
	}

	return res, nil
}

func (s *Server) loadLeaderboardAndMembers(ctx context.Context, companyID, selfID string) ([]scoring.LeaderboardRow, []CohortMember, scoring.BandConfig, error) {
	cfg, err := s.loadScoringConfig(ctx)
	if err != nil {
		return nil, nil, scoring.BandConfig{}, err
	}

	// Load company members
	mRows, err := s.pool.Query(ctx, `
		SELECT id, name, initials, email, cohort, company_id
		FROM users WHERE company_id = $1 ORDER BY name ASC
	`, companyID)
	if err != nil {
		return nil, nil, scoring.BandConfig{}, err
	}
	defer mRows.Close()

	memberInfos := make([]scoring.MemberInfo, 0)
	cohortMembers := make([]CohortMember, 0)
	memberIndex := make(map[string]int)

	for mRows.Next() {
		var cm CohortMember
		if err := mRows.Scan(&cm.ID, &cm.Name, &cm.Initials, &cm.Email, &cm.Cohort, &cm.CompanyID); err != nil {
			return nil, nil, scoring.BandConfig{}, err
		}
		cm.BestSdgPercentages = make(map[int]float64)
		memberInfos = append(memberInfos, scoring.MemberInfo{
			UserID: cm.ID, Name: cm.Name, Initials: cm.Initials,
		})
		if cm.ID != selfID {
			memberIndex[cm.ID] = len(cohortMembers)
			cohortMembers = append(cohortMembers, cm)
		}
	}

	// Load all eligible SDG attempts for company users
	aRows, err := s.pool.Query(ctx, `
		SELECT a.user_id, a.sdg_num, a.correct_count, a.scored_total
		FROM quiz_attempts a
		JOIN users u ON u.id = a.user_id
		WHERE u.company_id = $1 AND a.sdg_num IS NOT NULL
	`, companyID)
	if err != nil {
		return nil, nil, scoring.BandConfig{}, err
	}
	defer aRows.Close()

	scores := make([]scoring.AttemptScore, 0)
	for aRows.Next() {
		var sc scoring.AttemptScore
		if err := aRows.Scan(&sc.UserID, &sc.SdgNum, &sc.CorrectCount, &sc.ScoredTotal); err != nil {
			return nil, nil, scoring.BandConfig{}, err
		}
		scores = append(scores, sc)
		if idx, ok := memberIndex[sc.UserID]; ok {
			pct := scoring.ExactPercentage(sc.CorrectCount, sc.ScoredTotal)
			if existing, exists := cohortMembers[idx].BestSdgPercentages[sc.SdgNum]; !exists || pct > existing {
				cohortMembers[idx].BestSdgPercentages[sc.SdgNum] = pct
			}
		}
	}

	leaderboard := scoring.ComputeLeaderboard(memberInfos, scores, selfID, cfg)
	return leaderboard, cohortMembers, cfg, nil
}
