import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Globe,
  Hammer,
  KeyRound,
  LogOut,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { SupportedLanguage } from '../types/api';
import { HelpAssistant, resolveHelpScreen } from './HelpAssistant';
import { PresenceControl } from './PresenceControl';

const LANGUAGES: SupportedLanguage[] = [
  'Português',
  'English',
  'Español',
  'Deutsch',
  'Polski',
];

interface AppShellProps {
  children: React.ReactNode;
  variant?: 'app' | 'auth';
}

export const AppShell: React.FC<AppShellProps> = ({ children, variant = 'app' }) => {
  const {
    user,
    language,
    setLanguage,
    demoRoleSwitchEnabled,
    helpAssistantEnabled,
    helpOpen,
    toggleHelp,
    companyPresence,
    logout,
    switchRole,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const [langOpen, setLangOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangOpen(false);
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const isQuizzesActive =
    location.pathname === '/' ||
    location.pathname.startsWith('/quizzes') ||
    location.pathname.startsWith('/results/');

  const helpScreen = resolveHelpScreen(location.pathname);
  const canUseHelpHere = variant === 'app' && helpAssistantEnabled && Boolean(helpScreen);

  const firstName = user.name.split(/\s+/)[0] || user.name;

  return (
    <>
      <header className="topbar">
        <Link to="/quizzes" className="logo-slot" aria-label="Sustainability Quiz home">
          <strong className="quiz-wordmark">Sustainability Quiz</strong>
        </Link>

        <div className="top-right">
          {variant === 'app' && (
            <PresenceControl members={companyPresence} scope="company" />
          )}

          <div className="lang-wrap" ref={langRef}>
            <button
              type="button"
              className="lang-wire"
              aria-expanded={langOpen}
              aria-haspopup="menu"
              onClick={() => setLangOpen((o) => !o)}
            >
              <Globe size={15} aria-hidden="true" />
              <span>{language}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {langOpen && (
              <div className="dropdown-menu compact" role="menu">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    role="menuitem"
                    aria-current={lang === language ? 'true' : undefined}
                    onClick={() => {
                      setLanguage(lang);
                      setLangOpen(false);
                      showToast(
                        lang === 'English'
                          ? 'Interface language: English'
                          : `Interface language stays English (${lang} translations coming soon)`
                      );
                    }}
                  >
                    <span>{lang}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {variant === 'app' && (
            <>
              <span className="topbar-divider" aria-hidden="true" />

              {canUseHelpHere && (
                <button
                  type="button"
                  className={`ask-ai-wire${helpOpen ? ' active' : ''}`}
                  aria-expanded={helpOpen}
                  onClick={toggleHelp}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Ask AI</span>
                </button>
              )}

              <div className="account-wrap" ref={accountRef}>
                <button
                  type="button"
                  className="account-wire"
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  onClick={() => setAccountOpen((o) => !o)}
                >
                  <span className="circle">{user.initials}</span>
                  <span>{firstName}</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
                {accountOpen && (
                  <div className="dropdown-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        navigate('/account?tab=profile');
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <User size={15} aria-hidden="true" /> My account
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        navigate('/account?tab=password');
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <KeyRound size={15} aria-hidden="true" /> Change password
                      </span>
                    </button>
                    {demoRoleSwitchEnabled && (
                      <>
                        <hr />
                        <div className="menu-label">Switch view</div>
                        <button
                          type="button"
                          role="menuitem"
                          aria-current={user.role === 'admin' ? 'true' : undefined}
                          onClick={async () => {
                            setAccountOpen(false);
                            try {
                              await switchRole('admin');
                              showToast('You’re in Admin view.');
                            } catch {
                              showToast('We couldn’t switch views. Try again.');
                            }
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <ShieldCheck size={15} aria-hidden="true" /> Admin view
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          aria-current={user.role === 'learner' ? 'true' : undefined}
                          onClick={async () => {
                            setAccountOpen(false);
                            try {
                              await switchRole('learner');
                              if (
                                location.pathname.startsWith('/builder') ||
                                location.pathname.startsWith('/users')
                              ) {
                                navigate('/quizzes');
                              }
                              showToast('You’re in Learner view.');
                            } catch {
                              showToast('We couldn’t switch views. Try again.');
                            }
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <User size={15} aria-hidden="true" /> Learner view
                          </span>
                        </button>
                      </>
                    )}
                    <hr />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        void logout().then(() => navigate('/login'));
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <LogOut size={15} aria-hidden="true" /> Sign out
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      {variant === 'app' ? (
        <div className="app-shell">
          <aside className="sidebar" aria-label="Main navigation">
            <div className="side-section-label">Learn</div>
            <ul className="side-list">
              <li>
                <NavLink
                  to="/quizzes"
                  className={() => `side-item${isQuizzesActive ? ' active' : ''}`}
                >
                  <BookOpen size={17} aria-hidden="true" />
                  <span>Quizzes</span>
                </NavLink>
              </li>
              <li>
                <NavLink
                  to="/past-results"
                  className={({ isActive }) => `side-item${isActive ? ' active' : ''}`}
                >
                  <ClipboardCheck size={17} aria-hidden="true" />
                  <span>Past results</span>
                </NavLink>
              </li>
              <li>
                <NavLink
                  to="/articles"
                  className={({ isActive }) => `side-item${isActive ? ' active' : ''}`}
                >
                  <FileText size={17} aria-hidden="true" />
                  <span>Articles</span>
                </NavLink>
              </li>
            </ul>

            {user.role === 'admin' && (
              <div>
                <div
                  className="side-section-label"
                  style={{
                    marginTop: 6,
                    borderTop: '1px solid var(--line-soft)',
                    paddingTop: 10,
                  }}
                >
                  Manage
                </div>
                <ul className="side-list">
                  <li>
                    <NavLink
                      to="/builder"
                      className={({ isActive }) => `side-item${isActive ? ' active' : ''}`}
                    >
                      <Hammer size={17} aria-hidden="true" />
                      <span>Quiz builder</span>
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/users"
                      className={({ isActive }) => `side-item${isActive ? ' active' : ''}`}
                    >
                      <Users size={17} aria-hidden="true" />
                      <span>Manage users</span>
                    </NavLink>
                  </li>
                </ul>
              </div>
            )}
          </aside>

          <main className="shell-main">{children}</main>
          {canUseHelpHere && <HelpAssistant />}
        </div>
      ) : (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          {children}
        </main>
      )}

      <footer className="app-footer">
        <div>
          <strong>Sustainability Quiz</strong>
        </div>
        <div className="footer-links">
          <span>About us</span> · <span>Products &amp; services</span> ·{' '}
          <span>Partnerships</span> · <span>Our forest</span> · <span>Blog</span> ·{' '}
          <span>The SDG Game</span> · <span>Frequently asked questions</span> ·{' '}
          <span>Contact us</span> · <span>Terms &amp; privacy</span>
        </div>
      </footer>
    </>
  );
};
