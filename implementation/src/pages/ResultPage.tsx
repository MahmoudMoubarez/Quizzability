import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Share2,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { ConfettiBurst } from '../components/ConfettiBurst';
import { Modal } from '../components/Modal';
import { RightRail } from '../components/RightRail';
import { useApp } from '../context/AppContext';
import { ApiError } from '../lib/apiClient';
import {
  calculateBandPoints,
  computeBestSdgScores,
  computeExactPercentage,
  computePersonalProgress,
  formatExactPercentage,
} from '../lib/scoring';
import { getHeroThemeForSdg } from '../lib/sdgColors';
import type { QuizAttempt } from '../types/api';

const SDG_IMPACT_LINE: Record<number, string> = {
  1: 'Help your community move closer to ending poverty — share this knowledge so more people can make a difference.',
  2: 'Help your community fight hunger and food waste — share what you learned so more people take action.',
  3: 'Help people around you live healthier lives — share this knowledge with your community.',
  4: 'Help empower others through learning — share this insight to support quality education for all.',
  5: 'Help build fairer workplaces and communities — share this knowledge to support gender equality.',
  6: 'Help protect clean water for your community — share this knowledge so more people conserve and safeguard water.',
  7: 'Help more people shift to clean energy — share what you learned to inspire everyday energy savings.',
  8: 'Help promote fair, safe work for everyone — share this insight with your community.',
  9: 'Help inspire sustainable innovation — share this knowledge to support resilient communities.',
  10: 'Help build more inclusive communities — share this insight to help reduce inequalities.',
  11: 'Help make our cities greener and more livable — share this knowledge with your community.',
  12: 'Help others adopt low-waste habits — share what you learned to support responsible consumption.',
  13: 'Help more people take real climate action — share this knowledge to protect our planet together.',
  14: 'Help protect our oceans and marine life — share this knowledge so more people cut marine pollution.',
  15: 'Help protect forests and wildlife — share what you learned so more people care for nature.',
  16: 'Help strengthen trust and fairness in society — share this insight with your community.',
  17: 'Help bring more people together for sustainability — share this knowledge to multiply our impact.',
};

function isVerifiedHttpsUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && Boolean(u.hostname);
  } catch {
    return false;
  }
}

export const ResultPage: React.FC = () => {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    attempts,
    attemptDetailsById,
    fetchAttemptDetail,
    getQuizById,
    scoringConfig,
    productRules,
  } = useApp();

  const resolvedId = attemptId || attempts[0]?.id || '';
  const cachedDetail: QuizAttempt | undefined = resolvedId
    ? attemptDetailsById[resolvedId]
    : undefined;

  const [fetchedAttempt, setFetchedAttempt] = useState<QuizAttempt | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const attempt: QuizAttempt | undefined =
    cachedDetail ?? (fetchedAttempt?.id === resolvedId ? fetchedAttempt : undefined);

  useEffect(() => {
    if (!resolvedId) {
      setNotFound(true);
      setLoadingDetail(false);
      setLoadError(null);
      return;
    }
    if (cachedDetail) {
      setFetchedAttempt(cachedDetail);
      setNotFound(false);
      setLoadError(null);
      setLoadingDetail(false);
      return;
    }

    let cancelled = false;
    setLoadingDetail(true);
    setNotFound(false);
    setLoadError(null);

    void fetchAttemptDetail(resolvedId)
      .then((detail) => {
        if (cancelled) return;
        setFetchedAttempt(detail);
        setLoadingDetail(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadingDetail(false);
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'We couldn’t load this result right now. Try again.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedId, cachedDetail, fetchAttemptDetail, reloadNonce]);

  const quiz = attempt ? getQuizById(attempt.quizId) : undefined;
  const navState = location.state as {
    justSubmitted?: boolean;
    prevPassed?: boolean;
    prevPoints?: number;
  } | null;
  const justSubmitted = Boolean(navState?.justSubmitted);

  const exactPct = attempt
    ? computeExactPercentage(attempt.correctCount, attempt.scoredTotal)
    : 0;
  // Fixed product sharing rule (90% exact inclusive), independent of leaderboard bands
  const canShare = Boolean(
    attempt && attempt.scoredTotal > 0 && exactPct >= productRules.shareThreshold
  );

  const defaultShareText = useMemo(() => {
    if (!attempt) return '';
    if (quiz?.takeaway) {
      return quiz.takeaway;
    }
    return `Small everyday actions add up — sharing what we know about ${attempt.quizTitle} helps our whole community move toward a more sustainable future. #Sustainability #SDGs`;
  }, [attempt, quiz]);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareText, setShareText] = useState(defaultShareText);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  useEffect(() => {
    setShareText(defaultShareText);
  }, [defaultShareText]);

  // Automatically celebrate right after finishing a quiz with 90%+ exact score
  useEffect(() => {
    if (justSubmitted && canShare) {
      setShareOpen(true);
    }
  }, [attempt?.id, justSubmitted, canShare]);

  // Keep all hooks above conditional returns
  const sortedAnswers = useMemo(() => {
    if (!attempt?.answers) return [];
    return [...attempt.answers].sort((a, b) => Number(a.isCorrect) - Number(b.isCorrect));
  }, [attempt?.answers]);

  const handleRetry = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const handleCopyTakeaway = async () => {
    if (!shareText.trim()) return;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
      setCopyError('Couldn’t copy the post. Select and copy the text manually.');
    }
  };

  if (loadingDetail && !attempt) {
    return (
      <section className="box">
        <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Loading result…</h1>
        <p style={{ color: 'var(--muted)', marginTop: 8 }}>
          Fetching your saved quiz attempt and answer review.
        </p>
      </section>
    );
  }

  if (loadError && !attempt) {
    return (
      <section className="box">
        <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Couldn’t load this result</h1>
        <p style={{ color: 'var(--muted)', marginTop: 8 }}>{loadError}</p>
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button type="button" className="w-btn primary" onClick={handleRetry}>
            Try again
          </button>
          <button
            type="button"
            className="w-btn"
            onClick={() => navigate('/past-results')}
          >
            View past results
          </button>
        </div>
      </section>
    );
  }

  if (notFound || !attempt) {
    return (
      <section className="box">
        <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Result unavailable</h1>
        <p style={{ color: 'var(--muted)', marginTop: 8 }}>
          We couldn’t find this result for your account.
        </p>
        <div style={{ marginTop: 16 }}>
          <button
            type="button"
            className="w-btn primary"
            onClick={() => navigate('/past-results')}
          >
            View past results
          </button>
        </div>
      </section>
    );
  }

  const passed = exactPct >= scoringConfig.passingThreshold;
  const displayPct = formatExactPercentage(exactPct);
  const bestBySdg = computeBestSdgScores(attempts, scoringConfig);
  const sdgAward = attempt.sdgNum ? bestBySdg[attempt.sdgNum]?.points ?? 0 : null;
  const thisAttemptPoints = calculateBandPoints(exactPct, scoringConfig);
  const progress = computePersonalProgress(attempt, attempts);
  const newlyUnlockedTopic =
    justSubmitted && Boolean(attempt.sdgNum) && passed && !navState?.prevPassed;
  const pointsGained =
    justSubmitted && attempt.sdgNum
      ? Math.max(0, thisAttemptPoints - (navState?.prevPoints ?? 0))
      : 0;

  const impactLine =
    (attempt.sdgNum && SDG_IMPACT_LINE[attempt.sdgNum]) ||
    `Help your community take action on ${attempt.quizTitle} — share what you learned so more people can benefit.`;

  const heroTheme = getHeroThemeForSdg(attempt.sdgNum);
  const incorrectCount = sortedAnswers.filter((a) => !a.isCorrect).length;

  const headline = attempt.isPerfect
    ? 'Perfect score!'
    : canShare
    ? `You passed with a top score (${productRules.shareThreshold}%+)!`
    : passed
    ? 'You passed'
    : 'You haven’t passed yet';

  const sdgGoalUrl = attempt.sdgNum
    ? `https://sdgs.un.org/goals/goal${attempt.sdgNum}`
    : 'https://sdgs.un.org/goals';
  const encodedText = encodeURIComponent(shareText);
  const encodedUrl = encodeURIComponent(sdgGoalUrl);

  return (
    <div className="two-col">
      <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
        <div>
          <button type="button" className="w-btn" onClick={() => navigate('/quizzes')}>
            <ArrowLeft size={16} aria-hidden="true" /> Back to Quizzes
          </button>
        </div>

        {/* Result Summary Card */}
          <section className="box">
            <div className={`result-hero-w${passed ? '' : ' fail'}`}>
              <div
                className="score-ring-w"
                aria-label={`Score: ${attempt.correctCount} out of ${attempt.scoredTotal}`}
              >
                {attempt.correctCount} / {attempt.scoredTotal}
              </div>

              <div style={{ flex: 1, minWidth: 220 }}>
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--muted)',
                  }}
                >
                  {attempt.quizTitle} · {displayPct}
                </p>
                <h1 style={{ fontSize: 22, lineHeight: '30px', marginTop: 4 }}>
                  {headline}
                </h1>

                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--muted)',
                    marginTop: 8,
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  {!passed && (
                    <p style={{ color: 'var(--ink)', fontWeight: 600 }}>
                      You need {scoringConfig.passingThreshold}% to pass. Review your answers before trying again.
                    </p>
                  )}

                  {progress.hasComparison && progress.firstAttempt && progress.latestAttempt ? (
                    <p>
                      Your progress:{' '}
                      <strong style={{ color: 'var(--ink)' }}>
                        First try: {progress.firstAttempt.correctCount} of{' '}
                        {progress.firstAttempt.scoredTotal} correct. Latest try:{' '}
                        {progress.latestAttempt.correctCount} of{' '}
                        {progress.latestAttempt.scoredTotal} correct
                      </strong>
                      {progress.deltaCorrect !== undefined && (
                        <span>
                          {' '}
                          (
                          {progress.deltaCorrect > 0
                            ? `${progress.deltaCorrect} more correct`
                            : progress.deltaCorrect < 0
                            ? `${Math.abs(progress.deltaCorrect)} fewer correct`
                            : 'same score'}
                          )
                        </span>
                      )}
                      {progress.isViewingOlder && (
                        <span> · You’re viewing an earlier attempt.</span>
                      )}
                    </p>
                  ) : (
                    <p>Take this quiz again anytime to compare your progress.</p>
                  )}

                  {attempt.sdgNum && (
                    <p>
                      Your best score for this topic counts towards the leaderboard. Counted:{' '}
                      <strong style={{ color: 'var(--ink)' }}>
                        {sdgAward ?? 0} of {scoringConfig.topPoints} leaderboard points
                      </strong>
                      {thisAttemptPoints > 0 && ` (this attempt: ${thisAttemptPoints} points)`}.
                    </p>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
                  <button
                    type="button"
                    className="w-btn primary"
                    onClick={() => navigate(`/quizzes/${attempt.quizId}`)}
                  >
                    View quiz
                  </button>
                  {canShare && (
                    <button
                      type="button"
                      className="w-btn"
                      onClick={() => setShareOpen(true)}
                    >
                      <Share2 size={15} aria-hidden="true" /> Celebrate &amp; Share
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Review Answers Accordion */}
          <section className="box">
            <h2 style={{ fontSize: 16, lineHeight: '24px', fontWeight: 700 }}>
              Review your answers
            </h2>
            {sortedAnswers.length > 0 && (
              <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
                {incorrectCount > 0
                  ? `${incorrectCount} incorrect answer${incorrectCount === 1 ? '' : 's'} shown first.`
                  : 'All answers were correct.'}
              </p>
            )}

            {sortedAnswers.length === 0 ? (
              <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 10 }}>
                Answer details are unavailable for this attempt.
              </p>
            ) : (
              sortedAnswers.map((item, idx) => {
                const hasValidSourceUrl = isVerifiedHttpsUrl(item.sourceUrl);
                const sourceLinkLabel =
                  item.sourceTitle?.trim() || 'Read the full source';
                return (
                  <details
                    key={item.questionId}
                    className="acc-item"
                    open={!item.isCorrect && idx === 0}
                  >
                    <summary>
                      <span className={`pill ${item.isCorrect ? 'success' : 'error'}`}>
                        {item.isCorrect ? '✓ Correct' : '✕ Incorrect'}
                      </span>
                      <span>{item.prompt}</span>
                    </summary>
                    <div className="acc-body">
                      <div>
                        <strong>Topic:</strong> {item.area}
                      </div>
                      <div>
                        <strong>Your answer:</strong> {item.selectedText}
                      </div>
                      <div>
                        <strong>Correct answer:</strong> {item.correctText}
                      </div>
                      {item.explanation?.trim() && (
                        <div>
                          <strong>Why this answer is correct:</strong> {item.explanation}
                        </div>
                      )}
                      {item.sourceExcerpt?.trim() && (
                        <div>
                          <strong>More about this topic:</strong> {item.sourceExcerpt}
                        </div>
                      )}
                      {hasValidSourceUrl && item.sourceUrl && (
                        <div>
                          <strong>Read the full source:</strong>{' '}
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${sourceLinkLabel} (opens in a new tab)`}
                          >
                            {sourceLinkLabel}{' '}
                            <ExternalLink
                              size={13}
                              aria-hidden="true"
                              style={{ verticalAlign: 'text-bottom' }}
                            />
                          </a>
                        </div>
                      )}
                    </div>
                  </details>
                );
              })
            )}
          </section>
        </div>

        <RightRail newlyUnlocked={newlyUnlockedTopic} />

        {/* Celebratory Achievement & Social Share Modal (90%+ Exact Score) */}
      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        ariaLabel="Congratulations on your achievement — share on social media"
        className="celebration-modal"
      >
        <ConfettiBurst active={shareOpen} />
        <div className="celebrate-card">
          <div className="celebrate-hero" style={{ background: heroTheme.heroBg }}>
            <button
              type="button"
              className="celebrate-close"
              onClick={() => setShareOpen(false)}
              aria-label="Close"
            >
              <X size={18} aria-hidden="true" />
            </button>

            <div className="celebrate-trophy-ring" aria-hidden="true">
              <Trophy size={28} />
            </div>

            <div className="celebrate-badge">
              <Sparkles size={13} aria-hidden="true" />
              <span>
                {attempt.correctCount} of {attempt.scoredTotal} correct ({displayPct})
                {pointsGained > 0 ? ` · +${pointsGained} pts` : ''} · {attempt.quizTitle}
              </span>
            </div>

            <h2>Congratulations! You did it!</h2>
            <p>{impactLine}</p>
          </div>

          <div className="celebrate-body">
            <label
              htmlFor="celebrate-share-text"
              style={{
                display: 'block',
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--muted)',
                marginBottom: 6,
              }}
            >
              Share this knowledge to help others:
            </label>
            <textarea
              id="celebrate-share-text"
              aria-label="Your post"
              className="takeaway-box"
              rows={3}
              value={shareText}
              onChange={(e) => setShareText(e.target.value)}
            />

            {copyError && (
              <p
                role="alert"
                style={{ fontSize: 12.5, color: 'var(--error)', marginBottom: 10 }}
              >
                {copyError}
              </p>
            )}

            <div className="social-share-grid">
              <a
                className="social-btn linkedin"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Share on LinkedIn (opens in a new tab)"
                href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodedText}`}
              >
                <span>LinkedIn</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>

              <a
                className="social-btn facebook"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Share on Facebook (opens in a new tab)"
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`}
              >
                <span>Facebook</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>

              <a
                className="social-btn x-social"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Share on X (opens in a new tab)"
                href={`https://twitter.com/intent/tweet?text=${encodedText}`}
              >
                <span>X</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>

              <a
                className="social-btn whatsapp"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Share on WhatsApp (opens in a new tab)"
                href={`https://wa.me/?text=${encodedText}`}
              >
                <span>WhatsApp</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>

            <div className="celebrate-footer">
              <button type="button" className="w-btn sm" onClick={handleCopyTakeaway}>
                {copied ? (
                  <>
                    <Check size={14} aria-hidden="true" /> Post text copied
                  </>
                ) : (
                  <>
                    <Copy size={14} aria-hidden="true" /> Copy post text
                  </>
                )}
              </button>

              <button
                type="button"
                className="w-btn ghost sm"
                onClick={() => setShareOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
