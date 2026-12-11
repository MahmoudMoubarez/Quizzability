package scoring

import (
	"fmt"
	"sort"
)

type BandConfig struct {
	PassingThreshold int `json:"passingThreshold"`
	MidBandThreshold int `json:"midBandThreshold"`
	TopBandThreshold int `json:"topBandThreshold"`
	PassPoints       int `json:"passPoints"`
	MidPoints        int `json:"midPoints"`
	TopPoints        int `json:"topPoints"`
}

func DefaultBandConfig() BandConfig {
	return BandConfig{
		PassingThreshold: 60,
		MidBandThreshold: 80,
		TopBandThreshold: 90,
		PassPoints:       10,
		MidPoints:        11,
		TopPoints:        12,
	}
}

// ValidateBandConfig ensures thresholds are ordered within [0, 100] and points are positive and strictly increasing.
func ValidateBandConfig(cfg BandConfig) error {
	if cfg.PassingThreshold < 0 || cfg.PassingThreshold > 100 ||
		cfg.MidBandThreshold < 0 || cfg.MidBandThreshold > 100 ||
		cfg.TopBandThreshold < 0 || cfg.TopBandThreshold > 100 {
		return fmt.Errorf("invalid leaderboard_settings: thresholds must be between 0 and 100")
	}
	if !(cfg.PassingThreshold <= cfg.MidBandThreshold && cfg.MidBandThreshold <= cfg.TopBandThreshold) {
		return fmt.Errorf("invalid leaderboard_settings: thresholds must be ordered (passing <= mid <= top)")
	}
	if cfg.PassPoints <= 0 || cfg.MidPoints <= 0 || cfg.TopPoints <= 0 {
		return fmt.Errorf("invalid leaderboard_settings: points must be positive")
	}
	if !(cfg.PassPoints < cfg.MidPoints && cfg.MidPoints < cfg.TopPoints) {
		return fmt.Errorf("invalid leaderboard_settings: points must be strictly increasing (pass < mid < top)")
	}
	return nil
}

func CalculateBandPoints(exactPct float64, cfg BandConfig) int {
	if exactPct < float64(cfg.PassingThreshold) {
		return 0
	}
	if exactPct < float64(cfg.MidBandThreshold) {
		return cfg.PassPoints
	}
	if exactPct < float64(cfg.TopBandThreshold) {
		return cfg.MidPoints
	}
	return cfg.TopPoints
}

func ExactPercentage(correctCount, scoredTotal int) float64 {
	if scoredTotal <= 0 {
		return 0
	}
	return (float64(correctCount) / float64(scoredTotal)) * 100.0
}

func IsConfirmedPerfect(correctCount, scoredTotal int) bool {
	return scoredTotal > 0 && correctCount == scoredTotal
}

type AttemptScore struct {
	UserID       string
	SdgNum       int
	CorrectCount int
	ScoredTotal  int
}

type MemberInfo struct {
	UserID   string
	Name     string
	Initials string
}

type LeaderboardRow struct {
	UserID   string `json:"userId"`
	Name     string `json:"name"`
	Initials string `json:"initials"`
	Points   int    `json:"points"`
	Rank     int    `json:"rank"`
	IsSelf   bool   `json:"isSelf"`
}

// ComputeLeaderboard derives 1 highest-score award per SDG per learner using current BandConfig.
func ComputeLeaderboard(members []MemberInfo, attempts []AttemptScore, selfID string, cfg BandConfig) []LeaderboardRow {
	bestPct := make(map[string]map[int]float64)
	for _, att := range attempts {
		if att.SdgNum < 1 || att.SdgNum > 17 || att.ScoredTotal <= 0 {
			continue
		}
		if _, ok := bestPct[att.UserID]; !ok {
			bestPct[att.UserID] = make(map[int]float64)
		}
		pct := ExactPercentage(att.CorrectCount, att.ScoredTotal)
		if existing, exists := bestPct[att.UserID][att.SdgNum]; !exists || pct > existing {
			bestPct[att.UserID][att.SdgNum] = pct
		}
	}

	rows := make([]LeaderboardRow, 0, len(members))
	for _, m := range members {
		totalPts := 0
		for _, pct := range bestPct[m.UserID] {
			totalPts += CalculateBandPoints(pct, cfg)
		}
		rows = append(rows, LeaderboardRow{
			UserID:   m.UserID,
			Name:     m.Name,
			Initials: m.Initials,
			Points:   totalPts,
			IsSelf:   m.UserID == selfID,
		})
	}

	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Points != rows[j].Points {
			return rows[i].Points > rows[j].Points
		}
		if rows[i].IsSelf != rows[j].IsSelf {
			return rows[i].IsSelf
		}
		return rows[i].Name < rows[j].Name
	})

	for i := range rows {
		rows[i].Rank = i + 1
	}
	return rows
}
