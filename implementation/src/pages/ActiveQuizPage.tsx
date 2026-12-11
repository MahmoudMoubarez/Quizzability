import React, { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, X } from 'lucide-react';
import { Modal } from '../components/Modal';
import { QuestionInfoButton } from '../components/QuestionInfoButton';
import { useApp } from '../context/AppContext';
import { computeBestSdgScores } from '../lib/scoring';

export const ActiveQuizPage: React.FC = () => {
  const { quizId } = useParams<{ quizId: string }>();
  const navigate = useNavigate();
  const {
    getQuizById,
    attempts,
    drafts,
    saveDraft,
    clearDraft,
    submitQuizAttempt,
    scoringConfig,
    setActiveQuizPresence,
    showToast,
  } = useApp();

  const quiz = quizId ? getQuizById(quizId) : undefined;
  const rawDraft = quiz ? drafts[quiz.id] : undefined;
  const hasCompatibleDraft = Boolean(
    rawDraft &&
      !rawDraft.incompatible &&
      (rawDraft.quizVersion === undefined || rawDraft.quizVersion === quiz?.version)
  );
  const existingDraft = hasCompatibleDraft ? rawDraft : undefined;

  const [answers, setAnswers] = useState<Record<string, number>>(
    () => existingDraft?.answers ?? {}
  );
  const [currentIdx, setCurrentIdx] = useState<number>(() =>
    existingDraft
      ? Math.min(existingDraft.currentIndex, (quiz?.questions.length ?? 1) - 1)
      : 0
  );
  const [isLeaving, setIsLeaving] = useState(false);
  const [animateIn, setAnimateIn] = useState(true);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapFilter, setMapFilter] = useState<'all' | 'unanswered'>('all');
  const advanceTimerRef = useRef<number | null>(null);
  const mapWrapRef = useRef<HTMLDivElement>(null);
  const mapTriggerRef = useRef<HTMLButtonElement>(null);
  const mapPopoverId = useId();

  useEffect(() => {
    if (!mapOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (mapWrapRef.current && !mapWrapRef.current.contains(e.target as Node)) {
        setMapOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMapOpen(false);
        mapTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mapOpen]);

  useEffect(() => {
    setMapOpen(false);
  }, [currentIdx]);

  useEffect(() => {
    if (quiz && rawDraft && !hasCompatibleDraft) {
      clearDraft(quiz.id);
      showToast('This quiz was updated since your last saved draft. Starting from question 1.');
    }
  }, [quiz, rawDraft, hasCompatibleDraft, clearDraft, showToast]);

  const clearAdvanceTimer = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentIdx]);

  useEffect(() => {
    return () => {
      clearAdvanceTimer();
      setActiveQuizPresence(null, null);
    };
  }, [setActiveQuizPresence]);

  useEffect(() => {
    if (!quiz) return;
    setActiveQuizPresence(
      quiz.id,
      `Question ${currentIdx + 1} of ${quiz.questions.length}`
    );
  }, [quiz, currentIdx, setActiveQuizPresence]);

  if (!quiz) {
    return (
      <div className="focus-wrap">
        <section className="q-card-clean">
          <h1>Quiz not found</h1>
          <button type="button" className="w-btn" onClick={() => navigate('/quizzes')}>
            Back to Quizzes
          </button>
        </section>
      </div>
    );
  }

  const questions = quiz.questions;
  const currentQuestion = questions[currentIdx];
  if (!currentQuestion) {
    return (
      <div className="focus-wrap">
        <section className="q-card-clean">
          <h1>Quiz has no questions</h1>
          <button type="button" className="w-btn" onClick={() => navigate('/quizzes')}>
            Back to Quizzes
          </button>
        </section>
      </div>
    );
  }
  const answeredCount = questions.filter((q) => answers[q.id] !== undefined).length;
  const allAnswered = answeredCount === questions.length;
  const remainingCount = questions.length - answeredCount;
  const progressPct = Math.round((answeredCount / questions.length) * 100);
  const isLast = currentIdx === questions.length - 1;
  const selectedOpt = answers[currentQuestion.id];
  const cardCls = isLeaving ? 'leaving' : animateIn ? 'entering' : '';

  const jumpToQuestion = (targetIdx: number) => {
    if (targetIdx === currentIdx) return;
    clearAdvanceTimer();
    setIsLeaving(false);
    setAnimateIn(true);
    setCurrentIdx(targetIdx);
  };

  const handleSelectOption = (optionIndex: number) => {
    clearAdvanceTimer();
    const nextAnswers = { ...answers, [currentQuestion.id]: optionIndex };
    setAnswers(nextAnswers);
    setAnimateIn(false);
    setIsLeaving(false);
    saveDraft(quiz.id, nextAnswers, currentIdx, quiz.version);

    if (currentIdx + 1 < questions.length) {
      const nextIdx = currentIdx + 1;
      advanceTimerRef.current = window.setTimeout(() => {
        setIsLeaving(true);
        advanceTimerRef.current = window.setTimeout(() => {
          setCurrentIdx(nextIdx);
          setIsLeaving(false);
          setAnimateIn(true);
          saveDraft(quiz.id, nextAnswers, nextIdx, quiz.version);
          advanceTimerRef.current = null;
        }, 300);
      }, 650);
    }
  };

  const handleOpenExitModal = () => {
    clearAdvanceTimer();
    setIsLeaving(false);
    setExitModalOpen(true);
  };

  const handleSaveAndExit = () => {
    clearAdvanceTimer();
    saveDraft(quiz.id, answers, currentIdx, quiz.version);
    setActiveQuizPresence(null, null);
    setExitModalOpen(false);
    showToast('Your answers were saved. You can continue from Quizzes.');
    navigate('/quizzes');
  };

  const handleSubmit = async () => {
    if (!allAnswered || submitting) return;
    clearAdvanceTimer();
    setSubmitting(true);
    const prevBestBySdg = computeBestSdgScores(attempts, scoringConfig);
    const prevSdgInfo = quiz.sdgNum ? prevBestBySdg[quiz.sdgNum] : undefined;
    const prevPassed = Boolean(prevSdgInfo?.passed);
    const prevPoints = prevSdgInfo?.points ?? 0;

    try {
      const attempt = await submitQuizAttempt(quiz.id, quiz.version, answers);
      navigate(`/results/${attempt.id}`, {
        state: {
          justSubmitted: true,
          prevPassed,
          prevPoints,
        },
      });
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'We couldn’t submit your answers. Try again.'
      );
      setSubmitting(false);
    }
  };

  return (
    <main className="focus-wrap" aria-label={`Active quiz: ${quiz.title}`}>
      {/* Focus Top Bar — zero presence, zero leaderboard */}
      <div className="focus-top">
        <button
          type="button"
          className="w-btn sm"
          aria-label="Leave quiz"
          onClick={handleOpenExitModal}
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div
          className="focus-bar"
          role="progressbar"
          aria-valuenow={answeredCount}
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-label={`${answeredCount} of ${questions.length} questions answered`}
        >
          <span style={{ width: `${Math.max(4, progressPct)}%` }} />
        </div>

        <div className="q-map-wrap" ref={mapWrapRef}>
          <button
            ref={mapTriggerRef}
            type="button"
            className="q-map-trigger"
            aria-expanded={mapOpen}
            aria-controls={mapPopoverId}
            onClick={() => {
              setMapOpen((v) => !v);
            }}
          >
            <span>
              Question {currentIdx + 1} of {questions.length}
            </span>
            <ChevronDown size={14} className="q-map-chev" aria-hidden="true" />
          </button>

          {mapOpen && (
            <div
              id={mapPopoverId}
              className="q-map-popover"
              role="dialog"
              aria-label="Jump to question"
            >
              <div className="q-map-head">
                <strong>Questions</strong>
                <span className="q-map-stats">
                  {answeredCount} of {questions.length} answered
                </span>
              </div>

              <div className="q-map-filters">
                <button
                  type="button"
                  className={`q-filter-chip${mapFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setMapFilter('all')}
                >
                  All ({questions.length})
                </button>
                <button
                  type="button"
                  className={`q-filter-chip${mapFilter === 'unanswered' ? ' active' : ''}`}
                  onClick={() => setMapFilter('unanswered')}
                >
                  Unanswered ({remainingCount})
                </button>
              </div>

              {mapFilter === 'unanswered' && remainingCount === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--muted)', padding: '8px 2px' }}>
                  All questions have been answered.
                </p>
              ) : (
                <div className="q-map-grid" role="navigation" aria-label="Question numbers">
                  {questions.map((q, idx) => {
                    const isCurrent = idx === currentIdx;
                    const isAnswered = answers[q.id] !== undefined;
                    if (mapFilter === 'unanswered' && isAnswered) return null;
                    const cls = isCurrent ? 'current' : isAnswered ? 'answered' : '';
                    return (
                      <button
                        key={q.id}
                        type="button"
                        className={`q-pill ${cls}`}
                        aria-current={isCurrent ? 'step' : undefined}
                        aria-label={`Question ${idx + 1}${isAnswered ? ', answered' : ', unanswered'}`}
                        onClick={() => {
                          setMapOpen(false);
                          jumpToQuestion(idx);
                        }}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="q-map-legend" aria-hidden="true">
                <span>
                  <span className="legend-dot current" />
                  Current
                </span>
                <span>
                  <span className="legend-dot answered" />
                  Answered
                </span>
                <span>
                  <span className="legend-dot unanswered" />
                  Unanswered
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Focused Question Card */}
      <section
        key={currentQuestion.id}
        className={`q-card-clean${cardCls ? ` ${cardCls}` : ''}`}
        aria-live="polite"
      >
        <p
          style={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            color: 'var(--muted)',
            marginBottom: 8,
          }}
        >
          {quiz.sdgNum ? `SDG ${quiz.code} · ${quiz.title}` : quiz.title}
        </p>

        <div className="q-heading-row">
          <h1>{currentQuestion.prompt}</h1>
          <QuestionInfoButton
            key={currentQuestion.id}
            infoExcerpt={currentQuestion.infoExcerpt}
            onOpen={clearAdvanceTimer}
          />
        </div>

        <div role="radiogroup" aria-label="Answer choices">
          {currentQuestion.options.map((opt, idx) => {
            const isSelected = selectedOpt === idx;
            return (
              <button
                key={idx}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`q-option${isSelected ? ' selected' : ''}`}
                onClick={() => handleSelectOption(idx)}
              >
                <span className="radio-dot" aria-hidden="true" />
                <span>{opt}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Footer Navigation */}
      <div className="q-foot-clean">
        {currentIdx > 0 ? (
          <button
            type="button"
            className="w-btn"
            aria-label="Previous question"
            onClick={() => jumpToQuestion(Math.max(0, currentIdx - 1))}
          >
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
        ) : (
          <span />
        )}

        {(isLast || allAnswered) ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              justifyContent: 'flex-end',
            }}
          >
            {!allAnswered && (
              <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>
                Answer {remainingCount} more question{remainingCount > 1 ? 's' : ''} to submit.
              </span>
            )}
            <button
              type="button"
              className="w-btn primary"
              disabled={!allAnswered || submitting}
              onClick={() => void handleSubmit()}
            >
              <span>{submitting ? 'Submitting answers…' : 'Submit answers'}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <span />
        )}
      </div>

      {/* Save & Exit Confirmation Modal */}
      <Modal
        open={exitModalOpen}
        onClose={() => setExitModalOpen(false)}
        ariaLabel="Leave this quiz?"
      >
        <h2 style={{ fontSize: 20, lineHeight: '28px', marginBottom: 8 }}>
          Leave this quiz?
        </h2>
        <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 20 }}>
          You’ve answered <strong>{answeredCount}</strong> of {questions.length} questions.
          Save your answers and leave, or continue the quiz?
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="w-btn" onClick={handleSaveAndExit}>
            Save and exit
          </button>
          <button
            type="button"
            className="w-btn primary"
            onClick={() => setExitModalOpen(false)}
          >
            Continue quiz
          </button>
        </div>
      </Modal>
    </main>
  );
};
