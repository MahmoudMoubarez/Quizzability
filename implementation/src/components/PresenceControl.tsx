import React, { useState } from 'react';
import { X } from 'lucide-react';
import { formatPresenceStack } from '../lib/scoring';
import type { PresenceMember } from '../types/api';
import { Modal } from './Modal';

interface PresenceControlProps {
  members: PresenceMember[];
  scope: 'company' | 'quiz';
  quizTitle?: string;
}

export const PresenceControl: React.FC<PresenceControlProps> = ({
  members,
  scope,
  quizTitle,
}) => {
  const [open, setOpen] = useState(false);

  if (members.length === 0) {
    if (scope === 'quiz') {
      return null;
    }
    return (
      <span
        className="presence-wire"
        style={{
          color: 'var(--muted)',
          cursor: 'default',
          borderColor: 'var(--line-soft)',
          background: 'var(--fill-soft)',
        }}
      >
        <span>0 online</span>
      </span>
    );
  }

  const hasDemo = members.some((m) => m.isDemo);
  const { visible, overflowCount } = formatPresenceStack(members);

  const label =
    scope === 'company'
      ? `${members.length} online`
      : members.length === 1
      ? '1 taking this quiz'
      : `${members.length} taking this quiz`;

  const ariaLabel =
    scope === 'company'
      ? `${members.length} ${members.length === 1 ? 'colleague' : 'colleagues'} online in your company`
      : `${members.length} ${members.length === 1 ? 'colleague' : 'colleagues'} taking this quiz`;

  return (
    <>
      <button
        type="button"
        className="presence-wire"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={ariaLabel}
        title={ariaLabel}
      >
        <span className="stack" aria-hidden="true">
          {visible.map((m) => (
            <span key={m.id} className="circle">
              {m.initials}
            </span>
          ))}
          {overflowCount > 0 && <span className="circle">+{overflowCount}</span>}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span className="presence-dot" aria-hidden="true" />
          <span>{label}</span>
        </span>
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel={scope === 'company' ? 'Active colleagues' : 'Colleagues taking this quiz'}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ fontSize: 18, lineHeight: '24px', fontWeight: 700 }}>
                {scope === 'company'
                  ? `Colleagues online (${members.length})`
                  : `Taking this quiz (${members.length})`}
              </h2>
              {hasDemo && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    padding: '2px 6px',
                    borderRadius: 999,
                    background: 'var(--fill)',
                    color: 'var(--muted)',
                    border: '1px solid var(--line-soft)',
                  }}
                >
                  Demo
                </span>
              )}
            </div>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
              {scope === 'company'
                ? 'People from your company active on Sustainability Quiz.'
                : quizTitle
                ? `Colleagues from your company taking ${quizTitle}`
                : 'Colleagues from your company taking this quiz'}
            </p>
          </div>
          <button
            type="button"
            className="w-btn sm"
            onClick={() => setOpen(false)}
            aria-label="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          {members.map((m) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '8px 12px',
                border: '1px solid var(--line-soft)',
                borderRadius: 'var(--radius)',
                fontSize: 13,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="circle">{m.initials}</span>
                <strong>{m.name}</strong>
              </div>
              <span style={{ color: 'var(--muted)' }}>
                {scope === 'quiz' ? m.activeQuizStep ?? 'In progress' : m.statusText}
              </span>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
};
