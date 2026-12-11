package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
)

const clearSentinel = "[CLEAR]"

type dbQuestion struct {
	ID            string
	QuizTitle     string
	Position      int
	Prompt        string
	OptionsJSON   string
	Options       []string
	CorrectIndex  int
	InfoExcerpt   string
	Explanation   string
	SourceExcerpt string
	SourceTitle   string
	SourceURL     string
}

func (q dbQuestion) correctAnswerText() string {
	if q.CorrectIndex >= 0 && q.CorrectIndex < len(q.Options) {
		return q.Options[q.CorrectIndex]
	}
	return ""
}

func main() {
	_ = godotenv.Load(".env")

	exportPath := flag.String("export", "", "Path to write CSV review sheet of questions")
	importPath := flag.String("import", "", "Path to read reviewed CSV sheet and update approved notes/explanations")
	dryRun := flag.Bool("dry-run", true, "Preview import counts without modifying the database (set -dry-run=false to apply)")
	onlyMissing := flag.Bool("only-missing", false, "When exporting, include only questions with empty explanation")
	flag.Parse()

	if (*exportPath == "" && *importPath == "") || (*exportPath != "" && *importPath != "") {
		fmt.Println("Usage:")
		fmt.Println("  Export:         go run ./cmd/explanations -export review.csv [-only-missing]")
		fmt.Println("  Preview import: go run ./cmd/explanations -import review.csv -dry-run=true")
		fmt.Println("  Apply import:   go run ./cmd/explanations -import review.csv -dry-run=false")
		os.Exit(1)
	}

	dsn := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dsn == "" {
		log.Fatal("DATABASE_URL is required")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		log.Fatal("connect db")
	}
	defer pool.Close()

	if *exportPath != "" {
		if err := runExport(ctx, pool, *exportPath, *onlyMissing); err != nil {
			log.Fatal("export failed")
		}
		return
	}

	if err := runImport(ctx, pool, *importPath, *dryRun); err != nil {
		log.Fatal("import failed")
	}
}

func normalizeOptionsJSON(raw string) string {
	var opts []string
	if err := json.Unmarshal([]byte(raw), &opts); err != nil {
		return ""
	}
	norm, _ := json.Marshal(opts)
	return string(norm)
}

func validateSourceURL(raw string) error {
	if raw == "" || strings.EqualFold(raw, clearSentinel) {
		return nil
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return fmt.Errorf("invalid source_url %q (must be a valid https:// URL)", raw)
	}
	return nil
}

func resolveCell(present bool, cellVal, currentVal string) string {
	if !present {
		return currentVal
	}
	trimmed := strings.TrimSpace(cellVal)
	if trimmed == "" {
		return currentVal
	}
	if strings.EqualFold(trimmed, clearSentinel) {
		return ""
	}
	return trimmed
}

func loadAllQuestions(ctx context.Context, pool *pgxpool.Pool) ([]dbQuestion, map[string]dbQuestion, error) {
	rows, err := pool.Query(ctx, `
		SELECT qq.id, q.title, qq.position, qq.prompt, qq.options_json::text, qq.correct_index,
		       qq.info_excerpt, qq.explanation, qq.source_excerpt, qq.source_title, qq.source_url
		FROM quiz_questions qq
		JOIN quizzes q ON q.id = qq.quiz_id
		ORDER BY q.kind, COALESCE(q.sdg_num, 999), q.id, qq.position ASC
	`)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	list := make([]dbQuestion, 0)
	byID := make(map[string]dbQuestion)
	for rows.Next() {
		var item dbQuestion
		if err := rows.Scan(
			&item.ID, &item.QuizTitle, &item.Position, &item.Prompt,
			&item.OptionsJSON, &item.CorrectIndex,
			&item.InfoExcerpt, &item.Explanation, &item.SourceExcerpt,
			&item.SourceTitle, &item.SourceURL,
		); err != nil {
			return nil, nil, err
		}
		_ = json.Unmarshal([]byte(item.OptionsJSON), &item.Options)
		item.OptionsJSON = normalizeOptionsJSON(item.OptionsJSON)
		list = append(list, item)
		byID[item.ID] = item
	}
	return list, byID, nil
}

func runExport(ctx context.Context, pool *pgxpool.Pool, path string, onlyMissing bool) error {
	list, _, err := loadAllQuestions(ctx, pool)
	if err != nil {
		return err
	}

	f, err := os.Create(path)
	if err != nil {
		return err
	}
	defer f.Close()

	w := csv.NewWriter(f)
	header := []string{
		"question_id",
		"quiz_title",
		"question_number",
		"prompt",
		"options_json",
		"correct_answer",
		"info_excerpt",
		"info_review_status",
		"explanation",
		"source_excerpt",
		"source_title",
		"source_url",
		"review_status",
	}
	if err := w.Write(header); err != nil {
		return err
	}

	exported := 0
	for _, q := range list {
		if onlyMissing && strings.TrimSpace(q.Explanation) != "" {
			continue
		}
		afterStatus := "pending"
		if strings.TrimSpace(q.Explanation) != "" {
			afterStatus = "existing"
		}
		infoStatus := "pending"
		if strings.TrimSpace(q.InfoExcerpt) != "" {
			infoStatus = "existing"
		}
		row := []string{
			q.ID,
			q.QuizTitle,
			strconv.Itoa(q.Position + 1),
			q.Prompt,
			q.OptionsJSON,
			q.correctAnswerText(),
			q.InfoExcerpt,
			infoStatus,
			q.Explanation,
			q.SourceExcerpt,
			q.SourceTitle,
			q.SourceURL,
			afterStatus,
		}
		if err := w.Write(row); err != nil {
			return err
		}
		exported++
	}
	w.Flush()
	if err := w.Error(); err != nil {
		return err
	}
	fmt.Printf("Exported %d question(s)\n", exported)
	fmt.Printf("Tip: set info_review_status=approved for before-submit notes, review_status=approved for after-submit content, or %s to explicitly clear a field.\n", clearSentinel)
	return nil
}

func runImport(ctx context.Context, pool *pgxpool.Pool, path string, dryRun bool) error {
	_, byID, err := loadAllQuestions(ctx, pool)
	if err != nil {
		return err
	}

	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()

	r := csv.NewReader(f)
	records, err := r.ReadAll()
	if err != nil {
		return err
	}
	if len(records) < 2 {
		return fmt.Errorf("CSV has no data rows")
	}

	colIdx := make(map[string]int)
	for i, h := range records[0] {
		colIdx[strings.TrimSpace(strings.ToLower(h))] = i
	}
	required := []string{"question_id", "prompt", "options_json", "correct_answer", "review_status"}
	for _, col := range required {
		if _, ok := colIdx[col]; !ok {
			return fmt.Errorf("missing required column: %s", col)
		}
	}

	hasCol := func(col string) bool {
		_, ok := colIdx[col]
		return ok
	}

	type updateOp struct {
		id              string
		expectedPrompt  string
		expectedOpts    string
		expectedCorrect string
		updateInfo      bool
		infoExcerpt     string
		updateAfter     bool
		explanation     string
		sourceExcerpt   string
		sourceTitle     string
		sourceURL       string
	}

	seenIDs := make(map[string]bool)
	updates := make([]updateOp, 0)
	validationErrors := make([]string, 0)
	var skippedCount int

	for rowNum, rec := range records[1:] {
		lineNum := rowNum + 2
		get := func(col string) (string, bool) {
			idx, ok := colIdx[col]
			if !ok || idx >= len(rec) {
				return "", false
			}
			return strings.TrimSpace(rec[idx]), true
		}

		qid, _ := get("question_id")
		afterStatus, _ := get("review_status")
		infoStatus, _ := get("info_review_status")
		approveAfter := strings.EqualFold(afterStatus, "approved")
		approveInfo := strings.EqualFold(infoStatus, "approved")

		if !approveAfter && !approveInfo {
			skippedCount++
			continue
		}

		if qid == "" {
			validationErrors = append(validationErrors, fmt.Sprintf("[ROW %d] empty question_id", lineNum))
			continue
		}
		if seenIDs[qid] {
			validationErrors = append(validationErrors, fmt.Sprintf("[ROW %d] DUPLICATE question_id", lineNum))
			continue
		}
		seenIDs[qid] = true

		dbQ, ok := byID[qid]
		if !ok {
			validationErrors = append(validationErrors, fmt.Sprintf("[ROW %d] MISSING question_id", lineNum))
			continue
		}

		csvPrompt, _ := get("prompt")
		csvCorrect, _ := get("correct_answer")
		csvOptsRaw, _ := get("options_json")
		normCSVOpts := normalizeOptionsJSON(csvOptsRaw)

		if csvPrompt != strings.TrimSpace(dbQ.Prompt) ||
			normCSVOpts == "" ||
			normCSVOpts != dbQ.OptionsJSON ||
			csvCorrect != strings.TrimSpace(dbQ.correctAnswerText()) {
			validationErrors = append(validationErrors, fmt.Sprintf("[ROW %d] STALE/MISMATCHED content", lineNum))
			continue
		}

		op := updateOp{
			id:              qid,
			expectedPrompt:  csvPrompt,
			expectedOpts:    normCSVOpts,
			expectedCorrect: csvCorrect,
			updateInfo:      approveInfo,
			updateAfter:     approveAfter,
			infoExcerpt:     dbQ.InfoExcerpt,
			explanation:     dbQ.Explanation,
			sourceExcerpt:   dbQ.SourceExcerpt,
			sourceTitle:     dbQ.SourceTitle,
			sourceURL:       dbQ.SourceURL,
		}

		if approveInfo {
			val, present := get("info_excerpt")
			op.infoExcerpt = resolveCell(present && hasCol("info_excerpt"), val, dbQ.InfoExcerpt)
		}

		if approveAfter {
			expVal, expOk := get("explanation")
			seVal, seOk := get("source_excerpt")
			stVal, stOk := get("source_title")
			suVal, suOk := get("source_url")

			if suOk {
				if err := validateSourceURL(suVal); err != nil {
					validationErrors = append(validationErrors, fmt.Sprintf("[ROW %d] invalid field", lineNum))
					continue
				}
			}

			op.explanation = resolveCell(expOk && hasCol("explanation"), expVal, dbQ.Explanation)
			op.sourceExcerpt = resolveCell(seOk && hasCol("source_excerpt"), seVal, dbQ.SourceExcerpt)
			op.sourceTitle = resolveCell(stOk && hasCol("source_title"), stVal, dbQ.SourceTitle)
			op.sourceURL = resolveCell(suOk && hasCol("source_url"), suVal, dbQ.SourceURL)
		}

		updates = append(updates, op)
	}

	fmt.Printf("Import summary (dry-run=%v):\n", dryRun)
	fmt.Printf("  Approved rows ready to update: %d\n", len(updates))
	fmt.Printf("  Skipped (not approved):        %d\n", skippedCount)
	fmt.Printf("  Validation errors:             %d\n", len(validationErrors))
	for _, msg := range validationErrors {
		fmt.Println("  ERROR:", msg)
	}

	if len(validationErrors) > 0 {
		return fmt.Errorf("import aborted: %d validation error(s) found in approved rows", len(validationErrors))
	}

	if dryRun {
		fmt.Println("Dry-run passed with zero validation errors. Re-run with -dry-run=false to apply in a single transaction.")
		return nil
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	for _, op := range updates {
		// Recheck drift inside the apply transaction with row lock
		var livePrompt, liveOptsRaw string
		var liveCorrectIdx int
		if err := tx.QueryRow(ctx, `
			SELECT prompt, options_json::text, correct_index
			FROM quiz_questions
			WHERE id = $1
			FOR UPDATE
		`, op.id).Scan(&livePrompt, &liveOptsRaw, &liveCorrectIdx); err != nil {
			return fmt.Errorf("recheck %s: %w", op.id, err)
		}

		var liveOpts []string
		_ = json.Unmarshal([]byte(liveOptsRaw), &liveOpts)
		liveCorrectText := ""
		if liveCorrectIdx >= 0 && liveCorrectIdx < len(liveOpts) {
			liveCorrectText = strings.TrimSpace(liveOpts[liveCorrectIdx])
		}
		if strings.TrimSpace(livePrompt) != op.expectedPrompt ||
			normalizeOptionsJSON(liveOptsRaw) != op.expectedOpts ||
			liveCorrectText != op.expectedCorrect {
			return fmt.Errorf("drift detected inside transaction for %s; aborting entire import", op.id)
		}

		if _, err := tx.Exec(ctx, `
			UPDATE quiz_questions
			SET info_excerpt = $1,
			    explanation = $2,
			    source_excerpt = $3,
			    source_title = $4,
			    source_url = $5
			WHERE id = $6
		`, op.infoExcerpt, op.explanation, op.sourceExcerpt, op.sourceTitle, op.sourceURL, op.id); err != nil {
			return fmt.Errorf("update %s: %w", op.id, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}

	fmt.Printf("Committed %d approved question update(s) in a single transaction.\n", len(updates))
	return nil
}
