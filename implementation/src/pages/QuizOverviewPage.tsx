import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Modal } from '../components/Modal';
import { PresenceControl } from '../components/PresenceControl';
import { QuizCover, SdgTileBadge } from '../components/QuizCoverArt';
import { useApp } from '../context/AppContext';

export const QuizOverviewPage: React.FC = () => {
  const { quizId } = useParams<{ quizId: string }>();
  const navigate = useNavigate();
  const { getQuizById, drafts, clearDraft, getQuizPresence, scoringConfig } = useApp();

  const [confirmRestart, setConfirmRestart] = useState(false);

  const quiz = quizId ? getQuizById(quizId) : undefined;

  if (!quiz) {
    return (
      <section className="box">
        <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Quiz unavailable</h1>
        <p style={{ color: 'var(--muted)', marginTop: 8 }}>
          We couldn’t find this quiz.
        </p>
        <div style={{ marginTop: 16 }}>
          <button type="button" className="w-btn" onClick={() => navigate('/quizzes')}>
            <ArrowLeft size={16} aria-hidden="true" /> Browse quizzes
          </button>
        </div>
      </section>
    );
  }

  const rawDraft = drafts[quiz.id];
  const draftIncompatible = Boolean(
    rawDraft &&
      (rawDraft.incompatible ||
        (rawDraft.quizVersion !== undefined && rawDraft.quizVersion !== quiz.version))
  );
  const draft = draftIncompatible ? undefined : rawDraft;
  const answeredCount = draft ? Object.keys(draft.answers).length : 0;
  const hasDraft = Boolean(draft && answeredCount > 0);
  const resumeQuestionNum = draft
    ? Math.min(quiz.questionCount, draft.currentIndex + 1)
    : 1;
  const quizPresence = getQuizPresence(quiz.id);

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
        }}
      >
        <button type="button" className="w-btn" onClick={() => navigate('/quizzes')}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to Quizzes
        </button>
      </div>

      <section className="box ov-hero">
        <div className="ov-copy">
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            {quiz.sdgNum && <SdgTileBadge sdgNum={quiz.sdgNum} size={32} />}
            <p
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--muted)',
                letterSpacing: '0.03em',
              }}
            >
              {quiz.sdgNum
                ? `Sustainable Development Goal ${quiz.sdgNum}`
                : quiz.kind === 'custom'
                ? 'Company quiz'
                : quiz.kind === 'starter'
                ? 'Starter Quiz'
                : 'Final Quiz'}
            </p>
          </div>
          <h1 style={{ fontSize: 26, lineHeight: '32px', marginTop: 6 }}>
            {quiz.title}
          </h1>
          <p
            style={{
              fontSize: 16,
              lineHeight: '24px',
              color: 'var(--ink)',
              marginTop: 12,
              maxWidth: '52ch',
            }}
          >
            {quiz.overviewPrompt}
          </p>

          {quizPresence.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <PresenceControl
                members={quizPresence}
                scope="quiz"
                quizTitle={quiz.title}
              />
            </div>
          )}

          <p
            style={{
              fontSize: 13,
              color: 'var(--muted)',
              fontWeight: 600,
              marginTop: 14,
            }}
          >
            {draftIncompatible ? (
              <>
                {quiz.questionCount} questions · No time limit ·{' '}
                <strong style={{ color: 'var(--ink)' }}>
                  This quiz was updated — please start a fresh attempt.
                </strong>
              </>
            ) : hasDraft ? (
              <>
                {quiz.questionCount} questions · No time limit ·{' '}
                <strong style={{ color: 'var(--ink)' }}>
                  {answeredCount} of {quiz.questionCount} questions answered
                </strong>
              </>
            ) : quiz.kind === 'sdg' ? (
              `${quiz.questionCount} questions · No time limit · Score ${scoringConfig.passingThreshold}% or higher to pass and earn ${scoringConfig.passPoints} to ${scoringConfig.topPoints} leaderboard points.`
            ) : (
              `${quiz.questionCount} questions · No time limit`
            )}
          </p>

          <div
            style={{
              marginTop: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            {hasDraft ? (
              <>
                <button
                  type="button"
                  className="w-btn primary"
                  onClick={() => navigate(`/quizzes/${quiz.id}/play`)}
                >
                  <span>Continue at question {resumeQuestionNum}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="w-btn ghost"
                  onClick={() => setConfirmRestart(true)}
                >
                  Start over
                </button>
              </>
            ) : (
              <button
                type="button"
                className="w-btn primary"
                onClick={() => navigate(`/quizzes/${quiz.id}/play`)}
              >
                <span>Start quiz</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="ov-media media-skin">
          <QuizCover quiz={quiz} />
        </div>
      </section>

      <Modal
        open={confirmRestart}
        onClose={() => setConfirmRestart(false)}
        ariaLabel="Start this quiz over?"
      >
        <h2 style={{ fontSize: 20, lineHeight: '28px', marginBottom: 8 }}>
          Start this quiz over?
        </h2>
        <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 20 }}>
          Starting over clears your saved answers for this attempt.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            className="w-btn"
            onClick={() => setConfirmRestart(false)}
          >
            Keep my answers
          </button>
          <button
            type="button"
            className="w-btn primary"
            onClick={() => {
              clearDraft(quiz.id);
              setConfirmRestart(false);
              navigate(`/quizzes/${quiz.id}/play`);
            }}
          >
            Start over
          </button>
        </div>
      </Modal>
    </div>
  );
};
