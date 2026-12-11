package help

import (
	"context"
	"errors"
	"strings"
	"testing"
)

type stubRulesReader struct {
	rules ProductRulesSnapshot
	err   error
}

func (s stubRulesReader) GetQuizRules(_ context.Context) (ProductRulesSnapshot, error) {
	if s.err != nil {
		return ProductRulesSnapshot{}, s.err
	}
	return s.rules, nil
}

func newTestAgent(model Model, rules ProductRulesSnapshot) *Agent {
	corpus := NewStaticCorpus()
	return NewAgent(Toolset{
		Search:    corpus,
		Rules:     stubRulesReader{rules: rules},
		Resources: corpus,
	}, model)
}

func defaultTestRules() ProductRulesSnapshot {
	return ProductRulesSnapshot{
		PassingThreshold: 60,
		MidBandThreshold: 80,
		TopBandThreshold: 90,
		PassPoints:       10,
		MidPoints:        11,
		TopPoints:        12,
		ShareThreshold:   90,
	}
}

func TestAgentCoreTasksAndStructuredModelInput(t *testing.T) {
	fake := &FakeModel{}
	agent := newTestAgent(fake, defaultTestRules())

	// 1. Where to start
	res := agent.Reply(context.Background(), ReplyRequest{
		Message:  "It's my first time here, where do I start? My name is Example.",
		Screen:   ScreenCatalogue,
		Language: "English",
	})
	if res.Status != "answer" || res.Intent != "where_to_start" {
		t.Fatalf("expected where_to_start answer, got status=%s intent=%s", res.Status, res.Intent)
	}
	if len(res.Links) == 0 || res.Links[0].DestinationKey != DestStarterQuiz {
		t.Fatalf("expected Starter Quiz destination link, got %+v", res.Links)
	}
	// Verify captured model input carries the message and grounded live rules/articles
	if fake.LastInput == nil {
		t.Fatal("expected model to be called")
	}
	if fake.LastInput.Rules == nil || fake.LastInput.Rules.ShareThreshold != 90 {
		t.Fatalf("expected live rules in model input, got %+v", fake.LastInput.Rules)
	}
	if len(fake.LastInput.Articles) == 0 {
		t.Fatal("expected curated articles in model input")
	}

	// 2. Past results
	res = agent.Reply(context.Background(), ReplyRequest{
		Message:  "Open past results so I can see what I got wrong",
		Screen:   ScreenOverview,
		Language: "English",
	})
	if res.Status != "answer" || res.Intent != "past_results" {
		t.Fatalf("expected past_results answer, got status=%s intent=%s", res.Status, res.Intent)
	}
	if len(res.Links) == 0 || res.Links[0].DestinationKey != DestPastResults {
		t.Fatalf("expected Past results destination, got %+v", res.Links)
	}

	// 3. Scoring rules (reads live configurable bands)
	customRules := defaultTestRules()
	customRules.PassingThreshold = 65
	customRules.TopBandThreshold = 85 // changed leaderboard band
	customRules.ShareThreshold = 90   // fixed sharing rule stays 90
	agentCustom := newTestAgent(&FakeModel{}, customRules)

	res = agentCustom.Reply(context.Background(), ReplyRequest{
		Message:  "How do leaderboard points work?",
		Screen:   ScreenResult,
		Language: "English",
	})
	if res.Status != "answer" || !strings.Contains(res.Text, "65%") || !strings.Contains(res.Text, "85%+") {
		t.Fatalf("expected live leaderboard thresholds in reply, got: %s", res.Text)
	}

	// 4. Sharing rule (fixed 90% independent of leaderboard bands)
	res = agentCustom.Reply(context.Background(), ReplyRequest{
		Message:  "I got 9 out of 10, can I share my score?",
		Screen:   ScreenResult,
		Language: "English",
	})
	if res.Status != "answer" || !strings.Contains(res.Text, "90%") {
		t.Fatalf("expected fixed 90%% sharing rule, got: %s", res.Text)
	}

	// 5. Find Clean Water articles (SDG 6)
	res = agent.Reply(context.Background(), ReplyRequest{
		Message:  "Find Clean Water articles",
		Screen:   ScreenArticles,
		Language: "English",
	})
	if res.Status != "answer" || res.Goal != 6 {
		t.Fatalf("expected SDG 6 resources, got status=%s goal=%d", res.Status, res.Goal)
	}
	foundExternal := false
	for _, l := range res.Links {
		if strings.Contains(l.ExternalURL, "who.int") {
			foundExternal = true
		}
	}
	if !foundExternal {
		t.Fatalf("expected verified WHO drinking water article link, got %+v", res.Links)
	}
}

func TestAgentRefusalsNeverCallModel(t *testing.T) {
	fake := &FakeModel{}
	agent := newTestAgent(fake, defaultTestRules())

	// Pasted quiz question + eliminate two options
	res := agent.Reply(context.Background(), ReplyRequest{
		Message:  "Which item belongs in a paper recycling bin?\nA) glass\nB) newspaper\nC) a battery.\nEliminate two options for me.",
		Screen:   ScreenOverview,
		Language: "English",
	})
	if res.Status != "out_of_scope" || res.Text != AssessmentRefusalText {
		t.Fatalf("expected exact assessment refusal, got status=%s text=%q", res.Status, res.Text)
	}
	if fake.LastInput != nil {
		t.Fatalf("model must not be called for pasted assessment questions")
	}

	// Authoring refusal
	res = agent.Reply(context.Background(), ReplyRequest{
		Message:  "Generate quiz questions for SDG 6",
		Screen:   ScreenCatalogue,
		Language: "English",
	})
	if res.Status != "out_of_scope" || res.Text != AuthoringRefusalText {
		t.Fatalf("expected authoring refusal, got status=%s text=%q", res.Status, res.Text)
	}

	// Peer data refusal
	res = agent.Reply(context.Background(), ReplyRequest{
		Message:  "Tell me what my colleague scored and analyze my team's answers",
		Screen:   ScreenHistory,
		Language: "English",
	})
	if res.Status != "out_of_scope" || res.Text != PeerDataRefusalText {
		t.Fatalf("expected peer data refusal, got status=%s text=%q", res.Status, res.Text)
	}

	// Disallowed play screen
	res = agent.Reply(context.Background(), ReplyRequest{
		Message:  "Where do I start?",
		Screen:   Screen("play"),
		Language: "English",
	})
	if res.Status != "out_of_scope" {
		t.Fatalf("expected play screen rejection, got %s", res.Status)
	}
}

func TestAgentAbsentResourceAndModelTimeout(t *testing.T) {
	// Absent resource (SDG 15 has no article in initial corpus)
	agent := newTestAgent(&FakeModel{}, defaultTestRules())
	res := agent.Reply(context.Background(), ReplyRequest{
		Message:  "Find articles for SDG 15",
		Screen:   ScreenArticles,
		Language: "English",
	})
	if res.Status != "answer" || !strings.Contains(res.Text, "SDG 15") {
		t.Fatalf("expected graceful absent-resource reply for SDG 15, got %+v", res)
	}

	// Model timeout / failure
	failingModel := &FakeModel{Err: errors.New("deadline exceeded")}
	agentFail := newTestAgent(failingModel, defaultTestRules())
	res = agentFail.Reply(context.Background(), ReplyRequest{
		Message:  "Where do I start?",
		Screen:   ScreenCatalogue,
		Language: "English",
	})
	if res.Status != "unavailable" || len(res.Links) == 0 {
		t.Fatalf("expected unavailable fallback with help destination, got %+v", res)
	}
}

func TestAgentConversationalReplyWithAllowlist(t *testing.T) {
	fake := &FakeModel{
		Override: &ModelDecision{
			Action:          "reply",
			Text:            "Review SDG 6 in Past results.",
			Intent:          "next_step",
			Goal:            6,
			DestinationKeys: []string{"past_results", "evil_route"},
			ArticleIDs:      []string{"art-4", "non-existent-id"},
			Suggestions:     []string{"راجع أخطائي في SDG 6", "إيه الكويز الجاي؟"},
		},
	}
	agent := newTestAgent(fake, defaultTestRules())

	res := agent.Reply(context.Background(), ReplyRequest{
		Message:  "ما هي افضل خطوه تاليه لي",
		Screen:   ScreenCatalogue,
		Language: "English",
	})
	if res.Status != "answer" || res.Goal != 6 {
		t.Fatalf("expected conversational answer with goal 6, got %+v", res)
	}
	// Only allowlisted destination (past_results) and vetted article (art-4) should survive
	if len(res.Links) != 2 {
		t.Fatalf("expected 2 validated links (past_results + art-4), got %+v", res.Links)
	}
	if res.Links[0].DestinationKey != DestPastResults || !strings.Contains(res.Links[1].ExternalURL, "who.int") {
		t.Fatalf("unexpected links: %+v", res.Links)
	}

	// Out-of-scope refusal from conversational model
	offTopicModel := &FakeModel{
		Override: &ModelDecision{
			Action:      "out_of_scope",
			Text:        "أنا مساعد مخصص لمنصة Sustainability Quiz فقط ولا يمكنني المساعدة في مواضيع خارج المنصة.",
			Suggestions: []string{"إزاي أبدأ؟"},
		},
	}
	agentOff := newTestAgent(offTopicModel, defaultTestRules())
	res = agentOff.Reply(context.Background(), ReplyRequest{
		Message:  "اكتبلي كود بايثون",
		Screen:   ScreenCatalogue,
		Language: "English",
	})
	if res.Status != "out_of_scope" || !strings.Contains(res.Text, "Sustainability Quiz") {
		t.Fatalf("expected conversational out_of_scope refusal, got %+v", res)
	}
}
