import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  calculateBandPoints,
  computeBestSdgScores,
  computeExactPercentage,
  computeTotalSdgPoints,
  formatExactPercentage,
} from '../lib/scoring';

function formatAttemptDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${datePart}, ${hh}:${min}`;
}

export const PastResultsPage: React.FC = () => {
  const { attempts, scoringConfig } = useApp();
  const navigate = useNavigate();

  const [quizFilter, setQuizFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'retry'>('all');
  const [hideEarlier, setHideEarlier] = useState(false);

  const bestBySdg = useMemo(
    () => computeBestSdgScores(attempts, scoringConfig),
    [attempts, scoringConfig]
  );
  const unlockedCount = Object.values(bestBySdg).filter((s) => s.passed).length;
  const totalPts = useMemo(() => {
    const pctMap: Record<number, number> = {};
    for (const [k, v] of Object.entries(bestBySdg)) {
      pctMap[Number(k)] = v.bestPct;
    }
    return computeTotalSdgPoints(pctMap, scoringConfig);
  }, [bestBySdg, scoringConfig]);

  // Identify latest attempt per quizId
  const latestByQuiz = useMemo(() => {
    const map = new Map<string, string>();
    const sorted = [...attempts].sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    );
    for (const att of sorted) {
      if (!map.has(att.quizId)) {
        map.set(att.quizId, att.id);
      }
    }
    return map;
  }, [attempts]);

  const quizOptions = useMemo(() => {
    const unique = new Map<string, string>();
    for (const att of attempts) {
      if (!unique.has(att.quizId)) {
        unique.set(att.quizId, att.quizTitle);
      }
    }
    return Array.from(unique.entries());
  }, [attempts]);

  const filtered = useMemo(() => {
    return attempts.filter((att) => {
      const isLatest = latestByQuiz.get(att.quizId) === att.id;
      const exactPct = computeExactPercentage(att.correctCount, att.scoredTotal);
      const passed = exactPct >= scoringConfig.passingThreshold;
      if (hideEarlier && !isLatest) return false;
      if (quizFilter !== 'all' && att.quizId !== quizFilter) return false;
      if (statusFilter === 'passed' && !passed) return false;
      if (statusFilter === 'retry' && passed) return false;
      return true;
    });
  }, [attempts, latestByQuiz, hideEarlier, quizFilter, statusFilter, scoringConfig]);

  return (
    <section className="box">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Past results</h1>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
            {attempts.length} attempt{attempts.length === 1 ? '' : 's'} ·{' '}
            <strong style={{ color: 'var(--ink)' }}>
              {unlockedCount} of 17 topic quizzes passed
            </strong>{' '}
            · {totalPts} leaderboard points
          </p>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginTop: 16,
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="input-wire"
            aria-label="Filter by quiz"
            value={quizFilter}
            onChange={(e) => setQuizFilter(e.target.value)}
          >
            <option value="all">All quizzes</option>
            {quizOptions.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="pill"
            aria-pressed={statusFilter === 'all'}
            onClick={() => setStatusFilter('all')}
          >
            All
          </button>
          <button
            type="button"
            className="pill"
            aria-pressed={statusFilter === 'passed'}
            onClick={() => setStatusFilter('passed')}
          >
            Passed
          </button>
          <button
            type="button"
            className="pill"
            aria-pressed={statusFilter === 'retry'}
            onClick={() => setStatusFilter('retry')}
          >
            Not yet passed
          </button>
        </div>

        <button
          type="button"
          className="w-btn"
          onClick={() => setHideEarlier((v) => !v)}
        >
          {hideEarlier ? 'Show all attempts' : 'Show latest attempt only'}
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="box-dashed" style={{ marginTop: 16, padding: 36 }}>
          {attempts.length === 0 ? (
            <>
              <strong style={{ color: 'var(--ink)', fontSize: 16 }}>
                No quiz results yet
              </strong>
              <p style={{ marginTop: 6, fontSize: 14 }}>
                Finish a quiz to see your score and review your answers.
              </p>
              <button
                type="button"
                className="w-btn primary"
                style={{ marginTop: 16 }}
                onClick={() => navigate('/quizzes')}
              >
                <span>Browse quizzes</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <strong style={{ color: 'var(--ink)', fontSize: 16 }}>
                No results match your filters
              </strong>
              <p style={{ marginTop: 6, fontSize: 14 }}>
                Change or clear your filters to see more attempts.
              </p>
              <button
                type="button"
                className="w-btn"
                style={{ marginTop: 16 }}
                onClick={() => {
                  setQuizFilter('all');
                  setStatusFilter('all');
                  setHideEarlier(false);
                }}
              >
                Clear filters
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Quiz</th>
                <th scope="col">Quiz score</th>
                <th scope="col">Points for this attempt</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((att) => {
                const isLatest = latestByQuiz.get(att.quizId) === att.id;
                const exactPct = computeExactPercentage(att.correctCount, att.scoredTotal);
                const passed = exactPct >= scoringConfig.passingThreshold;
                const formattedDate = formatAttemptDate(att.submittedAt);
                const pts = att.sdgNum
                  ? `${calculateBandPoints(exactPct, scoringConfig)} pts`
                  : 'No leaderboard points';
                return (
                  <tr key={att.id}>
                    <td style={{ fontSize: 12.5, whiteSpace: 'nowrap', color: 'var(--muted)' }}>
                      {formattedDate}
                    </td>
                    <td>
                      <strong>{att.quizTitle}</strong>
                      {!isLatest && (
                        <span className="pill" style={{ marginLeft: 8, minHeight: 24, fontSize: 11 }}>
                          Earlier attempt
                        </span>
                      )}
                    </td>
                    <td>
                      <strong>
                        {att.correctCount} of {att.scoredTotal}
                      </strong>{' '}
                      <span style={{ color: 'var(--muted)' }}>
                        ({formatExactPercentage(exactPct)})
                      </span>
                    </td>
                    <td>
                      <span className={`pill ${att.sdgNum && passed ? 'success' : ''}`} style={{ minHeight: 26 }}>
                        {pts}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="w-btn ghost sm"
                        style={{ color: 'var(--brand-hover)', textDecoration: 'underline' }}
                        aria-label={`View result for ${att.quizTitle} on ${formattedDate}`}
                        onClick={() => navigate(`/results/${att.id}`)}
                      >
                        View result
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
