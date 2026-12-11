package help

import (
	"context"
	"strings"
)

// CorpusVersion tracks the reviewed help, glossary, and articles dataset.
const CorpusVersion = "2026-11-29.v1"

// CuratedArticleCategories returns the versioned, ordered article categories shared by Articles and Help.
func CuratedArticleCategories() []ArticleCategory {
	return []ArticleCategory{
		{
			ID:            "institutional",
			Title:         "Institutions and partnerships",
			SDGs:          []int{16, 17},
			Range:         "Goals 16 – 17",
			CountLabel:    "48 articles",
			Description:   "Open decisions, accountability, and global partnerships for sustainability.",
			FallbackLabel: "Institutions and partnerships · Goals 16–17",
		},
		{
			ID:            "human-social",
			Title:         "Food, health, education and equality",
			SDGs:          []int{2, 3, 4, 5},
			Range:         "Goals 2 – 5",
			CountLabel:    "42 articles",
			Description:   "Nutrition, community health, learning opportunities, and workplace equality.",
			FallbackLabel: "Food, health, education and equality · Goals 2–5",
		},
		{
			ID:            "life-conditions",
			Title:         "Water, energy and cities",
			SDGs:          []int{6, 7, 11},
			Range:         "Goals 6, 7, 11",
			CountLabel:    "36 articles",
			Description:   "Safe drinking water, clean energy access, and sustainable cities.",
			FallbackLabel: "Water, energy and cities · Goals 6, 7, 11",
		},
		{
			ID:            "economic",
			Title:         "Poverty, work and the economy",
			SDGs:          []int{1, 8, 9, 10, 12},
			Range:         "Goals 1, 8–10, 12",
			CountLabel:    "51 articles",
			Description:   "Fair wages, safe work, cleaner industry, and reducing waste.",
			FallbackLabel: "Poverty, work and the economy · Goals 1, 8–10, 12",
		},
		{
			ID:            "biosphere",
			Title:         "Climate, oceans and nature",
			SDGs:          []int{13, 14, 15},
			Range:         "SDG 13 – 15",
			CountLabel:    "39 articles",
			Description:   "Climate action, ocean conservation, and protecting terrestrial ecosystems.",
			FallbackLabel: "Wildlife & Biosphere · SDG 13–15",
		},
	}
}

// CuratedArticles returns the versioned, vetted sustainability articles shared by Articles and Help.
func CuratedArticles() []ArticleResource {
	return []ArticleResource{
		{
			ID:         "art-1",
			CategoryID: "institutional",
			SdgNum:     16,
			Title:      "Purpose of a Truth Commission",
			Summary:    "How independent truth commissions investigate past human rights violations, preserve public records, and build long-term reconciliation.",
			Domain:     "britannica.com",
			URL:        "https://www.britannica.com/topic/truth-commission",
		},
		{
			ID:         "art-2",
			CategoryID: "institutional",
			SdgNum:     16,
			Title:      "Corruption Perceptions Index",
			Summary:    "Annual global benchmark ranking countries by perceived public-sector transparency, helping institutions identify accountability gaps.",
			Domain:     "transparency.org",
			URL:        "https://www.transparency.org/en/cpi",
		},
		{
			ID:         "art-3",
			CategoryID: "institutional",
			SdgNum:     17,
			Title:      "What is the World Trade Organization?",
			Summary:    "Overview of how international trade agreements and coalition rules shape sustainable development financing across economies.",
			Domain:     "wto.org",
			URL:        "https://www.wto.org/english/thewto_e/whatis_e/whatis_e.htm",
		},
		{
			ID:         "art-4",
			CategoryID: "life-conditions",
			SdgNum:     6,
			Title:      "WHO Drinking-Water Quality & Safety",
			Summary:    "Why microbiologically safe water and routine community testing remain the strongest barrier against waterborne disease.",
			Domain:     "who.int",
			URL:        "https://www.who.int/news-room/fact-sheets/detail/drinking-water",
		},
		{
			ID:         "art-5",
			CategoryID: "life-conditions",
			SdgNum:     7,
			Title:      "Tracking SDG 7: The Energy Progress Report",
			Summary:    "Global data on universal electricity access, renewable generation growth, and energy efficiency improvements.",
			Domain:     "iea.org",
			URL:        "https://www.iea.org/topics/sdg7",
		},
		{
			ID:         "art-6",
			CategoryID: "life-conditions",
			SdgNum:     11,
			Title:      "Making Cities Inclusive, Safe, and Resilient",
			Summary:    "How transit-oriented urban design and accessible green infrastructure lower urban heat and emissions.",
			Domain:     "unhabitat.org",
			URL:        "https://unhabitat.org/",
		},
		{
			ID:         "art-7",
			CategoryID: "human-social",
			SdgNum:     2,
			Title:      "The State of Food Security and Nutrition",
			Summary:    "Key drivers of global food insecurity and how sustainable agricultural practices strengthen rural livelihoods.",
			Domain:     "fao.org",
			URL:        "https://www.fao.org/publications/sofi/en/",
		},
		{
			ID:         "art-8",
			CategoryID: "economic",
			SdgNum:     12,
			Title:      "Circular Economy Principles in Practice",
			Summary:    "Designing out waste, keeping materials in use, and regenerating natural systems across modern value chains.",
			Domain:     "ellenmacarthurfoundation.org",
			URL:        "https://www.ellenmacarthurfoundation.org/",
		},
		{
			ID:         "art-9",
			CategoryID: "biosphere",
			SdgNum:     13,
			Title:      "Climate Action: Science and Solutions",
			Summary:    "Summary of global emissions pathways and practical mitigation steps for organisations and communities.",
			Domain:     "un.org",
			URL:        "https://www.un.org/en/climatechange",
		},
	}
}

// StaticCorpus implements HelpSearcher and ResourceFinder over the versioned reviewed dataset.
type StaticCorpus struct {
	entries  []HelpEntry
	articles []ArticleResource
}

// NewStaticCorpus constructs the versioned read-only help, glossary, and articles reader.
func NewStaticCorpus() *StaticCorpus {
	return &StaticCorpus{
		entries:  reviewedHelpEntries(),
		articles: CuratedArticles(),
	}
}

func reviewedHelpEntries() []HelpEntry {
	return []HelpEntry{
		{
			ID:             "help-start",
			Language:       "English",
			Topic:          "where_to_start",
			Kind:           "help",
			Title:          "Where to start",
			ApprovedText:   "Start with the Starter Quiz to check your current sustainability knowledge, then choose any of the 17 SDG topic quizzes from the Quizzes catalogue.",
			DestinationKey: DestStarterQuiz,
			Keywords:       []string{"start", "begin", "first", "new", "starter"},
		},
		{
			ID:             "help-past-results",
			Language:       "English",
			Topic:          "past_results",
			Kind:           "help",
			Title:          "Review past results",
			ApprovedText:   "Open Past results, select any completed attempt, and scroll to Review your answers to see your choice, the correct answer, and any reviewed explanation or source.",
			DestinationKey: DestPastResults,
			Keywords:       []string{"past", "result", "results", "review", "wrong", "mistake", "history", "explanation"},
		},
		{
			ID:             "help-resume-draft",
			Language:       "English",
			Topic:          "resume_draft",
			Kind:           "help",
			Title:          "Continue a saved quiz",
			ApprovedText:   "Open Quizzes and select the topic you paused. Your saved answers remain available on the quiz overview so you can resume where you left off.",
			DestinationKey: DestQuizzes,
			Keywords:       []string{"resume", "continue", "saved", "draft", "paused"},
		},
		{
			ID:             "help-quiz-format",
			Language:       "English",
			Topic:          "quiz_format",
			Kind:           "help",
			Title:          "How quizzes work",
			ApprovedText:   "Sustainability Quiz quizzes use multiple-choice questions with no time limit. Select one answer per question; after you submit, you can review your answers and any approved explanations.",
			DestinationKey: DestQuizzes,
			Keywords:       []string{"format", "how", "work", "multiple", "choice", "time", "limit", "question"},
		},
		{
			ID:             "help-quiz-builder",
			Language:       "English",
			Topic:          "quiz_builder",
			Kind:           "help",
			Title:          "Using Quiz Builder",
			ApprovedText:   "Assessment questions are authored and maintained by the content team. Authorised company administrators can assemble custom quizzes from the verified question bank in Quiz Builder.",
			DestinationKey: DestQuizBuilder,
			Keywords:       []string{"builder", "custom", "author", "create"},
		},
		{
			ID:             "help-manage-users",
			Language:       "English",
			Topic:          "manage_users",
			Kind:           "help",
			Title:          "Manage users",
			ApprovedText:   "Individual answers and colleague scores are not available through Sustainability Quiz Help. If you manage a group, open Manage users to view the cohort options available for your role.",
			DestinationKey: DestManageUsers,
			Keywords:       []string{"manage", "users", "team", "cohort", "colleague"},
		},
		{
			ID:             "glossary-biodiversity",
			Language:       "English",
			Topic:          "glossary_biodiversity",
			Kind:           "glossary",
			Title:          "Biodiversity",
			ApprovedText:   "Biodiversity means the variety of living things in a place, including plants, animals, and ecosystems.",
			DestinationKey: DestArticles,
			Keywords:       []string{"biodiversity"},
		},
		{
			ID:             "glossary-sdgs",
			Language:       "English",
			Topic:          "glossary_sdgs",
			Kind:           "glossary",
			Title:          "Sustainable Development Goals (SDGs)",
			ApprovedText:   "The 17 Sustainable Development Goals are internationally agreed 2030 targets covering social, economic, and environmental sustainability.",
			DestinationKey: DestQuizzes,
			Keywords:       []string{"sdg", "sdgs", "sustainable development"},
		},
		{
			ID:             "glossary-circular-economy",
			Language:       "English",
			Topic:          "glossary_circular_economy",
			Kind:           "glossary",
			Title:          "Circular economy",
			ApprovedText:   "A circular economy keeps products and materials in use longer through repair, reuse, and waste reduction.",
			DestinationKey: DestArticles,
			Keywords:       []string{"circular", "circular economy"},
		},
		{
			ID:             "glossary-freshwater-withdrawal",
			Language:       "English",
			Topic:          "glossary_freshwater_withdrawal",
			Kind:           "glossary",
			Title:          "Freshwater withdrawal",
			ApprovedText:   "Withdrawal measures the volume drawn from a freshwater source, including water later returned.",
			DestinationKey: DestArticles,
			Keywords:       []string{"freshwater", "withdrawal"},
		},
	}
}

func (c *StaticCorpus) SearchHelp(_ context.Context, topic string, _ string) ([]HelpEntry, error) {
	q := strings.TrimSpace(strings.ToLower(topic))
	if q == "" {
		return nil, nil
	}
	res := make([]HelpEntry, 0, 3)
	for _, entry := range c.entries {
		if entry.Topic == q || entry.ID == q {
			res = append(res, entry)
			continue
		}
		for _, kw := range entry.Keywords {
			if strings.Contains(q, kw) || strings.Contains(kw, q) {
				res = append(res, entry)
				break
			}
		}
	}
	return res, nil
}

func (c *StaticCorpus) FindResourcesByGoal(_ context.Context, sdgNum int) ([]ArticleResource, error) {
	if sdgNum < 1 || sdgNum > 17 {
		return nil, nil
	}
	res := make([]ArticleResource, 0)
	for _, art := range c.articles {
		if art.SdgNum == sdgNum {
			res = append(res, art)
		}
	}
	return res, nil
}
