import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SDG_COLORS } from '../lib/sdgColors';
import { SDG_ICONS } from '../lib/sdgIcons';

export interface SdgWheelStatus {
  unlocked: boolean;
  inProgress: boolean;
  points?: number;
}

interface SdgWheelProps {
  statusBySdg: Record<number, SdgWheelStatus>;
  unlockedCount: number;
  totalPoints: number;
  newlyUnlocked?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeWedge(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number
): string {
  const outerStart = polarToCartesian(cx, cy, rOuter, startDeg);
  const outerEnd = polarToCartesian(cx, cy, rOuter, endDeg);
  const innerEnd = polarToCartesian(cx, cy, rInner, endDeg);
  const innerStart = polarToCartesian(cx, cy, rInner, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? 0 : 1;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const SdgWheel: React.FC<SdgWheelProps> = ({
  statusBySdg,
  unlockedCount,
  totalPoints,
  newlyUnlocked = false,
}) => {
  const navigate = useNavigate();
  const [activeSdg, setActiveSdg] = useState<number | null>(null);

  const cx = 110;
  const cy = 110;
  const rInner = 56;
  const rOuter = 94;
  const rIcon = (rInner + rOuter) / 2;
  const total = 17;
  const sliceDeg = 360 / total;
  const gapDeg = 2.4;

  const hoveredInfo = activeSdg ? SDG_COLORS[activeSdg] : null;
  const hoveredStatus = activeSdg ? statusBySdg[activeSdg] : null;

  return (
    <div className="sdg-wheel-card">
      {/* Clean, centered 17-Wedge SDG Wheel — only the score sits inside */}
      <div className="sdg-wheel-wrap">
        <svg
          viewBox="0 0 220 220"
          className="sdg-wheel-svg"
          role="img"
          aria-label={`17 Sustainable Development Goals progress: ${unlockedCount} of 17 unlocked`}
          onMouseLeave={() => setActiveSdg(null)}
        >
          {Array.from({ length: total }, (_, idx) => {
            const sdgNum = idx + 1;
            const sdg = SDG_COLORS[sdgNum];
            const st = statusBySdg[sdgNum] ?? { unlocked: false, inProgress: false };
            const isActive = activeSdg === sdgNum;

            const startDeg = idx * sliceDeg + gapDeg / 2;
            const endDeg = (idx + 1) * sliceDeg - gapDeg / 2;
            const midDeg = (startDeg + endDeg) / 2;

            const d = describeWedge(cx, cy, rInner, rOuter, startDeg, endDeg);
            const iconPos = polarToCartesian(cx, cy, rIcon, midDeg);

            const popDist = isActive ? 5.5 : 0;
            const popVec = polarToCartesian(0, 0, popDist, midDeg);

            const IconComp = SDG_ICONS[sdgNum];

            const fillColor = st.unlocked
              ? sdg.hex
              : isActive
              ? sdg.hex
              : st.inProgress
              ? sdg.hex
              : '#e8eef6';

            const fillOpacity = st.unlocked
              ? 1
              : isActive
              ? 0.92
              : st.inProgress
              ? 0.26
              : 1;

            const iconColor =
              st.unlocked || isActive
                ? '#ffffff'
                : st.inProgress
                ? '#182536'
                : '#7a8797';

            return (
              <g
                key={sdgNum}
                role="button"
                tabIndex={0}
                aria-label={`SDG ${sdgNum}: ${sdg.name}${
                  st.unlocked
                    ? `, unlocked with ${st.points ?? 10} points`
                    : st.inProgress
                    ? ', in progress'
                    : ', not started'
                }. Open quiz.`}
                className={`sdg-wedge-group${isActive ? ' active' : ''}`}
                style={{
                  transform: `translate(${popVec.x.toFixed(2)}px, ${popVec.y.toFixed(2)}px)`,
                }}
                onMouseEnter={() => setActiveSdg(sdgNum)}
                onFocus={() => setActiveSdg(sdgNum)}
                onBlur={() => setActiveSdg((cur) => (cur === sdgNum ? null : cur))}
                onClick={() => navigate(`/quizzes/sdg-${sdgNum}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/quizzes/sdg-${sdgNum}`);
                  }
                }}
              >
                <path
                  d={d}
                  fill={fillColor}
                  fillOpacity={fillOpacity}
                  className="sdg-wedge-path"
                />
                {IconComp && (
                  <g
                    transform={`translate(${(iconPos.x - 6).toFixed(2)}, ${(
                      iconPos.y - 6
                    ).toFixed(2)})`}
                    pointerEvents="none"
                  >
                    <IconComp size={12} strokeWidth={2.2} color={iconColor} />
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Only the score sits cleanly inside the wheel */}
        <div className="sdg-wheel-center" aria-hidden="true">
          <span className="sdg-center-count">{unlockedCount} / 17</span>
        </div>
      </div>

      {/* Points & dynamic goal info cleanly outside below the wheel */}
      <div className="sdg-wheel-meta" aria-live="polite">
        {hoveredInfo ? (
          <>
            <div className="sdg-hover-title">
              <span
                className="sdg-readout-dot"
                style={{ background: hoveredInfo.hex }}
                aria-hidden="true"
              />
              <span>
                SDG {hoveredInfo.num} · {hoveredInfo.name}
              </span>
            </div>
            <div className="sdg-hover-status">
              {hoveredStatus?.unlocked
                ? `Passed · ${hoveredStatus.points ?? 10} pts`
                : hoveredStatus?.inProgress
                ? 'In progress · Click to continue'
                : 'Not started · Click to open'}
            </div>
          </>
        ) : (
          <>
            <strong className="sdg-total-pts">{totalPoints} points</strong>
            <span className="sdg-total-sub">
              {newlyUnlocked
                ? 'You passed a new topic quiz!'
                : 'Topic quizzes passed'}
            </span>
          </>
        )}
      </div>
    </div>
  );
};
