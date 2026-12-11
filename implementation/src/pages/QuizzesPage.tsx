import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Award, Check, Compass, Lock } from 'lucide-react';
import { QuizCover, SdgTileBadge } from '../components/QuizCoverArt';
import { RightRail } from '../components/RightRail';
import { useApp } from '../context/AppContext';
import { computeBestSdgScores, formatExactPercentage } from '../lib/scoring';
import { getHeroThemeForSdg } from '../lib/sdgColors';

type QuizTab = 'sdgs' | 'personalised';
type StatusFilter = 'all' | 'progress' | 'passed' | 'todo';

export const QuizzesPage: React.FC = () => {
  const { standardQuizzes, customQuizzes, attempts, drafts, scoringConfig } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<QuizTab>('sdgs');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const bestBySdg = useMemo(
    () => computeBestSdgScores(attempts, scoringConfig),
    [attempts, scoringConfig]
  );

  const starterQuiz = standardQuizzes.find((q) => q.kind === 'starter');
  const sdgQuizzes = useMemo(
    () => standardQuizzes.filter((q) => q.kind === 'sdg'),
    [standardQuizzes]
  );
  const finalQuiz = standardQuizzes.find((q) => q.kind === 'final');

  const starterDone = attempts.some((a) => a.quizId === 'starter');
  const unlockedSdgsCount = Object.values(bestBySdg).filter((s) => s.passed).length;
  const finalUnlocked = unlockedSdgsCount >= 17;

  const getSdgStatus = (quizId: string, sdgNum: number): 'passed' | 'progress' | 'todo' => {
    const best = bestBySdg[sdgNum];
    if (best?.passed) return 'passed';
    if (drafts[quizId] || best) return 'progress';
    return 'todo';
  };

  // Compute recommended next quiz dynamically from learner's actual progress
  const bestNextStep = useMemo(() => {
    // 1. New learner -> recommend Starter Quiz first
    if (!starterDone && starterQuiz) {
      return {
        tag: 'Recommended first quiz',
        title: starterQuiz.title,
        desc: 'Check what you already know about sustainability and get a starting score.',
        cta: 'View Starter Quiz',
        ctaPath: `/quizzes/${starterQuiz.id}`,
        quiz: starterQuiz,
      };
    }

    // 2. All 17 topic quizzes passed -> Final Quiz is ready
    if (finalUnlocked && finalQuiz) {
      return {
        tag: 'Final Quiz is ready',
        title: finalQuiz.title,
        desc: 'You passed all 17 topic quizzes. Take the Final Quiz whenever you’re ready.',
        cta: 'View Final Quiz',
        ctaPath: `/quizzes/${finalQuiz.id}`,
        quiz: finalQuiz,
      };
    }

    // 3. Any topic quiz with a saved draft in progress
    const inProgressSdg = sdgQuizzes.find(
      (q) => q.sdgNum && !bestBySdg[q.sdgNum]?.passed && drafts[q.id] && Object.keys(drafts[q.id].answers).length > 0
    );
    if (inProgressSdg) {
      const answered = Object.keys(drafts[inProgressSdg.id].answers).length;
      return {
        tag: 'Continue your quiz',
        title: `Goal ${inProgressSdg.sdgNum}: ${inProgressSdg.title}`,
        desc: `${answered} of ${inProgressSdg.questionCount} questions answered.`,
        cta: 'Continue quiz',
        ctaPath: `/quizzes/${inProgressSdg.id}/play`,
        quiz: inProgressSdg,
      };
    }

    // 4. Any topic quiz attempted but not yet passed
    const retrySdg = sdgQuizzes.find(
      (q) => q.sdgNum && bestBySdg[q.sdgNum] && !bestBySdg[q.sdgNum].passed
    );
    if (retrySdg && retrySdg.sdgNum) {
      const best = bestBySdg[retrySdg.sdgNum];
      return {
        tag: 'Recommended quiz',
        title: `Goal ${retrySdg.sdgNum}: ${retrySdg.title}`,
        desc: `Best score: ${best.bestCorrect} of ${best.scoredTotal} correct (${formatExactPercentage(
          best.bestPct
        )}). Score ${scoringConfig.passingThreshold}% or higher to pass and earn ${scoringConfig.passPoints} to ${scoringConfig.topPoints} leaderboard points.`,
        cta: 'View quiz',
        ctaPath: `/quizzes/${retrySdg.id}`,
        quiz: retrySdg,
      };
    }

    // 5. Next unstarted topic quiz
    const nextTodo =
      sdgQuizzes.find((q) => q.sdgNum && !bestBySdg[q.sdgNum]?.passed) ?? sdgQuizzes[0];
    return {
      tag: 'Recommended quiz',
      title: nextTodo?.sdgNum ? `Goal ${nextTodo.sdgNum}: ${nextTodo.title}` : nextTodo?.title ?? 'Sustainability Quiz',
      desc: `${nextTodo?.questionCount ?? 0} questions · No time limit. Score ${scoringConfig.passingThreshold}% or higher to pass and earn ${scoringConfig.passPoints} to ${scoringConfig.topPoints} leaderboard points.`,
      cta: 'View quiz',
      ctaPath: nextTodo ? `/quizzes/${nextTodo.id}` : '/quizzes',
      quiz: nextTodo,
    };
  }, [sdgQuizzes, bestBySdg, drafts, starterDone, starterQuiz, finalUnlocked, finalQuiz, scoringConfig]);

  const counts = useMemo(() => {
    let progress = 0;
    let passed = 0;
    let todo = 0;
    for (const q of sdgQuizzes) {
      if (!q.sdgNum) continue;
      const st = getSdgStatus(q.id, q.sdgNum);
      if (st === 'passed') passed++;
      else if (st === 'progress') progress++;
      else todo++;
    }
    return {
      all: sdgQuizzes.length + (starterQuiz ? 1 : 0) + (finalQuiz ? 1 : 0),
      progress,
      passed,
      todo,
    };
  }, [sdgQuizzes, bestBySdg, drafts, starterQuiz, finalQuiz]);

  const qTerm = search.trim().toLowerCase();

  const filteredSdgs = useMemo(() => {
    return sdgQuizzes.filter((q) => {
      if (!q.sdgNum) return false;
      const st = getSdgStatus(q.id, q.sdgNum);
      const okFilter = statusFilter === 'all' || st === statusFilter;
      const okSearch =
        !qTerm ||
        q.title.toLowerCase().includes(qTerm) ||
        `sdg ${q.sdgNum}`.includes(qTerm) ||
        String(q.sdgNum) === qTerm;
      return okFilter && okSearch;
    });
  }, [sdgQuizzes, statusFilter, qTerm, bestBySdg, drafts]);

  const showStarter =
    Boolean(starterQuiz) &&
    statusFilter === 'all' &&
    (!qTerm || 'starter quiz'.includes(qTerm));

  const showFinal =
    Boolean(finalQuiz) &&
    statusFilter === 'all' &&
    (!qTerm || 'final quiz'.includes(qTerm));

  const heroTheme = getHeroThemeForSdg(bestNextStep.quiz.sdgNum);

  return (
    <div className="two-col">
      <div>
        {/* Best Next Step Hero (59% / 41% split) — styled with active topic's SDG color */}
        <section
          className="box hero-wire hero-topic-themed"
          aria-label="Recommended next quiz"
          style={{
            background: heroTheme.heroBg,
            borderColor: heroTheme.heroBorder,
          }}
        >
          <div className="hero-copy">
            <p className="hero-eyebrow">{bestNextStep.tag}</p>
            <h1 className="hero-title">{bestNextStep.title}</h1>
            <p className="hero-desc">{bestNextStep.desc}</p>
            <div style={{ marginTop: 18 }}>
              <button
                type="button"
                className="w-btn hero-cta"
                onClick={() => navigate(bestNextStep.ctaPath)}
              >
                <span>{bestNextStep.cta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="hero-media media-skin">
            <QuizCover quiz={bestNextStep.quiz} finalUnlocked={finalUnlocked} />
          </div>
        </section>

        {/* Quizzes Catalog */}
        <section className="box" aria-label="Quizzes catalog">
          <div className="page-tabs" role="tablist" aria-label="Quiz collections">
            <button
              type="button"
              role="tab"
              className="page-tab"
              aria-selected={tab === 'sdgs'}
              onClick={() => setTab('sdgs')}
            >
              Sustainability quizzes ({counts.all})
            </button>
            <button
              type="button"
              role="tab"
              className="page-tab"
              aria-selected={tab === 'personalised'}
              onClick={() => setTab('personalised')}
            >
              Company quizzes ({customQuizzes.length})
            </button>
          </div>

          {tab === 'sdgs' ? (
            <>
              <div className="catalog-head">
                <div className="filter-pills" role="group" aria-label="Filter quizzes by status">
                  <button
                    type="button"
                    className="pill"
                    aria-pressed={statusFilter === 'all'}
                    onClick={() => setStatusFilter('all')}
                  >
                    All ({counts.all})
                  </button>
                  <button
                    type="button"
                    className="pill"
                    aria-pressed={statusFilter === 'progress'}
                    onClick={() => setStatusFilter('progress')}
                  >
                    Started, not passed ({counts.progress})
                  </button>
                  <button
                    type="button"
                    className="pill"
                    aria-pressed={statusFilter === 'passed'}
                    onClick={() => setStatusFilter('passed')}
                  >
                    Passed ({counts.passed})
                  </button>
                  <button
                    type="button"
                    className="pill"
                    aria-pressed={statusFilter === 'todo'}
                    onClick={() => setStatusFilter('todo')}
                  >
                    Not started ({counts.todo})
                  </button>
                </div>

                <input
                  type="search"
                  className="input-wire"
                  style={{ width: 220 }}
                  aria-label="Search sustainability quizzes"
                  placeholder="Search by topic or goal number"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className="sdg-grid">
                {showStarter && starterQuiz && (
                  <button
                    type="button"
                    className={`sdg-card-w ${starterDone ? 'done' : 'todo'}`}
                    onClick={() => navigate(`/quizzes/${starterQuiz.id}`)}
                  >
                    <div className="img-slot media-skin">
                      <QuizCover quiz={starterQuiz} />
                    </div>
                    <div className="sdg-card-body">
                      <div className="wf-meta-row">
                        <span className="wf-id-pair">
                          <span
                            className="sdg-inline-ico"
                            style={{ background: 'var(--brand)' }}
                            aria-hidden="true"
                          >
                            <Compass size={14} strokeWidth={2.3} color="#ffffff" />
                          </span>
                          <span>STARTER</span>
                        </span>
                        <span className={`card-status-pill ${starterDone ? 'done' : 'todo'}`}>
                          {starterDone ? (
                            <>
                              <Check size={12} aria-hidden="true" /> Completed
                            </>
                          ) : (
                            'Not started'
                          )}
                        </span>
                      </div>
                      <h3>{starterQuiz.title}</h3>
                      <div className="wf-sub-meta">
                        {starterQuiz.questionCount} questions · Sustainability topics
                      </div>
                    </div>
                  </button>
                )}

                {filteredSdgs.map((q) => {
                  const sdgNum = q.sdgNum!;
                  const status = getSdgStatus(q.id, sdgNum);
                  const best = bestBySdg[sdgNum];
                  const draft = drafts[q.id];
                  const draftAnswered = draft ? Object.keys(draft.answers).length : 0;
                  const hasDraft = Boolean(draft && draftAnswered > 0);
                  const progressPct = hasDraft
                    ? Math.round((draftAnswered / q.questionCount) * 100)
                    : best
                    ? Math.round(best.bestPct)
                    : 0;

                  const cardStateClass =
                    status === 'passed'
                      ? 'done'
                      : status === 'progress'
                      ? 'in-progress'
                      : 'todo';

                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`sdg-card-w ${cardStateClass}`}
                      onClick={() => navigate(`/quizzes/${q.id}`)}
                    >
                      <div className="img-slot media-skin">
                        <QuizCover quiz={q} lazy />
                      </div>
                      <div className="sdg-card-body">
                        <div className="wf-meta-row">
                          <span className="wf-id-pair">
                            <SdgTileBadge sdgNum={sdgNum} size={26} />
                            <span className="sdg-code-label">Goal {sdgNum}</span>
                          </span>
                          {status === 'passed' && best ? (
                            <span className="card-status-pill done">
                              <Check size={12} aria-hidden="true" /> Passed · {best.points} pts
                            </span>
                          ) : hasDraft ? (
                            <span className="card-status-pill progress">In progress</span>
                          ) : status === 'progress' ? (
                            <span className="card-status-pill progress">Not yet passed</span>
                          ) : (
                            <span className="card-status-pill todo">Not started</span>
                          )}
                        </div>
                        <h3>{q.title}</h3>
                        <div className="wf-sub-meta">
                          {status === 'passed' && best ? (
                            `${q.questionCount} questions · Best score: ${best.bestCorrect} of ${best.scoredTotal}`
                          ) : status === 'progress' ? (
                            <>
                              {hasDraft
                                ? `${draftAnswered} of ${q.questionCount} answered`
                                : best
                                ? `${q.questionCount} questions · Best score: ${best.bestCorrect} of ${best.scoredTotal}`
                                : `${q.questionCount} questions`}
                              <div className="wf-prog-track" aria-hidden="true">
                                <span style={{ width: `${Math.max(8, progressPct)}%` }} />
                              </div>
                            </>
                          ) : (
                            `${q.questionCount} questions`
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {showFinal && finalQuiz && (
                  <button
                    type="button"
                    className={`sdg-card-w ${finalUnlocked ? 'done' : 'todo'}`}
                    disabled={!finalUnlocked}
                    title={
                      finalUnlocked
                        ? 'Open Final Quiz'
                        : 'Pass all 17 topic quizzes to unlock the Final Quiz.'
                    }
                    onClick={() => {
                      if (finalUnlocked) navigate(`/quizzes/${finalQuiz.id}`);
                    }}
                  >
                    <div className="img-slot media-skin">
                      <QuizCover quiz={finalQuiz} finalUnlocked={finalUnlocked} />
                    </div>
                    <div className="sdg-card-body">
                      <div className="wf-meta-row">
                        <span className="wf-id-pair">
                          <span
                            className="sdg-inline-ico"
                            style={{ background: '#182536' }}
                            aria-hidden="true"
                          >
                            <Award size={14} strokeWidth={2.3} color="#fbbf24" />
                          </span>
                          <span>FINAL QUIZ</span>
                        </span>
                        <span className={`card-status-pill ${finalUnlocked ? 'done' : 'todo'}`}>
                          {finalUnlocked ? (
                            'Ready to take'
                          ) : (
                            <>
                              <Lock size={11} aria-hidden="true" /> Locked
                            </>
                          )}
                        </span>
                      </div>
                      <h3>{finalQuiz.title}</h3>
                      <div className="wf-sub-meta">
                        {finalUnlocked
                          ? `${finalQuiz.questionCount} questions`
                          : `${unlockedSdgsCount} of 17 topic quizzes passed`}
                      </div>
                    </div>
                  </button>
                )}
              </div>

              {filteredSdgs.length === 0 && !showStarter && !showFinal && (
                <div className="box-dashed" style={{ marginTop: 16 }}>
                  <p style={{ fontSize: 14 }}>
                    No quizzes match your filters. Try a different topic or clear your filters.
                  </p>
                  <button
                    type="button"
                    className="w-btn sm"
                    style={{ marginTop: 12 }}
                    onClick={() => {
                      setStatusFilter('all');
                      setSearch('');
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="sdg-grid two-up">
              {customQuizzes.length === 0 ? (
                <div className="box-dashed" style={{ gridColumn: '1 / -1' }}>
                  <p style={{ fontSize: 14 }}>No company quizzes are available yet.</p>
                </div>
              ) : (
                customQuizzes.map((cq) => (
                  <button
                    key={cq.id}
                    type="button"
                    className="sdg-card-w"
                    onClick={() => navigate(`/quizzes/${cq.id}`)}
                  >
                    <div className="img-slot media-skin">
                      <div className="topic-fallback">{cq.fallbackLabel}</div>
                    </div>
                    <div className="sdg-card-body">
                      <div className="wf-meta-row">
                        <span className="wf-id-pair">
                          <span className="wf-mini-ico">{cq.code}</span>
                          <span>COMPANY QUIZ</span>
                        </span>
                      </div>
                      <h3>{cq.title}</h3>
                      <div className="wf-sub-meta">
                        {cq.questionCount} question{cq.questionCount === 1 ? '' : 's'}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </section>
      </div>

      <RightRail />
    </div>
  );
};
