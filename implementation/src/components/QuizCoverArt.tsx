import React, { useState } from 'react';
import type { QuizDefinition } from '../types/api';
import { Award, Compass } from 'lucide-react';
import { SDG_COLORS } from '../lib/sdgColors';
import { SDG_ICONS } from '../lib/sdgIcons';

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

/**
 * Subtle editorial watermark stamp placed in the bottom-right of each SDG card body.
 */
export const SdgWatermarkStamp: React.FC<{ sdgNum: number }> = ({ sdgNum }) => {
  const theme = SDG_COLORS[sdgNum];
  const Icon = SDG_ICONS[sdgNum];
  if (!theme || !Icon) return null;

  return (
    <span className="card-watermark-stamp" style={{ color: theme.hex }} aria-hidden="true">
      <Icon size={62} strokeWidth={1.6} color={theme.hex} />
    </span>
  );
};

/**
 * Official-style UN SDG tile badge (colored square with SDG number + crisp white icon).
 */
export const SdgTileBadge: React.FC<{ sdgNum: number; size?: number }> = ({
  sdgNum,
  size = 32,
}) => {
  const theme = SDG_COLORS[sdgNum];
  const Icon = SDG_ICONS[sdgNum];
  if (!theme) return null;

  return (
    <span
      className="sdg-official-tile"
      style={{
        width: size,
        height: size,
        background: theme.hex,
      }}
      aria-hidden="true"
    >
      <span className="sdg-tile-num">{sdgNum}</span>
      {Icon && <Icon size={Math.round(size * 0.46)} strokeWidth={2.3} color="#ffffff" />}
    </span>
  );
};

/**
 * Vector artwork for the Starter Quiz — Sustainability Compass & 17-SDG Baseline Arc.
 */
export const StarterQuizArt: React.FC = () => {
  const total = 17;
  const cx = 90;
  const cy = 90;
  const sliceDeg = 360 / total;
  const gapDeg = 3;

  return (
    <div className="quiz-art-canvas starter-art" aria-hidden="true">
      <svg viewBox="0 0 180 180" className="quiz-art-svg">

        {/* Subtle decorative concentric guide rings */}
        <circle cx={cx} cy={cy} r="74" fill="none" stroke="#dce4f0" strokeWidth="1" strokeDasharray="3 4" />
        <circle cx={cx} cy={cy} r="46" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.5" />

        {/* 17-color thin outer baseline ring */}
        {Array.from({ length: total }, (_, idx) => {
          const sdg = SDG_COLORS[idx + 1];
          const startDeg = idx * sliceDeg + gapDeg / 2;
          const endDeg = (idx + 1) * sliceDeg - gapDeg / 2;
          const d = describeWedge(cx, cy, 52, 66, startDeg, endDeg);
          return <path key={idx} d={d} fill={sdg.hex} />;
        })}

        {/* Crisp centered compass emblem symbolizing starting your sustainability journey */}
        <g transform={`translate(${cx - 18}, ${cy - 18})`}>
          <Compass size={36} strokeWidth={2} color="#c5192d" />
        </g>
      </svg>
    </div>
  );
};

/**
 * Vector artwork for the Final Quiz — Full Comprehensive 17-SDG Wheel.
 */
export const FinalQuizArt: React.FC<{ unlocked?: boolean }> = ({ unlocked = false }) => {
  const total = 17;
  const cx = 90;
  const cy = 90;
  const rInner = 34;
  const rOuter = 74;
  const rIcon = (rInner + rOuter) / 2;
  const sliceDeg = 360 / total;
  const gapDeg = 2.4;

  return (
    <div
      className={`quiz-art-canvas final-art${unlocked ? ' unlocked' : ''}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 180 180" className="quiz-art-svg">

        {/* Complete 17-SDG Wheel with all official colors & white icons */}
        {Array.from({ length: total }, (_, idx) => {
          const sdgNum = idx + 1;
          const sdg = SDG_COLORS[sdgNum];
          const Icon = SDG_ICONS[sdgNum];
          const startDeg = idx * sliceDeg + gapDeg / 2;
          const endDeg = (idx + 1) * sliceDeg - gapDeg / 2;
          const midDeg = (startDeg + endDeg) / 2;
          const d = describeWedge(cx, cy, rInner, rOuter, startDeg, endDeg);
          const pos = polarToCartesian(cx, cy, rIcon, midDeg);

          return (
            <g key={sdgNum}>
              <path d={d} fill={sdg.hex} />
              {Icon && (
                <g transform={`translate(${(pos.x - 5.5).toFixed(2)}, ${(pos.y - 5.5).toFixed(2)})`}>
                  <Icon size={11} strokeWidth={2.3} color="#ffffff" />
                </g>
              )}
            </g>
          );
        })}

        {/* Center award emblem */}
        <circle cx={cx} cy={cy} r="28" fill="#ffffff" />
        <g transform={`translate(${cx - 14}, ${cy - 14})`}>
          <Award size={28} strokeWidth={2.1} color="#d97706" />
        </g>
      </svg>
    </div>
  );
};

export function sdgCoverUrl(goal: number) {
  return '/assets/sdg/sdg-' + String(goal).padStart(2, '0') + '.png';
}

export function QuizCover({
  quiz,
  lazy = false,
  finalUnlocked = false,
}: {
  quiz: QuizDefinition;
  lazy?: boolean;
  finalUnlocked?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  if (quiz.kind === 'starter') return <StarterQuizArt />;
  if (quiz.kind === 'final') return <FinalQuizArt unlocked={finalUnlocked} />;

  const src = quiz.kind === 'sdg' && quiz.sdgNum ? sdgCoverUrl(quiz.sdgNum) : quiz.imageUrl;
  if (src && failedUrl !== src) {
    return (
      <img
        src={src}
        alt={quiz.title}
        loading={lazy ? 'lazy' : 'eager'}
        decoding="async"
        onError={() => setFailedUrl(src)}
      />
    );
  }
  if (quiz.sdgNum) return <SdgTileBadge sdgNum={quiz.sdgNum} size={88} />;
  return <div className="topic-fallback">{quiz.fallbackLabel}</div>;
}
