import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../lib/apiClient';
import type { HelpLink, HelpScreen } from '../types/api';

interface HelpMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  links?: HelpLink[];
  suggestions?: string[];
}

const MAX_TRANSCRIPT_MESSAGES = 8;
const MAX_MESSAGE_CHARS = 500;

const STARTER_PROMPTS = [
  'Where do I start?',
  'Where can I review my past results?',
  'How do leaderboard points work?',
  'When can I share my score?',
  'Find Clean Water articles',
];

export function resolveHelpScreen(pathname: string): HelpScreen | null {
  if (pathname === '/quizzes') return 'catalogue';
  if (/^\/quizzes\/[^/]+$/.test(pathname)) return 'overview';
  if (pathname.startsWith('/results/')) return 'result';
  if (pathname === '/past-results') return 'history';
  if (pathname === '/articles') return 'articles';
  return null;
}

export const HelpAssistant: React.FC = () => {
  const { user, language, helpAssistantEnabled, helpOpen, setHelpOpen } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const screen = useMemo(() => resolveHelpScreen(location.pathname), [location.pathname]);

  const [expanded, setExpanded] = useState(false);
  const [dockMetrics, setDockMetrics] = useState<{ top: number; width: number | null }>({
    top: 74,
    width: null,
  });
  const [messages, setMessages] = useState<HelpMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastIntent, setLastIntent] = useState<string | undefined>(undefined);
  const [lastGoal, setLastGoal] = useState<number | undefined>(undefined);

  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Clear browser-only transcript when signed-in user changes or signs out
  useEffect(() => {
    setMessages([]);
    setLastIntent(undefined);
    setLastGoal(undefined);
  }, [user.id]);

  // Measure exact topbar bottom and right-rail left edge so the docked panel aligns pixel-perfectly
  useEffect(() => {
    if (!helpOpen || typeof window === 'undefined') return;
    const measure = () => {
      const topbar = document.querySelector<HTMLElement>('.topbar');
      const top = topbar ? Math.round(topbar.getBoundingClientRect().bottom) : 74;

      if (window.innerWidth <= 960) {
        setDockMetrics({ top, width: null });
        return;
      }

      const rail = document.querySelector<HTMLElement>('.rail');
      if (rail) {
        const railRect = rail.getBoundingClientRect();
        if (railRect.width > 0 && railRect.left > 0) {
          const exactWidth = Math.round(document.documentElement.clientWidth - railRect.left);
          setDockMetrics({ top, width: exactWidth });
          return;
        }
      }
      setDockMetrics({ top, width: null });
    };

    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [helpOpen, location.pathname]);

  // Close on Escape
  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setHelpOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [helpOpen, setHelpOpen]);

  useEffect(() => {
    if (helpOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, helpOpen, busy]);

  if (!helpAssistantEnabled || !screen || !helpOpen) {
    return null;
  }

  const appendMessages = (nextItems: HelpMessage[]) => {
    setMessages((prev) => {
      const merged = [...prev, ...nextItems];
      return merged.slice(-MAX_TRANSCRIPT_MESSAGES);
    });
  };

  const handleClear = () => {
    setMessages([]);
    setLastIntent(undefined);
    setLastGoal(undefined);
    setInput('');
  };

  const sendPrompt = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;
    const bounded = trimmed.slice(0, MAX_MESSAGE_CHARS);

    const userMsg: HelpMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: bounded,
    };
    appendMessages([userMsg]);
    setInput('');
    setBusy(true);

    try {
      const res = await apiClient.sendHelpChat({
        message: bounded,
        screen,
        language,
        previousIntent: lastIntent,
        previousGoal: lastGoal,
      });

      if (res.intent) setLastIntent(res.intent);
      if (res.goal && res.goal >= 1 && res.goal <= 17) setLastGoal(res.goal);

      appendMessages([
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.text,
          links: res.links,
          suggestions: res.suggestions,
        },
      ]);
    } catch (err) {
      appendMessages([
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Sustainability Quiz Help is temporarily unavailable. You can use the navigation menu to browse quizzes, past results, and articles.',
          links: [{ label: 'Open Quizzes', to: '/quizzes' }],
        },
      ]);
    } finally {
      setBusy(false);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const panelStyle: React.CSSProperties = {
    top: dockMetrics.top,
    ...(dockMetrics.width && !expanded ? { width: dockMetrics.width } : {}),
  };

  return (
    <section
      className={`help-panel help-panel--docked${expanded ? ' expanded' : ''}`}
      style={panelStyle}
      role="dialog"
      aria-label="Ask AI — Sustainability Quiz Help"
    >
      <header className="help-head">
        <div className="help-head-left">
          <div className="help-ai-avatar" aria-hidden="true">
            <Sparkles size={15} />
          </div>
          <div>
            <div className="help-head-title-row">
              <h2>Ask AI</h2>
            </div>
            <p className="help-head-sub">Sustainability Quiz Help</p>
          </div>
        </div>
        <div className="help-head-actions">
          {messages.length > 0 && (
            <button
              type="button"
              className="w-btn ghost sm"
              aria-label="Clear chat"
              title="Clear chat"
              onClick={handleClear}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="w-btn ghost sm"
            aria-label={expanded ? 'Collapse panel width' : 'Expand panel width'}
            title={expanded ? 'Standard width' : 'Wider view'}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? (
              <Minimize2 size={15} aria-hidden="true" />
            ) : (
              <Maximize2 size={15} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="w-btn sm"
            aria-label="Close Ask AI"
            onClick={() => setHelpOpen(false)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="help-body" aria-live="polite">
        {messages.length === 0 ? (
          <div className="help-empty">
            <div className="help-welcome-card">
              <p className="help-welcome-title">How can I help you?</p>
              <p className="help-welcome-desc">
                Ask about navigation, scoring or articles. If external help is enabled, Google Gemini receives your message and screen context. Keep personal details and quiz answers out of chat.
              </p>
            </div>
            <div className="help-starter-list">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="help-starter-item"
                  disabled={busy}
                  onClick={() => void sendPrompt(prompt)}
                >
                  <span>{prompt}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="help-transcript">
            {messages.map((m) => (
              <div key={m.id} className={`help-msg-row ${m.role}`}>
                {m.role === 'assistant' && (
                  <div className="help-msg-avatar" aria-hidden="true">
                    <Sparkles size={12} />
                  </div>
                )}
                <div className={`help-msg ${m.role}`}>
                  <p>{m.text}</p>
                  {m.links && m.links.length > 0 && (
                    <div className="help-links">
                      {m.links.map((lnk, idx) =>
                        lnk.external && lnk.url ? (
                          <a
                            key={`${m.id}-ext-${idx}`}
                            href={lnk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="help-link-btn"
                            aria-label={`${lnk.label} (opens in a new tab)`}
                          >
                            <span>{lnk.label}</span>
                            <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : lnk.to ? (
                          <button
                            key={`${m.id}-int-${idx}`}
                            type="button"
                            className="help-link-btn"
                            onClick={() => {
                              navigate(lnk.to!);
                            }}
                          >
                            <span>{lnk.label}</span>
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </button>
                        ) : null
                      )}
                    </div>
                  )}
                  {m.suggestions && m.suggestions.length > 0 && (
                    <div className="help-chips">
                      {m.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="help-chip"
                          disabled={busy}
                          onClick={() => void sendPrompt(s)}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="help-msg-row assistant">
                <div className="help-msg-avatar" aria-hidden="true">
                  <Sparkles size={12} />
                </div>
                <div className="help-msg assistant">
                  <div className="help-typing" aria-label="Thinking">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <form className="help-form" onSubmit={handleSubmit}>
        <div className="help-input-wrap">
          <input
            ref={inputRef}
            type="text"
            className="help-input"
            maxLength={MAX_MESSAGE_CHARS}
            aria-label="Ask Sustainability Quiz Help"
            placeholder="Ask about quizzes, rules, or articles…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
          />
          <button
            type="submit"
            className="help-send-btn"
            aria-label="Send message"
            disabled={busy || !input.trim()}
          >
            <Send size={15} aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
};
