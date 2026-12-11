/**
 * Typed API contracts at the Go API <-> React Frontend boundary.
 */

export type UserRole = 'admin' | 'learner';

export type SupportedLanguage =
  | 'English'
  | 'Português'
  | 'Español'
  | 'Deutsch'
  | 'Polski';

export interface AuthUser {
  id: string;
  name: string;
  initials: string;
  email: string;
  phone: string;
  organisation: string;
  website: string;
  companyId: string;
  cohort: string;
  role: UserRole;
}

export type QuizKind = 'starter' | 'sdg' | 'final' | 'custom';

/**
 * Learner-only question DTO returned in /api/bootstrap.
 * Structurally omits correctIndex, explanation, sourceExcerpt, sourceTitle, and sourceUrl.
 */
export interface QuizQuestion {
  id: string;
  area: string;
  sdgNum: number;
  prompt: string;
  options: string[];
  infoExcerpt?: string;
}

export interface QuizDefinition {
  id: string;
  code: string; // e.g., "00", "01".."17", "75", "C1"
  sdgNum?: number; // 1..17 for SDG quizzes
  kind: QuizKind;
  title: string;
  shortTitle: string;
  questionCount: number;
  overviewPrompt: string;
  imageUrl?: string;
  fallbackLabel: string;
  takeaway?: string;
  questions: QuizQuestion[];
  version: number;
  updatedAt?: string;
  completionsLabel?: string;
}

export interface QuizDraft {
  quizId: string;
  answers: Record<string, number>; // questionId -> selected option index
  currentIndex: number;
  quizVersion?: number;
  incompatible?: boolean;
  updatedAt: string;
}

export interface RecordedAnswer {
  questionId: string;
  prompt: string;
  area: string;
  selectedIndex: number;
  selectedText: string;
  correctIndex: number;
  correctText: string;
  isCorrect: boolean;
  explanation?: string;
  sourceExcerpt?: string;
  sourceTitle?: string;
  sourceUrl?: string;
}

/**
 * Attempt summary returned in /api/bootstrap (omits recorded answers).
 */
export interface QuizAttemptSummary {
  id: string;
  quizId: string;
  quizTitle: string;
  sdgNum?: number;
  quizVersion: number;
  submittedAt: string; // ISO string
  correctCount: number;
  scoredTotal: number;
  percentage: number; // 0..100 integer rounded for display
  isPerfect: boolean; // confirmed correctCount === scoredTotal && scoredTotal > 0
}

/**
 * Owner-only full attempt snapshot returned by POST /api/attempts and GET /api/attempts/{attemptId}.
 */
export interface QuizAttempt extends QuizAttemptSummary {
  answers: RecordedAnswer[];
}

export interface LeaderboardBandConfig {
  passingThreshold: number; // default 60
  midBandThreshold: number; // default 80
  topBandThreshold: number; // default 90
  passPoints: number; // default 10
  midPoints: number; // default 11
  topPoints: number; // default 12
}

export interface ProductRules {
  /** Fixed server-owned exact percentage threshold for social sharing (90% inclusive). */
  shareThreshold: number;
}

export interface PresenceMember {
  id: string;
  name: string;
  initials: string;
  companyId: string;
  statusText: string;
  activeQuizId?: string;
  activeQuizStep?: string;
  isDemo?: boolean;
}

export interface CohortMember {
  id: string;
  name: string;
  initials: string;
  email: string;
  cohort: string;
  companyId: string;
  /** Best eligible percentage per SDG number (1..17) */
  bestSdgPercentages: Record<number, number>;
}

export interface LeaderboardRow {
  userId: string;
  name: string;
  initials: string;
  points: number;
  rank: number;
  isSelf: boolean;
}

export interface ArticleCategory {
  id: string;
  title: string;
  sdgs: number[];
  range: string;
  countLabel: string;
  description: string;
  imageUrl?: string;
  fallbackLabel: string;
}

export interface ArticleItem {
  id: string;
  categoryId: string;
  sdgNum: number;
  title: string;
  summary: string;
  domain: string;
  url: string;
}

/**
 * Key-free question bank entry served to authorized editors via GET /api/builder/question-bank.
 */
export interface QuestionBankItem {
  id: string;
  sdgNum: number;
  sdgLabel: string;
  area: string;
  prompt: string;
  options: string[];
  infoExcerpt?: string;
}

export interface BuilderQuizQuestion {
  id: string;
  bankQuestionId?: string;
  isLegacy: boolean;
  sdgNum: number;
  area: string;
  prompt: string;
  options: string[];
  infoExcerpt?: string;
}

export interface BuilderSelection {
  kind: 'bank' | 'existing';
  id: string;
}

export type HelpScreen = 'catalogue' | 'overview' | 'result' | 'history' | 'articles';

export interface HelpLink {
  label: string;
  to?: string;
  url?: string;
  domain?: string;
  external?: boolean;
}

export interface HelpChatRequest {
  message: string;
  screen: HelpScreen;
  goal?: number;
  language?: string;
  previousIntent?: string;
  previousGoal?: number;
}

export interface HelpChatResponse {
  status: 'answer' | 'clarify' | 'out_of_scope' | 'unavailable';
  intent?: string;
  goal?: number;
  text: string;
  links?: HelpLink[];
  suggestions?: string[];
}
