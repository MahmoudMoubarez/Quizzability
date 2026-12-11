package db

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

func Connect(ctx context.Context, dsn string) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, fmt.Errorf("create pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	return pool, nil
}

func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	stmts := []string{
		`CREATE TABLE IF NOT EXISTS users (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			initials TEXT NOT NULL,
			email TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL,
			phone TEXT NOT NULL DEFAULT '',
			organisation TEXT NOT NULL DEFAULT '',
			website TEXT NOT NULL DEFAULT '',
			company_id TEXT NOT NULL,
			cohort TEXT NOT NULL DEFAULT 'Cohort A',
			role TEXT NOT NULL DEFAULT 'learner',
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email))`,
		`CREATE TABLE IF NOT EXISTS app_metadata (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS sessions (
			token TEXT PRIMARY KEY,
			user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			expires_at TIMESTAMPTZ NOT NULL
		)`,
		`DELETE FROM sessions WHERE expires_at <= NOW()`,
		`CREATE TABLE IF NOT EXISTS quizzes (
			id TEXT PRIMARY KEY,
			code TEXT NOT NULL,
			sdg_num INT,
			kind TEXT NOT NULL,
			title TEXT NOT NULL,
			short_title TEXT NOT NULL,
			overview_prompt TEXT NOT NULL,
			image_url TEXT NOT NULL DEFAULT '',
			fallback_label TEXT NOT NULL DEFAULT '',
			takeaway TEXT NOT NULL DEFAULT '',
			version INT NOT NULL DEFAULT 1,
			company_id TEXT,
			updated_at TEXT NOT NULL DEFAULT '',
			completions_label TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE TABLE IF NOT EXISTS quiz_questions (
			id TEXT PRIMARY KEY,
			quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
			position INT NOT NULL,
			area TEXT NOT NULL,
			sdg_num INT NOT NULL,
			prompt TEXT NOT NULL,
			options_json JSONB NOT NULL,
			correct_index INT NOT NULL,
			info_excerpt TEXT NOT NULL DEFAULT '',
			explanation TEXT NOT NULL DEFAULT '',
			source_excerpt TEXT NOT NULL DEFAULT '',
			source_title TEXT NOT NULL DEFAULT '',
			source_url TEXT NOT NULL DEFAULT '',
			bank_question_id TEXT NOT NULL DEFAULT ''
		)`,
		`ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS info_excerpt TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS source_excerpt TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS bank_question_id TEXT NOT NULL DEFAULT ''`,
		`CREATE TABLE IF NOT EXISTS question_bank (
			id TEXT PRIMARY KEY,
			sdg_num INT NOT NULL,
			sdg_label TEXT NOT NULL,
			area TEXT NOT NULL,
			prompt TEXT NOT NULL,
			options_json JSONB NOT NULL,
			correct_index INT NOT NULL,
			info_excerpt TEXT NOT NULL DEFAULT '',
			explanation TEXT NOT NULL DEFAULT '',
			source_excerpt TEXT NOT NULL DEFAULT '',
			source_title TEXT NOT NULL DEFAULT '',
			source_url TEXT NOT NULL DEFAULT '',
			provenance TEXT NOT NULL DEFAULT 'verified_bank'
		)`,
		`CREATE TABLE IF NOT EXISTS quiz_drafts (
			user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
			answers_json JSONB NOT NULL,
			current_index INT NOT NULL DEFAULT 0,
			quiz_version INT NOT NULL DEFAULT 1,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			PRIMARY KEY (user_id, quiz_id)
		)`,
		`ALTER TABLE quiz_drafts ADD COLUMN IF NOT EXISTS quiz_version INT NOT NULL DEFAULT 1`,
		`CREATE TABLE IF NOT EXISTS quiz_attempts (
			id TEXT PRIMARY KEY,
			user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			quiz_id TEXT NOT NULL,
			quiz_title TEXT NOT NULL,
			sdg_num INT,
			quiz_version INT NOT NULL DEFAULT 1,
			correct_count INT NOT NULL,
			scored_total INT NOT NULL,
			percentage INT NOT NULL,
			is_perfect BOOLEAN NOT NULL,
			answers_json JSONB NOT NULL,
			submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		`ALTER TABLE quiz_attempts DROP CONSTRAINT IF EXISTS quiz_attempts_quiz_id_fkey`,
		`CREATE INDEX IF NOT EXISTS idx_attempts_user_quiz ON quiz_attempts(user_id, quiz_id, submitted_at DESC)`,
		`CREATE TABLE IF NOT EXISTS leaderboard_settings (
			id INT PRIMARY KEY DEFAULT 1,
			passing_threshold INT NOT NULL DEFAULT 60,
			mid_band_threshold INT NOT NULL DEFAULT 80,
			top_band_threshold INT NOT NULL DEFAULT 90,
			pass_points INT NOT NULL DEFAULT 10,
			mid_points INT NOT NULL DEFAULT 11,
			top_points INT NOT NULL DEFAULT 12,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS presence_sessions (
			user_id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			initials TEXT NOT NULL,
			company_id TEXT NOT NULL,
			status_text TEXT NOT NULL,
			active_quiz_id TEXT,
			active_quiz_step TEXT,
			last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
	}

	for _, sql := range stmts {
		if _, err := pool.Exec(ctx, sql); err != nil {
			return fmt.Errorf("migrate stmt failed: %w\nSQL: %s", err, sql)
		}
	}
	return nil
}

type seedQuestion struct {
	ID            string
	Area          string
	SdgNum        int
	Prompt        string
	Options       []string
	CorrectIndex  int
	InfoExcerpt   string
	Explanation   string
	SourceExcerpt string
	SourceTitle   string
	SourceURL     string
}

// Practice examples use fictional scenarios and public goal names.
func practiceQuestions(goal int, title, area string) []seedQuestion {
	labels := []string{"households above the poverty line", "households with reliable access to food",
		"patients with access to preventive care", "students completing school", "women in leadership roles",
		"homes with safe drinking water", "electricity generated from renewables", "workers with safe contracts",
		"rural areas with reliable internet", "income growth among low-income residents", "homes near public transit",
		"materials reused by local businesses", "towns with climate adaptation plans", "protected coastal habitats",
		"restored forest habitats", "public decisions with published minutes", "cross-border research partnerships"}
	indicator := labels[goal-1]
	choices := []string{"office stationery orders", "the number of project meetings", "the length of each report"}
	answer := goal % len(choices)
	choices[answer] = indicator
	return []seedQuestion{
		{ID: fmt.Sprintf("practice-%d-1", goal), Area: area, SdgNum: goal,
			Prompt:  fmt.Sprintf("Which measure would help a town track progress on %s?", title),
			Options: choices, CorrectIndex: answer, Explanation: "A useful indicator for this goal is " + indicator + "."},
		{ID: fmt.Sprintf("practice-%d-2", goal), Area: area, SdgNum: goal,
			Prompt:       fmt.Sprintf("A team tracks %s. How can it measure change after a new program?", indicator),
			Options:      []string{"Count only the launch attendees", "Compare the same measure before and after the program", "Report the budget alone"},
			CorrectIndex: 1, Explanation: "A consistent baseline makes changes measurable."},
		{ID: fmt.Sprintf("practice-%d-3", goal), Area: area, SdgNum: goal,
			Prompt:       fmt.Sprintf("The city average for %s improved. What would show whether every district benefited?", indicator),
			Options:      []string{"Compare changes district by district", "Round the average to a whole number", "Count project staff"},
			CorrectIndex: 0, Explanation: "Comparing districts can reveal gaps hidden by the city average."},
	}
}

func seedQuestionBankAndBackfill(ctx context.Context, pool *pgxpool.Pool, bank []seedQuestion) error {
	for _, b := range bank {
		optsBytes, _ := json.Marshal(b.Options)
		if _, err := pool.Exec(ctx, `
			INSERT INTO question_bank (id, sdg_num, sdg_label, area, prompt, options_json, correct_index, info_excerpt, explanation, source_excerpt, source_title, source_url, provenance)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'practice')
			ON CONFLICT (id) DO NOTHING
		`, b.ID, b.SdgNum, fmt.Sprintf("SDG %d", b.SdgNum), b.Area, b.Prompt, optsBytes, b.CorrectIndex, b.InfoExcerpt, b.Explanation, b.SourceExcerpt, b.SourceTitle, b.SourceURL); err != nil {
			return fmt.Errorf("seed question_bank %s: %w", b.ID, err)
		}
	}

	// Backfill bank_question_id on existing quiz_questions ONLY where prompt, ordered options,
	// and correct_index uniquely identify exactly one canonical bank item.
	if _, err := pool.Exec(ctx, `
		WITH unique_matches AS (
			SELECT qq.id AS question_id, MIN(qb.id) AS bank_id
			FROM quiz_questions qq
			JOIN question_bank qb
			  ON qq.prompt = qb.prompt
			 AND qq.options_json = qb.options_json
			 AND qq.correct_index = qb.correct_index
			WHERE qq.bank_question_id = ''
			GROUP BY qq.id
			HAVING COUNT(*) = 1
		)
		UPDATE quiz_questions qq
		SET bank_question_id = um.bank_id
		FROM unique_matches um
		WHERE qq.id = um.question_id
	`); err != nil {
		return fmt.Errorf("backfill bank_question_id: %w", err)
	}
	return nil
}

func Seed(ctx context.Context, pool *pgxpool.Pool) error {
	// Default leaderboard settings
	if _, err := pool.Exec(ctx, `
		INSERT INTO leaderboard_settings (id, passing_threshold, mid_band_threshold, top_band_threshold, pass_points, mid_points, top_points)
		VALUES (1, 60, 80, 90, 10, 11, 12)
		ON CONFLICT (id) DO NOTHING
	`); err != nil {
		return err
	}

	var seeded bool
	if err := pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM app_metadata WHERE key='initial_seed_v1')").Scan(&seeded); err != nil || seeded {
		return err
	}

	sdgDefs := []struct {
		num                           int
		title, area, prompt, takeaway string
	}{
		{1, "No Poverty", "Economic Development", "Explore how fair wages and access to services can help people move out of poverty.", "Ending extreme poverty requires both income resilience and reliable access to healthcare, education, and social safety nets. #SDG1"},
		{2, "Zero Hunger", "Human and Social Growth", "Learn how farming practices can protect harvests and help people get enough nutritious food.", "Resilient local food systems and reduced food waste are essential to achieving Zero Hunger worldwide. #SDG2"},
		{3, "Good Health & Well-being", "Human and Social Growth", "See how regular health checks, clean surroundings and mental health support help communities stay healthy.", "Preventive care and clean air and water are the foundation of healthy, thriving communities. #SDG3"},
		{4, "Quality Education", "Human and Social Growth", "Explore how access to education helps people build skills and find more opportunities throughout life.", "Inclusive, lifelong education empowers people to build fairer and more sustainable futures. #SDG4"},
		{5, "Gender Equality", "Human and Social Growth", "Explore why fair pay and equal opportunities to lead matter at work and in the wider community.", "Equal representation and fair pay strengthen both workplace performance and community resilience. #SDG5"},
		{6, "Clean Water & Sanitation", "Life Conditions", "Learn what makes drinking water safe and why testing matters at home and at work.", "Clear water can still contain harmful microbes — regular water quality testing and maintenance are essential to confirm drinking water is truly safe. #SDG6 #CleanWater"},
		{7, "Affordable & Clean Energy", "Life Conditions", "Explore how renewable power, efficient electricity networks and cleaner ways to cook can improve access to energy.", "Combining energy efficiency with renewable generation is the fastest path to affordable, low-carbon power. #SDG7"},
		{8, "Decent Work & Growth", "Economic Development", "Learn what safe working conditions and fair pay mean for the people who make and deliver the products we use.", "Sustainable economic growth depends on safe working conditions, fair wages, and decent employment for all. #SDG8"},
		{9, "Industry & Infrastructure", "Economic Development", "See how reliable transport and cleaner ways to make products can cut pollution and improve access to services.", "Resilient, low-carbon infrastructure unlocks inclusive innovation for communities and businesses alike. #SDG9"},
		{10, "Reduced Inequalities", "Economic Development", "Explore how fair policies and access to services such as banking can give more people a chance to get ahead.", "Reducing inequalities within and among countries builds stronger, more cohesive societies. #SDG10"},
		{11, "Sustainable Cities", "Life Conditions", "Learn how public transport, parks and safe housing make growing cities better places to live.", "Walkable neighborhoods, reliable public transit, and green spaces make cities healthier and more climate-resilient. #SDG11"},
		{12, "Responsible Consumption", "Economic Development", "See how designing products to last, repairing them and wasting less food can save resources.", "Circular product design and waste reduction let us meet daily needs without exhausting natural resources. #SDG12"},
		{13, "Climate Action", "Wildlife and the Biosphere", "Explore how workplaces can cut emissions and prepare for changes such as extreme heat or flooding.", "Rapid emissions cuts paired with local climate adaptation protect both people and ecosystems. #SDG13"},
		{14, "Life Below Water", "Wildlife and the Biosphere", "Learn how fishing responsibly and reducing plastic waste can help protect ocean life.", "Healthy oceans regulate our climate and sustain billions of people — cutting marine pollution is vital. #SDG14"},
		{15, "Life on Land", "Wildlife and the Biosphere", "Explore how restoring forests and wetlands helps protect wildlife, soil and water.", "Protecting biodiversity and restoring forests keeps soils fertile, water clean, and ecosystems resilient. #SDG15"},
		{16, "Peace & Strong Institutions", "Institutional Dynamics", "Learn how open decisions and clear responsibilities help people hold organisations to account.", "Transparent, accountable institutions build the public trust needed for long-term sustainability. #SDG16"},
		{17, "Partnerships for the Goals", "Institutional Dynamics", "See how governments, businesses and communities can share information and funding to make progress on sustainability.", "No single organisation can deliver the 2030 Agenda alone — cross-sector partnerships multiply impact. #SDG17"},
	}

	var bank, starter, final []seedQuestion
	for _, s := range sdgDefs {
		pad := fmt.Sprintf("%02d", s.num)
		sdgNum := s.num
		qs := practiceQuestions(s.num, s.title, s.area)
		bank = append(bank, qs...)
		final = append(final, qs[0])
		if s.num <= 5 {
			starter = append(starter, qs[1])
		}
		if err := insertQuizWithQuestions(ctx, pool, quizSeed{
			id: fmt.Sprintf("sdg-%d", s.num), code: pad, sdgNum: &sdgNum, kind: "sdg",
			title: s.title, shortTitle: s.title, prompt: s.prompt,
			fallbackLabel: fmt.Sprintf("Goal %d · %s", s.num, s.title),
			takeaway:      s.takeaway, questions: qs,
		}, fmt.Sprintf("sdg%d", s.num)); err != nil {
			return err
		}
	}

	if err := insertQuizWithQuestions(ctx, pool, quizSeed{
		id: "starter", code: "00", kind: "starter", title: "Starter Quiz", shortTitle: "Starter Quiz",
		prompt: "Try five practice questions about measuring progress.", fallbackLabel: "Starter Quiz", questions: starter,
	}, "starter"); err != nil {
		return err
	}
	if err := insertQuizWithQuestions(ctx, pool, quizSeed{
		id: "final", code: "F", kind: "final", title: "Final Quiz", shortTitle: "Final Quiz",
		prompt: "Review all 17 goals.", fallbackLabel: "Final Quiz", questions: final,
	}, "final"); err != nil {
		return err
	}
	if err := seedQuestionBankAndBackfill(ctx, pool, bank); err != nil {
		return err
	}
	_, err := pool.Exec(ctx, "INSERT INTO app_metadata (key,value) VALUES ('initial_seed_v1','done') ON CONFLICT (key) DO NOTHING")
	return err
}

type quizSeed struct {
	id, code, kind, title, shortTitle, prompt, imageURL, fallbackLabel, takeaway string
	sdgNum                                                                       *int
	companyID                                                                    *string
	updatedAt, completionsLabel                                                  string
	questions                                                                    []seedQuestion
}

func insertQuizWithQuestions(ctx context.Context, pool *pgxpool.Pool, q quizSeed, qPrefix string) error {
	if _, err := pool.Exec(ctx, `
		INSERT INTO quizzes (id, code, sdg_num, kind, title, short_title, overview_prompt, image_url, fallback_label, takeaway, version, company_id, updated_at, completions_label)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1,$11,$12,$13)
		ON CONFLICT (id) DO NOTHING
	`, q.id, q.code, q.sdgNum, q.kind, q.title, q.shortTitle, q.prompt, q.imageURL, q.fallbackLabel, q.takeaway, q.companyID, q.updatedAt, q.completionsLabel); err != nil {
		return err
	}

	for idx, item := range q.questions {
		qid := item.ID
		if q.kind != "sdg" {
			qid = fmt.Sprintf("%s-q%d", qPrefix, idx+1)
		}
		optsBytes, _ := json.Marshal(item.Options)
		if _, err := pool.Exec(ctx, `
			INSERT INTO quiz_questions (id, quiz_id, position, area, sdg_num, prompt, options_json, correct_index, info_excerpt, explanation, source_excerpt, source_title, source_url)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
			ON CONFLICT (id) DO NOTHING
		`, qid, q.id, idx, item.Area, item.SdgNum, item.Prompt, optsBytes, item.CorrectIndex, item.InfoExcerpt, item.Explanation, item.SourceExcerpt, item.SourceTitle, item.SourceURL); err != nil {
			return err
		}
	}
	return nil
}
