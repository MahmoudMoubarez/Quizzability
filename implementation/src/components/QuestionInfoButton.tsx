import React, { useEffect, useId, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';
import { Modal } from './Modal';

interface QuestionInfoButtonProps {
  infoExcerpt?: string;
  onOpen?: () => void;
}

export const QuestionInfoButton: React.FC<QuestionInfoButtonProps> = ({
  infoExcerpt,
  onOpen,
}) => {
  const trimmed = (infoExcerpt ?? '').trim();
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 640px)').matches : false
  );
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isMobile]);

  if (!trimmed) {
    return null;
  }

  const handleClose = () => {
    setOpen(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  };

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next && onOpen) {
        onOpen();
      }
      return next;
    });
  };

  return (
    <div className="q-info-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="q-info-trigger"
        aria-label="Question information"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={handleToggle}
      >
        <Info size={16} aria-hidden="true" />
      </button>

      {open && !isMobile && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Question information"
          className="q-info-popover"
        >
          <div className="q-info-head">
            <span>Question information</span>
            <button
              type="button"
              className="q-info-close"
              aria-label="Close question information"
              onClick={handleClose}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <p className="q-info-text">{trimmed}</p>
        </div>
      )}

      {isMobile && (
        <Modal
          open={open}
          onClose={handleClose}
          ariaLabel="Question information"
          className="q-info-sheet"
        >
          <div id={panelId}>
            <div className="q-info-head">
              <span>Question information</span>
              <button
                type="button"
                className="q-info-close"
                aria-label="Close question information"
                onClick={handleClose}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="q-info-text">{trimmed}</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="w-btn primary sm" onClick={handleClose}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
