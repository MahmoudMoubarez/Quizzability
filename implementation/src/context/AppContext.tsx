import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_AUTH_USER } from '../data/seedData';
import { apiClient } from '../lib/apiClient';
import { DEFAULT_BAND_CONFIG } from '../lib/scoring';
import type {
  AuthUser,
  BuilderSelection,
  CohortMember,
  LeaderboardBandConfig,
  LeaderboardRow,
  PresenceMember,
  ProductRules,
  QuizAttempt,
  QuizAttemptSummary,
  QuizDefinition,
  QuizDraft,
  SupportedLanguage,
  UserRole,
} from '../types/api';

const DEFAULT_PRODUCT_RULES: ProductRules = {
  shareThreshold: 90,
};

interface AppContextValue {
  isLoading: boolean;
  isAuthenticated: boolean;
  user: AuthUser;
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  demoRoleSwitchEnabled: boolean;
  helpAssistantEnabled: boolean;
  helpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
  toggleHelp: () => void;
  productRules: ProductRules;
  loginWithCredentials: (
    email: string,
    password: string,
    role?: UserRole,
    rememberMe?: boolean
  ) => Promise<void>;
  registerAccount: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (role: UserRole) => Promise<void>;
  updateProfile: (patch: {
    name: string;
    email: string;
    phone: string;
    organisation: string;
    website: string;
  }) => Promise<void>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<void>;

  allQuizzes: QuizDefinition[];
  standardQuizzes: QuizDefinition[];
  customQuizzes: QuizDefinition[];
  getQuizById: (id: string) => QuizDefinition | undefined;

  attempts: QuizAttemptSummary[];
  attemptDetailsById: Record<string, QuizAttempt>;
  fetchAttemptDetail: (attemptId: string) => Promise<QuizAttempt>;
  drafts: Record<string, QuizDraft>;
  saveDraft: (
    quizId: string,
    answers: Record<string, number>,
    currentIndex: number,
    quizVersion: number
  ) => void;
  clearDraft: (quizId: string) => void;
  submitQuizAttempt: (
    quizId: string,
    quizVersion: number,
    answers: Record<string, number>
  ) => Promise<QuizAttempt>;

  companyPresence: PresenceMember[];
  getQuizPresence: (quizId: string) => PresenceMember[];
  setActiveQuizPresence: (quizId: string | null, step: string | null) => void;
  scoringConfig: LeaderboardBandConfig;
  leaderboard: LeaderboardRow[];
  cohortMembers: CohortMember[];
  addCohortMember: (name: string, email: string, cohort: string) => Promise<void>;

  saveCustomQuiz: (payload: {
    id?: string;
    title: string;
    description: string;
    selections: BuilderSelection[];
  }) => Promise<void>;
  deleteCustomQuiz: (quizId: string) => Promise<void>;

  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<AuthUser>(EMPTY_AUTH_USER);
  const [language, setLanguage] = useState<SupportedLanguage>('English');
  const [demoRoleSwitchEnabled, setDemoRoleSwitchEnabled] = useState(false);
  const [helpAssistantEnabled, setHelpAssistantEnabled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [productRules, setProductRules] = useState<ProductRules>(DEFAULT_PRODUCT_RULES);

  const toggleHelp = useCallback(() => {
    setHelpOpen((v) => !v);
  }, []);

  const [standardQuizzes, setStandardQuizzes] = useState<QuizDefinition[]>([]);
  const [customQuizzes, setCustomQuizzes] = useState<QuizDefinition[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptSummary[]>([]);
  const [attemptDetailsById, setAttemptDetailsById] = useState<Record<string, QuizAttempt>>({});
  const [drafts, setDrafts] = useState<Record<string, QuizDraft>>({});
  const [companyPresence, setCompanyPresence] = useState<PresenceMember[]>([]);
  const [scoringConfig, setScoringConfig] = useState<LeaderboardBandConfig>(DEFAULT_BAND_CONFIG);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [cohortMembers, setCohortMembers] = useState<CohortMember[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const activePresenceRef = useRef<{ quizId: string | null; step: string | null }>({
    quizId: null,
    step: null,
  });

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const hydrateFromServer = useCallback(async () => {
    const data = await apiClient.bootstrap();
    setUser(data.user);
    setStandardQuizzes(data.standardQuizzes);
    setCustomQuizzes(data.customQuizzes);
    setAttempts(data.attempts);
    setAttemptDetailsById({});
    setDrafts(data.drafts);
    setCompanyPresence(data.companyPresence);
    if (data.scoringConfig) {
      setScoringConfig(data.scoringConfig);
    }
    setProductRules(data.productRules ?? DEFAULT_PRODUCT_RULES);
    setDemoRoleSwitchEnabled(Boolean(data.demoRoleSwitchEnabled));
    setHelpAssistantEnabled(Boolean(data.helpAssistantEnabled));
    setLeaderboard(data.leaderboard);
    setCohortMembers(data.cohortMembers);
    setIsAuthenticated(true);
  }, []);

  const sendHeartbeatNow = useCallback(async (quizId: string | null, step: string | null) => {
    try {
      const res = await apiClient.sendPresenceHeartbeat(quizId, step);
      setCompanyPresence(res.companyPresence);
    } catch {
      // silent background heartbeat failure
    }
  }, []);

  const setActiveQuizPresence = useCallback(
    (quizId: string | null, step: string | null) => {
      activePresenceRef.current = { quizId, step };
      if (isAuthenticated) {
        void sendHeartbeatNow(quizId, step);
      }
    },
    [isAuthenticated, sendHeartbeatNow]
  );

  // Send periodic 3-second session heartbeat while authenticated and notify on tab close
  useEffect(() => {
    if (!isAuthenticated) return;
    void sendHeartbeatNow(activePresenceRef.current.quizId, activePresenceRef.current.step);
    const intervalId = window.setInterval(() => {
      void sendHeartbeatNow(activePresenceRef.current.quizId, activePresenceRef.current.step);
    }, 3_000);

    const handlePageLeave = () => {
      void apiClient.sendPresenceLeave();
    };
    window.addEventListener('pagehide', handlePageLeave);
    window.addEventListener('beforeunload', handlePageLeave);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', handlePageLeave);
      window.removeEventListener('beforeunload', handlePageLeave);
    };
  }, [isAuthenticated, sendHeartbeatNow]);

  // Initial startup: verify existing session token against Go API
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        await hydrateFromServer();
      } catch {
        if (!cancelled) setIsAuthenticated(false);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [hydrateFromServer]);

  const loginWithCredentials = useCallback(
    async (email: string, password: string, role?: UserRole, rememberMe = true) => {
      await apiClient.login(email, password, role, rememberMe);
      await hydrateFromServer();
    },
    [hydrateFromServer]
  );

  const registerAccount = useCallback(
    async (name: string, email: string, password: string) => {
      await apiClient.register(name, email, password);
      await hydrateFromServer();
    },
    [hydrateFromServer]
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.sendPresenceLeave();
      await apiClient.logout();
    } catch {
      showToast("Sign out failed. Please try again.");
      return;
    }
    activePresenceRef.current = { quizId: null, step: null };
    setStandardQuizzes([]);
    setCustomQuizzes([]);
    setAttempts([]);
    setAttemptDetailsById({});
    setDrafts({});
    setCompanyPresence([]);
    setLeaderboard([]);
    setCohortMembers([]);
    setScoringConfig(DEFAULT_BAND_CONFIG);
    setProductRules(DEFAULT_PRODUCT_RULES);
    setDemoRoleSwitchEnabled(false);
    setHelpAssistantEnabled(false);
    setHelpOpen(false);
    setUser(EMPTY_AUTH_USER);
    setIsAuthenticated(false);
  }, [showToast]);

  const switchRole = useCallback(async (role: UserRole) => {
    const updated = await apiClient.switchRole(role);
    setUser(updated);
  }, []);

  const updateProfile = useCallback(
    async (patch: {
      name: string;
      email: string;
      phone: string;
      organisation: string;
      website: string;
    }) => {
      const updated = await apiClient.updateProfile(patch);
      setUser(updated);
    },
    []
  );

  const updatePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await apiClient.updatePassword(currentPassword, newPassword);
  }, []);

  const allQuizzes = useMemo(
    () => [...standardQuizzes, ...customQuizzes],
    [standardQuizzes, customQuizzes]
  );

  const getQuizById = useCallback(
    (id: string) => allQuizzes.find((q) => q.id === id),
    [allQuizzes]
  );

  const fetchAttemptDetail = useCallback(async (attemptId: string): Promise<QuizAttempt> => {
    const detail = await apiClient.getAttempt(attemptId);
    setAttemptDetailsById((prev) => ({ ...prev, [detail.id]: detail }));
    return detail;
  }, []);

  const saveDraft = useCallback(
    (
      quizId: string,
      answers: Record<string, number>,
      currentIndex: number,
      quizVersion: number
    ) => {
      const nowIso = new Date().toISOString();
      setDrafts((prev) => ({
        ...prev,
        [quizId]: {
          quizId,
          answers,
          currentIndex,
          quizVersion,
          incompatible: false,
          updatedAt: nowIso,
        },
      }));
      void apiClient.saveDraft(quizId, answers, currentIndex, quizVersion).catch(() => {
        // silent background retry not required
      });
    },
    []
  );

  const clearDraft = useCallback((quizId: string) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[quizId];
      return next;
    });
    void apiClient.clearDraft(quizId).catch(() => {});
  }, []);

  const submitQuizAttempt = useCallback(
    async (
      quizId: string,
      quizVersion: number,
      answers: Record<string, number>
    ): Promise<QuizAttempt> => {
      const res = await apiClient.submitAttempt(quizId, quizVersion, answers);
      const summary: QuizAttemptSummary = {
        id: res.attempt.id,
        quizId: res.attempt.quizId,
        quizTitle: res.attempt.quizTitle,
        sdgNum: res.attempt.sdgNum,
        quizVersion: res.attempt.quizVersion,
        submittedAt: res.attempt.submittedAt,
        correctCount: res.attempt.correctCount,
        scoredTotal: res.attempt.scoredTotal,
        percentage: res.attempt.percentage,
        isPerfect: res.attempt.isPerfect,
      };
      setAttempts((prev) => [summary, ...prev]);
      setAttemptDetailsById((prev) => ({ ...prev, [res.attempt.id]: res.attempt }));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[quizId];
        return next;
      });
      setLeaderboard(res.leaderboard);
      setCohortMembers(res.cohortMembers);
      if (res.scoringConfig) {
        setScoringConfig(res.scoringConfig);
      }
      activePresenceRef.current = { quizId: null, step: null };
      return res.attempt;
    },
    []
  );

  const getQuizPresence = useCallback(
    (quizId: string) => companyPresence.filter((p) => p.activeQuizId === quizId),
    [companyPresence]
  );

  const addCohortMember = useCallback(async (name: string, email: string, cohort: string) => {
    const res = await apiClient.addUser(name, email, cohort);
    setLeaderboard(res.leaderboard);
    setCohortMembers(res.cohortMembers);
  }, []);

  const saveCustomQuiz = useCallback(
    async (payload: {
      id?: string;
      title: string;
      description: string;
      selections: BuilderSelection[];
    }) => {
      const res = await apiClient.saveCustomQuiz(payload);
      setCustomQuizzes(res.customQuizzes);
    },
    []
  );

  const deleteCustomQuiz = useCallback(async (quizId: string) => {
    await apiClient.deleteCustomQuiz(quizId);
    setCustomQuizzes((prev) => prev.filter((q) => q.id !== quizId));
  }, []);

  const value: AppContextValue = {
    isLoading,
    isAuthenticated,
    user,
    language,
    setLanguage,
    demoRoleSwitchEnabled,
    helpAssistantEnabled,
    helpOpen,
    setHelpOpen,
    toggleHelp,
    productRules,
    loginWithCredentials,
    registerAccount,
    logout,
    switchRole,
    updateProfile,
    updatePassword,
    allQuizzes,
    standardQuizzes,
    customQuizzes,
    getQuizById,
    attempts,
    attemptDetailsById,
    fetchAttemptDetail,
    drafts,
    saveDraft,
    clearDraft,
    submitQuizAttempt,
    companyPresence,
    getQuizPresence,
    setActiveQuizPresence,
    scoringConfig,
    leaderboard,
    cohortMembers,
    addCohortMember,
    saveCustomQuiz,
    deleteCustomQuiz,
    toastMessage,
    showToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
