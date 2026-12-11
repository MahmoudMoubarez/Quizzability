import React, { useMemo } from 'react';
import { Crown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeBestSdgScores } from '../lib/scoring';
import { SdgWheel, type SdgWheelStatus } from './SdgWheel';

interface RightRailProps {
  newlyUnlocked?: boolean;
}

export const RightRail: React.FC<RightRailProps> = ({
  newlyUnlocked = false,
}) => {
  const { attempts, drafts, leaderboard, scoringConfig } = useApp();

  const bestBySdg = useMemo(
    () => computeBestSdgScores(attempts, scoringConfig),
    [attempts, scoringConfig]
  );
  const unlockedCount = Object.values(bestBySdg).filter((s) => s.passed).length;
  const selfRow = leaderboard.find((r) => r.isSelf);
  const totalPoints = selfRow?.points ?? 0;

  const statusBySdg = useMemo(() => {
    const map: Record<number, SdgWheelStatus> = {};
    for (let num = 1; num <= 17; num++) {
      const best = bestBySdg[num];
      const unlocked = Boolean(best?.passed);
      const inProgress = !unlocked && (Boolean(drafts[`sdg-${num}`]) || Boolean(best));
      map[num] = {
        unlocked,
        inProgress,
        points: best?.points,
      };
    }
    return map;
  }, [bestBySdg, drafts]);

  const top1 = leaderboard[0];
  const top2 = leaderboard[1];
  const top3 = leaderboard[2];
  const remaining = leaderboard.slice(3, 5);

  const selfOutsideVisible =
    selfRow && selfRow.rank > 5 ? selfRow : undefined;

  return (
    <aside className="rail" aria-label="Progress and leaderboard">
      <section className="box ring-wire">
        <SdgWheel
          statusBySdg={statusBySdg}
          unlockedCount={unlockedCount}
          totalPoints={totalPoints}
          newlyUnlocked={newlyUnlocked}
        />
      </section>

      <section className="box">
        <h2 style={{ fontSize: 16, lineHeight: '22px', fontWeight: 700 }}>
          Leaderboard
        </h2>

        <div className="podium-w" aria-label="Top three colleagues">
          {top2 && (
            <div className="pod-box">
              <strong>#2</strong>
              <span className="circle">{top2.initials}</span>
              <span>{top2.isSelf ? 'You' : top2.name}</span>
              <strong>{top2.points} pts</strong>
            </div>
          )}
          {top1 && (
            <div className="pod-box first">
              <strong className="pod-first-badge">
                <Crown size={14} aria-hidden="true" /> #1
              </strong>
              <span className="circle">{top1.initials}</span>
              <span>{top1.isSelf ? 'You' : top1.name}</span>
              <strong>{top1.points} pts</strong>
            </div>
          )}
          {top3 && (
            <div className="pod-box">
              <strong>#3</strong>
              <span className="circle">{top3.initials}</span>
              <span>{top3.isSelf ? 'You' : top3.name}</span>
              <strong>{top3.points} pts</strong>
            </div>
          )}
        </div>

        <ol className="rank-rows" aria-label="Additional cohort standings">
          {remaining.map((row) => (
            <li key={row.userId} className={row.isSelf ? 'self' : undefined}>
              <span>#{row.rank}</span>
              <span className="circle">{row.initials}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {row.isSelf ? 'You' : row.name}
              </span>
              <strong style={{ textAlign: 'right' }}>{row.points} pts</strong>
            </li>
          ))}
          {selfOutsideVisible && (
            <li className="self">
              <span>#{selfOutsideVisible.rank}</span>
              <span className="circle">{selfOutsideVisible.initials}</span>
              <span>You</span>
              <strong style={{ textAlign: 'right' }}>{selfOutsideVisible.points} pts</strong>
            </li>
          )}
        </ol>
      </section>
    </aside>
  );
};
