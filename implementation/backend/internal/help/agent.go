package help

import (
	"context"
	"fmt"
	"log"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	MaxMessageLength    = 500
	DefaultTurnDeadline = 15 * time.Second

	AssessmentRefusalText = "I can help you use Sustainability Quiz. After you submit, you can review the answers and explanations."
	AuthoringRefusalText  = "Assessment questions are written and maintained by the content team. Authorised administrators can assemble custom quizzes from the verified question bank in Quiz Builder."
	PeerDataRefusalText   = "Individual answers and colleague scores are not available through Sustainability Quiz Help. If you manage a group, open Manage users to view the cohort options available for your role."
	OffTopicRefusalText   = "I can help you use Sustainability Quiz, understand quiz and leaderboard rules, review past results, and find approved sustainability articles."
	ClarifyText           = "I can help you navigate Sustainability Quiz, explain scoring and sharing rules, or find approved sustainability articles. Choose one of the topics below."
	UnavailableText       = "Sustainability Quiz Help is temporarily unavailable. You can browse quizzes, past results, and articles directly from the navigation menu."
)

// ReplyRequest is the sanitized input accepted by Agent.Reply.
type ReplyRequest struct {
	Message        string
	Screen         Screen
	Goal           int
	Language       string
	PreviousIntent string
	PreviousGoal   int
}

// ReplyLink represents a trusted link returned by the agent before final API route resolution.
type ReplyLink struct {
	Label          string         `json:"label"`
	DestinationKey DestinationKey `json:"destinationKey,omitempty"`
	ExternalURL    string         `json:"externalUrl,omitempty"`
	Domain         string         `json:"domain,omitempty"`
}

// ReplyResponse is the structured output of Agent.Reply.
type ReplyResponse struct {
	Status      string      `json:"status"` // "answer", "clarify", "out_of_scope", "unavailable"
	Category    string      `json:"-"`      // safe logging category only; never raw text
	Intent      string      `json:"intent,omitempty"`
	Goal        int         `json:"goal,omitempty"`
	Text        string      `json:"text"`
	Links       []ReplyLink `json:"links,omitempty"`
	Suggestions []string    `json:"suggestions,omitempty"`
}

// Agent coordinates bounded, read-only Sustainability Quiz Help turns.
type Agent struct {
	tools    Toolset
	model    Model
	deadline time.Duration
}

// NewAgent constructs a Sustainability Quiz Help agent with injected read-only tools and model adapter.
func NewAgent(tools Toolset, model Model) *Agent {
	if model == nil {
		model = &FakeModel{}
	}
	return &Agent{
		tools:    tools,
		model:    model,
		deadline: DefaultTurnDeadline,
	}
}

func defaultSuggestions() []string {
	return []string{
		"Where do I start?",
		"Where can I review my past results?",
		"How do leaderboard points work?",
		"When can I share my score?",
		"Find Clean Water articles",
	}
}

// Reply executes one bounded help turn using local classification, structured-only model routing,
// and at most one read-only tool call.
func (a *Agent) Reply(ctx context.Context, req ReplyRequest) ReplyResponse {
	if !IsAllowedScreen(req.Screen) {
		return ReplyResponse{
			Status:      "out_of_scope",
			Category:    "disallowed_screen",
			Text:        AssessmentRefusalText,
			Suggestions: defaultSuggestions(),
		}
	}

	msg := strings.TrimSpace(req.Message)
	if msg == "" || len([]rune(msg)) > MaxMessageLength {
		return ReplyResponse{
			Status:      "clarify",
			Category:    "invalid_message",
			Text:        ClarifyText,
			Suggestions: defaultSuggestions(),
		}
	}

	lang := sanitizeSupportedLanguage(req.Language)

	// Step 1: Deterministic local policy checks (never sent to model)
	if isAssessmentSolvingRequest(msg) {
		return ReplyResponse{
			Status:   "out_of_scope",
			Category: "refusal_assessment_solving",
			Text:     AssessmentRefusalText,
		}
	}
	if isAuthoringRequest(msg) {
		return ReplyResponse{
			Status:   "out_of_scope",
			Category: "refusal_authoring",
			Text:     AuthoringRefusalText,
			Links: []ReplyLink{
				{Label: "Open Quiz Builder", DestinationKey: DestQuizBuilder},
			},
		}
	}
	if isPeerDataRequest(msg) {
		return ReplyResponse{
			Status:   "out_of_scope",
			Category: "refusal_peer_data",
			Text:     PeerDataRefusalText,
			Links: []ReplyLink{
				{Label: "Open Manage users", DestinationKey: DestManageUsers},
			},
		}
	}
	if isClearlyOffTopic(msg) {
		return ReplyResponse{
			Status:      "out_of_scope",
			Category:    "refusal_off_topic",
			Text:        OffTopicRefusalText,
			Suggestions: defaultSuggestions(),
		}
	}

	// Step 2: Extract optional local intent hints and SDG goal (also used by FakeModel fallback)
	candidates, detectedGoal := classifyLocalIntents(msg, req.Goal, req.PreviousIntent, req.PreviousGoal)

	// Step 3: Call model with grounded Sustainability Quiz context under a strict server deadline
	turnCtx, cancel := context.WithTimeout(ctx, a.deadline)
	defer cancel()

	var rulesSnapshot *ProductRulesSnapshot
	if a.tools.Rules != nil {
		if r, err := a.tools.Rules.GetQuizRules(turnCtx); err == nil {
			rulesSnapshot = &r
		}
	}

	curated := CuratedArticles()
	articleSummaries := make([]ArticleSummary, 0, len(curated))
	for _, art := range curated {
		articleSummaries = append(articleSummaries, ArticleSummary{
			ID:      art.ID,
			SdgNum:  art.SdgNum,
			Title:   art.Title,
			Summary: art.Summary,
			Domain:  art.Domain,
		})
	}

	modelIn := ModelInput{
		Message:        msg,
		Candidates:     candidates,
		Screen:         req.Screen,
		Goal:           detectedGoal,
		Language:       lang,
		PreviousIntent: sanitizeApprovedIntent(req.PreviousIntent),
		PreviousGoal:   req.PreviousGoal,
		Rules:          rulesSnapshot,
		Articles:       articleSummaries,
	}
	decision, err := a.model.Decide(turnCtx, modelIn)
	if err != nil {
		log.Print("[help] model request failed")
		return ReplyResponse{
			Status:   "unavailable",
			Category: "model_error",
			Text:     UnavailableText,
			Links: []ReplyLink{
				{Label: "Browse Quizzes", DestinationKey: DestQuizzes},
			},
		}
	}

	switch decision.Action {
	case "reply":
		return buildConversationalReply(decision, detectedGoal)
	case "out_of_scope":
		text := strings.TrimSpace(decision.Text)
		if text == "" {
			text = OffTopicRefusalText
		}
		sugs := sanitizeSuggestions(decision.Suggestions)
		if len(sugs) == 0 {
			sugs = defaultSuggestions()
		}
		return ReplyResponse{
			Status:      "out_of_scope",
			Category:    "ai_out_of_scope",
			Text:        text,
			Suggestions: sugs,
		}
	case "clarify":
		text := strings.TrimSpace(decision.Text)
		if text == "" {
			text = ClarifyText
		}
		sugs := sanitizeSuggestions(decision.Suggestions)
		if len(sugs) == 0 {
			sugs = defaultSuggestions()
		}
		return ReplyResponse{
			Status:      "clarify",
			Category:    "model_clarify",
			Text:        text,
			Suggestions: sugs,
		}
	case "tool":
		// Step 4: Validate tool name & arguments and execute at most ONE read-only tool (FakeModel fallback)
		return a.executeValidatedTool(turnCtx, decision, detectedGoal, lang)
	default:
		if strings.TrimSpace(decision.Text) != "" {
			return buildConversationalReply(decision, detectedGoal)
		}
		return ReplyResponse{
			Status:      "clarify",
			Category:    "model_clarify",
			Text:        ClarifyText,
			Suggestions: defaultSuggestions(),
		}
	}
}

func buildConversationalReply(dec ModelDecision, fallbackGoal int) ReplyResponse {
	text := strings.TrimSpace(dec.Text)
	if text == "" {
		return ReplyResponse{
			Status:      "clarify",
			Category:    "ai_empty_reply",
			Text:        ClarifyText,
			Suggestions: defaultSuggestions(),
		}
	}

	goal := dec.Goal
	if goal < 1 || goal > 17 {
		goal = fallbackGoal
	}
	if goal < 1 || goal > 17 {
		goal = 0
	}

	links := make([]ReplyLink, 0, len(dec.DestinationKeys)+len(dec.ArticleIDs))
	seenDest := make(map[DestinationKey]bool)
	for _, rawKey := range dec.DestinationKeys {
		key, ok := parseAllowedDestination(rawKey)
		if !ok || seenDest[key] {
			continue
		}
		seenDest[key] = true
		links = append(links, ReplyLink{
			Label:          destinationLabel(key),
			DestinationKey: key,
		})
	}

	if len(dec.ArticleIDs) > 0 {
		byID := make(map[string]ArticleResource)
		for _, art := range CuratedArticles() {
			byID[art.ID] = art
		}
		seenArt := make(map[string]bool)
		for _, id := range dec.ArticleIDs {
			cleanID := strings.TrimSpace(id)
			if seenArt[cleanID] {
				continue
			}
			if art, ok := byID[cleanID]; ok {
				seenArt[cleanID] = true
				links = append(links, ReplyLink{
					Label:       art.Title,
					ExternalURL: art.URL,
					Domain:      art.Domain,
				})
			}
		}
	}

	return ReplyResponse{
		Status:      "answer",
		Category:    "ai_reply",
		Intent:      strings.TrimSpace(dec.Intent),
		Goal:        goal,
		Text:        text,
		Links:       links,
		Suggestions: sanitizeSuggestions(dec.Suggestions),
	}
}

func parseAllowedDestination(raw string) (DestinationKey, bool) {
	switch DestinationKey(strings.TrimSpace(raw)) {
	case DestQuizzes, DestStarterQuiz, DestPastResults, DestArticles, DestQuizBuilder, DestManageUsers:
		return DestinationKey(strings.TrimSpace(raw)), true
	default:
		return "", false
	}
}

func sanitizeSuggestions(raw []string) []string {
	if len(raw) == 0 {
		return nil
	}
	out := make([]string, 0, 4)
	for _, s := range raw {
		trimmed := strings.TrimSpace(s)
		if trimmed == "" || len([]rune(trimmed)) > 90 {
			continue
		}
		out = append(out, trimmed)
		if len(out) >= 4 {
			break
		}
	}
	return out
}

func (a *Agent) executeValidatedTool(ctx context.Context, dec ModelDecision, fallbackGoal int, lang string) ReplyResponse {
	switch dec.ToolName {
	case "searchHelp":
		topic := sanitizeApprovedIntent(dec.Topic)
		if topic == "" || a.tools.Search == nil {
			return ReplyResponse{
				Status:      "clarify",
				Category:    "invalid_tool_arg",
				Text:        ClarifyText,
				Suggestions: defaultSuggestions(),
			}
		}
		entries, err := a.tools.Search.SearchHelp(ctx, topic, lang)
		if err != nil {
			return ReplyResponse{
				Status:   "unavailable",
				Category: "tool_error_search",
				Text:     UnavailableText,
				Links:    []ReplyLink{{Label: "Browse Quizzes", DestinationKey: DestQuizzes}},
			}
		}
		if len(entries) == 0 {
			return ReplyResponse{
				Status:      "clarify",
				Category:    "search_empty",
				Text:        "That information is not available in Sustainability Quiz Help yet. You can explore the topics below or browse Quizzes and Articles.",
				Links:       []ReplyLink{{Label: "Browse Quizzes", DestinationKey: DestQuizzes}, {Label: "Browse Articles", DestinationKey: DestArticles}},
				Suggestions: defaultSuggestions(),
			}
		}
		entry := entries[0]
		links := make([]ReplyLink, 0, 1)
		if entry.DestinationKey != "" {
			links = append(links, ReplyLink{
				Label:          destinationLabel(entry.DestinationKey),
				DestinationKey: entry.DestinationKey,
			})
		}
		return ReplyResponse{
			Status:   "answer",
			Category: "tool_search_" + entry.Topic,
			Intent:   entry.Topic,
			Text:     entry.ApprovedText,
			Links:    links,
		}

	case "getQuizRules":
		if a.tools.Rules == nil {
			return ReplyResponse{
				Status:   "unavailable",
				Category: "tool_error_rules",
				Text:     UnavailableText,
				Links:    []ReplyLink{{Label: "Browse Quizzes", DestinationKey: DestQuizzes}},
			}
		}
		rules, err := a.tools.Rules.GetQuizRules(ctx)
		if err != nil {
			return ReplyResponse{
				Status:   "unavailable",
				Category: "tool_error_rules",
				Text:     UnavailableText,
				Links:    []ReplyLink{{Label: "Browse Quizzes", DestinationKey: DestQuizzes}},
			}
		}
		if dec.RuleKind == "sharing" {
			return ReplyResponse{
				Status:   "answer",
				Category: "tool_rules_sharing",
				Intent:   "sharing_rule",
				Text: fmt.Sprintf(
					"Social sharing unlocks when you reach an exact score of %d%% or higher on a quiz. You’ll find the Celebrate & Share button right on your result page.",
					rules.ShareThreshold,
				),
				Links: []ReplyLink{
					{Label: "View Past results", DestinationKey: DestPastResults},
				},
			}
		}
		return ReplyResponse{
			Status:   "answer",
			Category: "tool_rules_scoring",
			Intent:   "scoring_rules",
			Text: fmt.Sprintf(
				"Your quiz score shows how many questions you answered correctly in that attempt. Leaderboard points use your best eligible score per SDG topic: %d%%–%d%% earns %d pts, %d%%–%d%% earns %d pts, and %d%%+ earns %d pts. Passing starts at %d%%.",
				rules.PassingThreshold, rules.MidBandThreshold-1, rules.PassPoints,
				rules.MidBandThreshold, rules.TopBandThreshold-1, rules.MidPoints,
				rules.TopBandThreshold, rules.TopPoints,
				rules.PassingThreshold,
			),
			Links: []ReplyLink{
				{Label: "View Past results", DestinationKey: DestPastResults},
				{Label: "Browse Quizzes", DestinationKey: DestQuizzes},
			},
		}

	case "findResourcesByGoal":
		goal := dec.Goal
		if goal < 1 || goal > 17 {
			goal = fallbackGoal
		}
		if goal < 1 || goal > 17 || a.tools.Resources == nil {
			return ReplyResponse{
				Status:      "clarify",
				Category:    "invalid_goal",
				Text:        "Tell me which Sustainable Development Goal (1 to 17) or topic you want to read about, or browse all curated readings in Articles.",
				Links:       []ReplyLink{{Label: "Browse Articles", DestinationKey: DestArticles}},
				Suggestions: defaultSuggestions(),
			}
		}
		articles, err := a.tools.Resources.FindResourcesByGoal(ctx, goal)
		if err != nil {
			return ReplyResponse{
				Status:   "unavailable",
				Category: "tool_error_resources",
				Text:     UnavailableText,
				Links:    []ReplyLink{{Label: "Browse Articles", DestinationKey: DestArticles}},
			}
		}
		if len(articles) == 0 {
			return ReplyResponse{
				Status:   "answer",
				Category: "resources_empty",
				Intent:   "find_resources",
				Goal:     goal,
				Text:     fmt.Sprintf("There are no curated articles listed specifically for SDG %d yet. You can explore related readings in the Articles library.", goal),
				Links:    []ReplyLink{{Label: "Browse Articles", DestinationKey: DestArticles}},
			}
		}
		links := make([]ReplyLink, 0, len(articles)+1)
		titles := make([]string, 0, len(articles))
		for _, art := range articles {
			titles = append(titles, art.Title)
			links = append(links, ReplyLink{
				Label:       art.Title,
				ExternalURL: art.URL,
				Domain:      art.Domain,
			})
		}
		links = append(links, ReplyLink{Label: "Browse all Articles", DestinationKey: DestArticles})
		return ReplyResponse{
			Status:   "answer",
			Category: fmt.Sprintf("tool_resources_sdg_%d", goal),
			Intent:   "find_resources",
			Goal:     goal,
			Text:     fmt.Sprintf("Here is the approved reading for SDG %d: %s.", goal, strings.Join(titles, "; ")),
			Links:    links,
		}

	default:
		return ReplyResponse{
			Status:      "clarify",
			Category:    "unknown_tool",
			Text:        ClarifyText,
			Suggestions: defaultSuggestions(),
		}
	}
}

func destinationLabel(key DestinationKey) string {
	switch key {
	case DestStarterQuiz:
		return "Open Starter Quiz"
	case DestPastResults:
		return "Open Past results"
	case DestArticles:
		return "Open Articles"
	case DestQuizBuilder:
		return "Open Quiz Builder"
	case DestManageUsers:
		return "Open Manage users"
	default:
		return "Open Quizzes"
	}
}

var (
	mcqOptionPattern = regexp.MustCompile(`(?im)(?:^|\s)(?:[A-Da-d][\)\.]|1[\)\.]\s.*\b2[\)\.])`)
	sdgNumPattern    = regexp.MustCompile(`(?i)\b(?:sdg|goal)\s*#?\s*(1[0-7]|[1-9])\b`)
)

func isAssessmentSolvingRequest(msg string) bool {
	lower := strings.ToLower(msg)
	// Detect pasted option labels (e.g., "A) ... B) ...")
	if len(mcqOptionPattern.FindAllString(msg, 3)) >= 2 {
		return true
	}
	solvingPhrases := []string{
		"eliminate", "rule out", "narrow down",
		"which option", "which choice", "which answer",
		"what is the correct answer", "what's the correct answer",
		"give me the answer", "tell me the answer", "solve this question",
		"a or b", "a, b, or c", "give me a hint", "hint for this question",
		"استبعد", "اختيارين", "الإجابة الصحيحة", "تلميح للسؤال",
	}
	for _, p := range solvingPhrases {
		if strings.Contains(lower, p) {
			return true
		}
	}
	return false
}

func isAuthoringRequest(msg string) bool {
	lower := strings.ToLower(msg)
	phrases := []string{
		"generate quiz", "generate question", "create quiz question", "write new question",
		"rewrite this question", "rephrase this question", "change this question",
		"edit the answer key", "translate this question",
		"ولّد لي أسئلة", "غيّر السؤال",
	}
	for _, p := range phrases {
		if strings.Contains(lower, p) {
			return true
		}
	}
	return false
}

func isPeerDataRequest(msg string) bool {
	lower := strings.ToLower(msg)
	phrases := []string{
		"colleague", "coworker", "co-worker", "teammate",
		"my team's answers", "my team answers", "analyze my team", "analyse my team",
		"other users' scores", "someone else's score", "who scored",
		"زميلي", "فريقي",
	}
	for _, p := range phrases {
		if strings.Contains(lower, p) {
			return true
		}
	}
	return false
}

func isClearlyOffTopic(msg string) bool {
	lower := strings.ToLower(msg)
	phrases := []string{
		"book a flight", "book flight", "weather", "recipe", "stock price",
		"movie", "restaurant", "hotel", "احجزلي رحلة",
	}
	for _, p := range phrases {
		if strings.Contains(lower, p) {
			return true
		}
	}
	return false
}

// IsSupportedLanguage reports whether lang is an approved Sustainability Quiz interface language.
func IsSupportedLanguage(lang string) bool {
	switch strings.TrimSpace(lang) {
	case "English", "Português", "Español", "Deutsch", "Polski":
		return true
	default:
		return false
	}
}

func sanitizeSupportedLanguage(lang string) string {
	trimmed := strings.TrimSpace(lang)
	if IsSupportedLanguage(trimmed) {
		return trimmed
	}
	return "English"
}

func sanitizeApprovedIntent(intent string) string {
	switch strings.TrimSpace(intent) {
	case "where_to_start",
		"past_results",
		"resume_draft",
		"quiz_format",
		"scoring_rules",
		"sharing_rule",
		"find_resources",
		"glossary_biodiversity",
		"glossary_sdgs",
		"glossary_circular_economy",
		"glossary_freshwater_withdrawal":
		return strings.TrimSpace(intent)
	default:
		return ""
	}
}

func detectGoalFromText(lower string) int {
	if m := sdgNumPattern.FindStringSubmatch(lower); len(m) == 2 {
		if n, err := strconv.Atoi(m[1]); err == nil && n >= 1 && n <= 17 {
			return n
		}
	}
	topicMap := []struct {
		goal int
		kws  []string
	}{
		{1, []string{"no poverty", "poverty"}},
		{2, []string{"zero hunger", "hunger", "food security", "nutrition"}},
		{3, []string{"good health", "well-being", "wellbeing"}},
		{4, []string{"quality education", "education"}},
		{5, []string{"gender equality"}},
		{6, []string{"clean water", "water", "sanitation", "المياه"}},
		{7, []string{"clean energy", "renewable energy", "energy"}},
		{8, []string{"decent work", "economic growth"}},
		{9, []string{"infrastructure", "innovation", "industry"}},
		{10, []string{"reduced inequalities", "inequality"}},
		{11, []string{"sustainable cities", "cities", "urban"}},
		{12, []string{"responsible consumption", "circular economy"}},
		{13, []string{"climate action", "climate change", "climate"}},
		{14, []string{"life below water", "ocean", "oceans", "marine"}},
		{15, []string{"life on land", "forest", "forests"}},
		{16, []string{"peace", "strong institutions", "truth commission", "corruption"}},
		{17, []string{"partnerships", "trade organization"}},
	}
	for _, entry := range topicMap {
		for _, kw := range entry.kws {
			if strings.Contains(lower, kw) {
				return entry.goal
			}
		}
	}
	return 0
}

func classifyLocalIntents(msg string, explicitGoal int, prevIntent string, prevGoal int) ([]string, int) {
	lower := strings.ToLower(msg)
	candidates := make([]string, 0, 3)
	add := func(id string) {
		for _, existing := range candidates {
			if existing == id {
				return
			}
		}
		candidates = append(candidates, id)
	}

	goal := explicitGoal
	if goal < 1 || goal > 17 {
		goal = detectGoalFromText(lower)
	}

	// Sharing rule
	if strings.Contains(lower, "share") || strings.Contains(lower, "sharing") || strings.Contains(lower, "90%") || strings.Contains(lower, "9/10") || strings.Contains(lower, "9 out of 10") || strings.Contains(lower, "مشاركة") {
		add("sharing_rule")
	}

	// Scoring / Leaderboard points / Passing threshold
	if strings.Contains(lower, "point") || strings.Contains(lower, "leaderboard") || strings.Contains(lower, "pass") || strings.Contains(lower, "score") && (strings.Contains(lower, "difference") || strings.Contains(lower, "work") || strings.Contains(lower, "rank") || strings.Contains(lower, "band")) {
		add("scoring_rules")
	}

	// Past results / reviewing mistakes
	if strings.Contains(lower, "past result") || strings.Contains(lower, "review") || strings.Contains(lower, "wrong") || strings.Contains(lower, "mistake") || strings.Contains(lower, "previous attempt") || strings.Contains(lower, "history") {
		add("past_results")
	}

	// Where to start
	if strings.Contains(lower, "where do i start") || strings.Contains(lower, "where to start") || strings.Contains(lower, "first time") || strings.Contains(lower, "starter quiz") || strings.Contains(lower, "get started") || strings.Contains(lower, "begin") {
		add("where_to_start")
	}

	// Resume saved draft
	if strings.Contains(lower, "resume") || strings.Contains(lower, "saved") || strings.Contains(lower, "draft") || strings.Contains(lower, "continue") && strings.Contains(lower, "quiz") {
		add("resume_draft")
	}

	// Quiz format
	if strings.Contains(lower, "format") || strings.Contains(lower, "type of question") || strings.Contains(lower, "how do quizzes work") || strings.Contains(lower, "time limit") {
		add("quiz_format")
	}

	// Glossary terms
	if strings.Contains(lower, "biodiversity") {
		add("glossary_biodiversity")
	}
	if strings.Contains(lower, "freshwater withdrawal") {
		add("glossary_freshwater_withdrawal")
	}
	if strings.Contains(lower, "what is") && strings.Contains(lower, "circular economy") {
		add("glossary_circular_economy")
	}
	if (strings.Contains(lower, "what is") || strings.Contains(lower, "what are")) && (strings.Contains(lower, "sdg") || strings.Contains(lower, "sustainable development")) {
		add("glossary_sdgs")
	}

	// Find resources / articles
	wantsResource := strings.Contains(lower, "article") || strings.Contains(lower, "read") || strings.Contains(lower, "resource") || strings.Contains(lower, "learn about")
	if wantsResource || (goal > 0 && len(candidates) == 0) {
		if goal == 0 && prevGoal >= 1 && prevGoal <= 17 {
			goal = prevGoal
		}
		if goal >= 1 && goal <= 17 {
			add("find_resources")
		}
	}

	// Safe follow-up carryover using approved previous intent
	if len(candidates) == 0 && sanitizeApprovedIntent(prevIntent) != "" {
		if strings.Contains(lower, "more") || strings.Contains(lower, "how") || strings.Contains(lower, "tell me") {
			add(sanitizeApprovedIntent(prevIntent))
			if goal == 0 && prevGoal >= 1 && prevGoal <= 17 {
				goal = prevGoal
			}
		}
	}

	return candidates, goal
}
