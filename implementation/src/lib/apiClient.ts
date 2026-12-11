import type {
  ArticleCategory,
  ArticleItem,
  AuthUser,
  BuilderQuizQuestion,
  BuilderSelection,
  CohortMember,
  HelpChatRequest,
  HelpChatResponse,
  LeaderboardBandConfig,
  LeaderboardRow,
  PresenceMember,
  ProductRules,
  QuestionBankItem,
  QuizAttempt,
  QuizAttemptSummary,
  QuizDefinition,
  QuizDraft,
  UserRole,
} from '../types/api';

// Discard credentials left by clients that used browser storage.
try {
  localStorage.removeItem('quizzability_auth_token');
  sessionStorage.removeItem('quizzability_auth_token');
} catch {
  // Storage may be disabled.
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function toFriendlyApiError(raw: string | undefined, status: number): string {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized.includes('already') && normalized.includes('email')) {
    return 'This email address is already in use.';
  }
  if (
    normalized.includes('invalid') &&
    (normalized.includes('credential') ||
      normalized.includes('password') ||
      normalized.includes('email'))
  ) {
    return 'Check your email address and password, then try again.';
  }
  if (normalized.includes('current password')) {
    return 'Your current password is incorrect.';
  }
  if (normalized.includes('unauthorized') || status === 401) {
    return 'Your session ended. Sign in again.';
  }
  if (status === 429) {
    return 'You’ve sent several help messages in a short time. Please wait a moment and try again.';
  }
  if (
    !raw ||
    normalized.includes('db ') ||
    normalized.includes('tx ') ||
    normalized.includes('hash') ||
    normalized.includes('invalid payload') ||
    normalized.includes('sql') ||
    status >= 500
  ) {
    return 'Something went wrong on our end. Please try again in a moment.';
  }
  return raw;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Quiz-Request': '1',
    ...(init.headers as Record<string, string> | undefined),
  };
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError(
      'Could not connect to the server. Check your connection and try again.',
      0
    );
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    const rawErr = typeof data?.error === 'string' ? data.error : undefined;
    throw new ApiError(toFriendlyApiError(rawErr, res.status), res.status);
  }
  return data as T;
}

export interface BootstrapPayload {
  user: AuthUser;
  standardQuizzes: QuizDefinition[];
  customQuizzes: QuizDefinition[];
  attempts: QuizAttemptSummary[];
  drafts: Record<string, QuizDraft>;
  companyPresence: PresenceMember[];
  leaderboard: LeaderboardRow[];
  cohortMembers: CohortMember[];
  scoringConfig: LeaderboardBandConfig;
  productRules?: ProductRules;
  demoRoleSwitchEnabled?: boolean;
  helpAssistantEnabled?: boolean;
}

export const apiClient = {
  login(email: string, password: string, role?: UserRole, remember = false) {
    return apiRequest<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, role, remember }),
    });
  },

  register(name: string, email: string, password: string) {
    return apiRequest<{ user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
  },

  logout() {
    return apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  switchRole(role: UserRole) {
    return apiRequest<AuthUser>('/api/auth/switch-role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
  },

  bootstrap() {
    return apiRequest<BootstrapPayload>('/api/bootstrap');
  },

  updateProfile(patch: {
    name: string;
    email: string;
    phone: string;
    organisation: string;
    website: string;
  }) {
    return apiRequest<AuthUser>('/api/account/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  updatePassword(currentPassword: string, newPassword: string) {
    return apiRequest<{ ok: boolean }>('/api/account/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  saveDraft(
    quizId: string,
    answers: Record<string, number>,
    currentIndex: number,
    quizVersion: number
  ) {
    return apiRequest<QuizDraft>(`/api/drafts/${encodeURIComponent(quizId)}`, {
      method: 'PUT',
      body: JSON.stringify({ answers, currentIndex, quizVersion }),
    });
  },

  clearDraft(quizId: string) {
    return apiRequest<{ ok: boolean }>(`/api/drafts/${encodeURIComponent(quizId)}`, {
      method: 'DELETE',
    });
  },

  submitAttempt(
    quizId: string,
    quizVersion: number,
    answers: Record<string, number>
  ) {
    return apiRequest<{
      attempt: QuizAttempt;
      leaderboard: LeaderboardRow[];
      cohortMembers: CohortMember[];
      scoringConfig: LeaderboardBandConfig;
    }>('/api/attempts', {
      method: 'POST',
      body: JSON.stringify({ quizId, quizVersion, answers }),
    });
  },

  getAttempt(attemptId: string) {
    return apiRequest<QuizAttempt>(`/api/attempts/${encodeURIComponent(attemptId)}`);
  },

  sendPresenceHeartbeat(activeQuizId: string | null, activeQuizStep: string | null) {
    return apiRequest<{ companyPresence: PresenceMember[] }>('/api/presence/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ activeQuizId, activeQuizStep }),
    });
  },

  sendPresenceLeave() {
    const headers = { 'X-Quiz-Request': '1', 'Content-Type': 'application/json' };
    return fetch('/api/presence/leave', {
      method: 'POST',
      headers,
      body: '{}',
      keepalive: true,
    }).catch(() => undefined);
  },

  getQuestionBank() {
    return apiRequest<{ items: QuestionBankItem[] }>('/api/builder/question-bank');
  },

  getBuilderQuiz(quizId: string) {
    return apiRequest<{
      id: string;
      title: string;
      description: string;
      version: number;
      questions: BuilderQuizQuestion[];
    }>(`/api/builder/quizzes/${encodeURIComponent(quizId)}`);
  },

  saveCustomQuiz(payload: {
    id?: string;
    title: string;
    description: string;
    selections: BuilderSelection[];
  }) {
    const path = payload.id
      ? `/api/builder/quizzes/${encodeURIComponent(payload.id)}`
      : '/api/builder/quizzes';
    return apiRequest<{ customQuizzes: QuizDefinition[] }>(path, {
      method: payload.id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteCustomQuiz(quizId: string) {
    return apiRequest<{ ok: boolean }>(`/api/builder/quizzes/${encodeURIComponent(quizId)}`, {
      method: 'DELETE',
    });
  },

  addUser(name: string, email: string, cohort: string) {
    return apiRequest<{
      leaderboard: LeaderboardRow[];
      cohortMembers: CohortMember[];
    }>('/api/users', {
      method: 'POST',
      body: JSON.stringify({ name, email, cohort }),
    });
  },

  getArticles() {
    return apiRequest<{
      version: string;
      categories: ArticleCategory[];
      articles: ArticleItem[];
    }>('/api/articles');
  },

  sendHelpChat(payload: HelpChatRequest) {
    return apiRequest<HelpChatResponse>('/api/help/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
