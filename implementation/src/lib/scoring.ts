import type {
  CohortMember,
  LeaderboardBandConfig,
  LeaderboardRow,
  PresenceMember,
  QuizAttemptSummary,
} from '../types/api';

export const DEFAULT_BAND_CONFIG: LeaderboardBandConfig = {
  passingThreshold: 60,
  midBandThreshold: 80,
  topBandThreshold: 90,
  passPoints: 10,
  midPoints: 11,
  topPoints: 12,
};

/**
 * Derive SDG leaderboard points from a percentage score using current settings.
 * Below 60%: 0 pts | 60%..79.9%: 10 pts | 80%..89.9%: 11 pts | 90%..100%: 12 pts
 */
export function calculateBandPoints(
  percentage: number,
  config: LeaderboardBandConfig = DEFAULT_BAND_CONFIG
): number {
  if (percentage < config.passingThreshold) return 0;
  if (percentage < config.midBandThreshold) return config.passPoints;
  if (percentage < config.topBandThreshold) return config.midPoints;
  return config.topPoints;
}

/**
 * Derive exact percentage (0..100) from raw correct/total counts.
 */
export function computeExactPercentage(correctCount: number, scoredTotal: number): number {
  if (scoredTotal <= 0) return 0;
  return (correctCount / scoredTotal) * 100;
}

/**
 * Format exact percentage clearly near thresholds so 59.9% never displays as 60%.
 */
export function formatExactPercentage(exactPct: number): string {
  const rounded = Math.round(exactPct);
  if (Math.abs(exactPct - rounded) < 0.05) {
    return `${rounded}%`;
  }
  return `${Math.floor(exactPct * 10) / 10}%`;
}

/**
 * Confirmed perfect result: every scored item was answered correctly.
 * Prevents rounded 99.6% -> 100% from triggering Share a takeaway.
 */
export function isConfirmedPerfect(correctCount: number, scoredTotal: number): boolean {
  return scoredTotal > 0 && correctCount === scoredTotal;
}

/**
 * For a learner's attempts, compute the best eligible score percentage per SDG (1..17).
 */
export function computeBestSdgScores(
  attempts: QuizAttemptSummary[],
  config: LeaderboardBandConfig = DEFAULT_BAND_CONFIG
): Record<number, {
  bestPct: number;
  bestCorrect: number;
  scoredTotal: number;
  points: number;
  passed: boolean;
}> {
  const bestBySdg: Record<
    number,
    { bestPct: number; bestCorrect: number; scoredTotal: number; points: number; passed: boolean }
  > = {};

  for (const att of attempts) {
    if (!att.sdgNum) continue;
    const exactPct = computeExactPercentage(att.correctCount, att.scoredTotal);
    const existing = bestBySdg[att.sdgNum];
    if (!existing || exactPct > existing.bestPct) {
      const pts = calculateBandPoints(exactPct, config);
      bestBySdg[att.sdgNum] = {
        bestPct: exactPct,
        bestCorrect: att.correctCount,
        scoredTotal: att.scoredTotal,
        points: pts,
        passed: exactPct >= config.passingThreshold,
      };
    }
  }

  return bestBySdg;
}

/**
 * Sum total cohort points across all eligible SDGs (1 award per SDG, highest score counts).
 */
export function computeTotalSdgPoints(
  bestSdgPercentages: Record<number, number>,
  config: LeaderboardBandConfig = DEFAULT_BAND_CONFIG
): number {
  return Object.values(bestSdgPercentages).reduce(
    (sum, pct) => sum + calculateBandPoints(pct, config),
    0
  );
}

/**
 * Build sorted cohort leaderboard combining cohort members and the current learner's live attempts.
 */
export function buildCohortLeaderboard(
  cohortMembers: CohortMember[],
  selfId: string,
  selfName: string,
  selfInitials: string,
  selfAttempts: QuizAttemptSummary[],
  config: LeaderboardBandConfig = DEFAULT_BAND_CONFIG
): LeaderboardRow[] {
  const selfBest = computeBestSdgScores(selfAttempts);
  const selfPctMap: Record<number, number> = {};
  for (const [sdgKey, info] of Object.entries(selfBest)) {
    selfPctMap[Number(sdgKey)] = info.bestPct;
  }
  const selfPoints = computeTotalSdgPoints(selfPctMap, config);

  const rows: Omit<LeaderboardRow, 'rank'>[] = cohortMembers
    .filter((m) => m.id !== selfId)
    .map((m) => ({
      userId: m.id,
      name: m.name,
      initials: m.initials,
      points: computeTotalSdgPoints(m.bestSdgPercentages, config),
      isSelf: false,
    }));

  rows.push({
    userId: selfId,
    name: selfName,
    initials: selfInitials,
    points: selfPoints,
    isSelf: true,
  });

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return rows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}

export interface ProgressComparison {
  hasComparison: boolean;
  firstAttempt?: QuizAttemptSummary;
  latestAttempt?: QuizAttemptSummary;
  deltaCorrect?: number;
  isViewingOlder: boolean;
}

/**
 * Compare earliest and latest comparable completed attempts (same quizId & quizVersion).
 */
export function computePersonalProgress(
  viewedAttempt: QuizAttemptSummary,
  allAttempts: QuizAttemptSummary[]
): ProgressComparison {
  const comparable = allAttempts
    .filter(
      (a) => a.quizId === viewedAttempt.quizId && a.quizVersion === viewedAttempt.quizVersion
    )
    .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());

  if (comparable.length < 2) {
    return {
      hasComparison: false,
      isViewingOlder: false,
    };
  }

  const firstAttempt = comparable[0];
  const latestAttempt = comparable[comparable.length - 1];
  return {
    hasComparison: true,
    firstAttempt,
    latestAttempt,
    deltaCorrect: latestAttempt.correctCount - firstAttempt.correctCount,
    isViewingOlder: viewedAttempt.id !== latestAttempt.id,
  };
}

/**
 * Deduplicate presence members by user ID within the caller's company (and optional quizId).
 */
export function filterCompanyPresence(
  members: PresenceMember[],
  companyId: string,
  quizId?: string
): PresenceMember[] {
  const seen = new Set<string>();
  const result: PresenceMember[] = [];
  for (const m of members) {
    if (m.companyId !== companyId) continue;
    if (quizId && m.activeQuizId !== quizId) continue;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    result.push(m);
  }
  return result;
}

/**
 * Format avatar stack: up to 4 items. If > 4, show 3 initials + "+N".
 */
export function formatPresenceStack(members: PresenceMember[]): {
  visible: PresenceMember[];
  overflowCount: number;
} {
  if (members.length <= 4) {
    return { visible: members, overflowCount: 0 };
  }
  return {
    visible: members.slice(0, 3),
    overflowCount: members.length - 3,
  };
}
