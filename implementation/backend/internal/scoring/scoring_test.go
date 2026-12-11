package scoring

import "testing"

func TestBandBoundaries(t *testing.T) {
	cfg := DefaultBandConfig()
	cases := []struct {
		pct  float64
		want int
	}{
		{0, 0},
		{59.99, 0},
		{60.0, 10},
		{79.99, 10},
		{80.0, 11},
		{89.99, 11},
		{90.0, 12},
		{100.0, 12},
	}

	for _, tc := range cases {
		if got := CalculateBandPoints(tc.pct, cfg); got != tc.want {
			t.Errorf("CalculateBandPoints(%.2f) = %d, want %d", tc.pct, got, tc.want)
		}
	}
}

func TestConfirmedPerfect(t *testing.T) {
	if IsConfirmedPerfect(0, 0) {
		t.Fatal("0/0 must not be confirmed perfect")
	}
	if IsConfirmedPerfect(199, 200) {
		t.Fatal("99.5% (rounds to 100%) must not be confirmed perfect")
	}
	if !IsConfirmedPerfect(5, 5) {
		t.Fatal("5/5 must be confirmed perfect")
	}
}

func TestLeaderboardBestScoreAndRetakeLower(t *testing.T) {
	cfg := DefaultBandConfig()
	members := []MemberInfo{
		{UserID: "u1", Name: "Alice", Initials: "AL"},
		{UserID: "u2", Name: "Bob", Initials: "BO"},
	}
	attempts := []AttemptScore{
		{UserID: "u1", SdgNum: 6, CorrectCount: 5, ScoredTotal: 5}, // 100% -> 12 pts
		{UserID: "u1", SdgNum: 6, CorrectCount: 1, ScoredTotal: 5}, // lower retake -> must keep 12 pts
		{UserID: "u2", SdgNum: 6, CorrectCount: 3, ScoredTotal: 5}, // 60% -> 10 pts
	}

	rows := ComputeLeaderboard(members, attempts, "u1", cfg)
	if len(rows) != 2 {
		t.Fatalf("expected 2 rows, got %d", len(rows))
	}
	if rows[0].UserID != "u1" || rows[0].Points != 12 || rows[0].Rank != 1 {
		t.Errorf("unexpected top row: %+v", rows[0])
	}
	if rows[1].UserID != "u2" || rows[1].Points != 10 || rows[1].Rank != 2 {
		t.Errorf("unexpected second row: %+v", rows[1])
	}

	// Threshold change recalculates derived points without mutating attempts
	stricter := cfg
	stricter.PassingThreshold = 70
	rowsStrict := ComputeLeaderboard(members, attempts, "u1", stricter)
	if rowsStrict[1].Points != 0 {
		t.Errorf("expected Bob (60%%) to drop to 0 pts when threshold=70, got %d", rowsStrict[1].Points)
	}
}
