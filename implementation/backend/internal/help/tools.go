package help

import "context"

// Screen identifies the allowed UI surfaces for Sustainability Quiz Help.
type Screen string

const (
	ScreenCatalogue Screen = "catalogue"
	ScreenOverview  Screen = "overview"
	ScreenResult    Screen = "result"
	ScreenHistory   Screen = "history"
	ScreenArticles  Screen = "articles"
)

// IsAllowedScreen reports whether s is a permitted pilot surface.
// The active quiz "play" screen is intentionally excluded.
func IsAllowedScreen(s Screen) bool {
	switch s {
	case ScreenCatalogue, ScreenOverview, ScreenResult, ScreenHistory, ScreenArticles:
		return true
	default:
		return false
	}
}

// DestinationKey is a trusted symbolic route or resource key resolved by the API layer.
type DestinationKey string

const (
	DestQuizzes     DestinationKey = "quizzes"
	DestStarterQuiz DestinationKey = "starter_quiz"
	DestPastResults DestinationKey = "past_results"
	DestArticles    DestinationKey = "articles"
	DestQuizBuilder DestinationKey = "quiz_builder" // Admin-only; checked by API layer
	DestManageUsers DestinationKey = "manage_users" // Admin-only; checked by API layer
)

// HelpEntry is an approved help or glossary record.
type HelpEntry struct {
	ID             string
	Language       string
	Topic          string
	Kind           string // "help" or "glossary"
	Title          string
	ApprovedText   string
	DestinationKey DestinationKey
	Keywords       []string
}

// ProductRulesSnapshot holds live scoring bands and the fixed sharing rule.
type ProductRulesSnapshot struct {
	PassingThreshold int
	MidBandThreshold int
	TopBandThreshold int
	PassPoints       int
	MidPoints        int
	TopPoints        int
	ShareThreshold   int // Fixed at 90% inclusive, independent of leaderboard bands.
}

// ArticleCategory represents a curated article category in the shared versioned catalog.
type ArticleCategory struct {
	ID            string `json:"id"`
	Title         string `json:"title"`
	SDGs          []int  `json:"sdgs"`
	Range         string `json:"range"`
	CountLabel    string `json:"countLabel"`
	Description   string `json:"description"`
	ImageURL      string `json:"imageUrl,omitempty"`
	FallbackLabel string `json:"fallbackLabel"`
}

// ArticleResource represents a vetted sustainability article.
type ArticleResource struct {
	ID         string `json:"id"`
	CategoryID string `json:"categoryId"`
	SdgNum     int    `json:"sdgNum"`
	Title      string `json:"title"`
	Summary    string `json:"summary"`
	Domain     string `json:"domain"`
	URL        string `json:"url"`
}

// HelpSearcher provides read-only access to the approved help and glossary corpus.
type HelpSearcher interface {
	SearchHelp(ctx context.Context, topic string, language string) ([]HelpEntry, error)
}

// RulesReader provides read-only access to live product rules and scoring bands.
type RulesReader interface {
	GetQuizRules(ctx context.Context) (ProductRulesSnapshot, error)
}

// ResourceFinder provides read-only access to vetted articles by SDG number (1..17).
type ResourceFinder interface {
	FindResourcesByGoal(ctx context.Context, sdgNum int) ([]ArticleResource, error)
}

// Toolset bundles the three read-only interfaces injected into the help agent.
// None of these interfaces have access to quiz_questions, attempts, drafts, or peer data.
type Toolset struct {
	Search    HelpSearcher
	Rules     RulesReader
	Resources ResourceFinder
}
