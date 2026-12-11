import { sdgCoverUrl } from '../components/QuizCoverArt';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronDown, Eye, EyeOff, Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { SupportedLanguage } from '../types/api';

type AuthView = 'login' | 'forgot' | 'register';

const LANGUAGES: SupportedLanguage[] = [
  'Português',
  'English',
  'Español',
  'Deutsch',
  'Polski',
];

interface SdgSpotlightItem {
  num: number;
  title: string;
  area: string;
  desc: string;
}

const SDG_ITEMS: SdgSpotlightItem[] = [
  { num: 1, title: 'No Poverty', area: 'Economic Development', desc: 'Explore how fair wages and reliable services help communities build lasting income resilience.' },
  { num: 2, title: 'Zero Hunger', area: 'Human and Social Growth', desc: 'Learn how resilient farming and cutting food waste help everyone access nutritious food.' },
  { num: 3, title: 'Good Health & Well-being', area: 'Human and Social Growth', desc: 'See how preventive care, clean air, and mental health support strengthen communities.' },
  { num: 4, title: 'Quality Education', area: 'Human and Social Growth', desc: 'Discover how inclusive, lifelong learning unlocks fairer opportunities for all.' },
  { num: 5, title: 'Gender Equality', area: 'Human and Social Growth', desc: 'Explore why fair pay and equal leadership strengthen both teams and communities.' },
  { num: 6, title: 'Clean Water & Sanitation', area: 'Life Conditions', desc: 'Learn what makes drinking water safe and why routine testing matters at home and at work.' },
  { num: 7, title: 'Affordable & Clean Energy', area: 'Life Conditions', desc: 'See how energy efficiency paired with renewables powers a cleaner, lower-carbon grid.' },
  { num: 8, title: 'Decent Work & Growth', area: 'Economic Development', desc: 'Understand what safe working conditions and fair pay mean across global supply chains.' },
  { num: 9, title: 'Industry & Infrastructure', area: 'Economic Development', desc: 'Explore how cleaner manufacturing and resilient transit cut pollution and boost access.' },
  { num: 10, title: 'Reduced Inequalities', area: 'Economic Development', desc: 'See how inclusive policies and fair access to services help more people thrive.' },
  { num: 11, title: 'Sustainable Cities', area: 'Life Conditions', desc: 'Learn how walkable streets, public transit, and green parks make cities climate-resilient.' },
  { num: 12, title: 'Responsible Consumption', area: 'Economic Development', desc: 'See how designing products to last, repairing, and wasting less protects finite resources.' },
  { num: 13, title: 'Climate Action', area: 'Wildlife and the Biosphere', desc: 'Explore how workplaces cut emissions and adapt to extreme heat and weather shifts.' },
  { num: 14, title: 'Life Below Water', area: 'Wildlife and the Biosphere', desc: 'Learn how cutting plastic pollution and fishing responsibly protects ocean ecosystems.' },
  { num: 15, title: 'Life on Land', area: 'Wildlife and the Biosphere', desc: 'Discover how restoring forests and wetlands safeguards biodiversity, soil, and fresh water.' },
  { num: 16, title: 'Peace & Strong Institutions', area: 'Institutional Dynamics', desc: 'See how transparent decisions and accountability build public trust in organisations.' },
  { num: 17, title: 'Partnerships for the Goals', area: 'Institutional Dynamics', desc: 'Explore how businesses, governments, and communities multiply impact together.' },
];

export const LoginPage: React.FC = () => {
  const { loginWithCredentials, registerAccount, showToast, language, setLanguage } = useApp();
  const navigate = useNavigate();

  const [view, setView] = useState<AuthView>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [fullName, setFullName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [activeSdgNum, setActiveSdgNum] = useState<number>(6);
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const activeSdg = SDG_ITEMS[activeSdgNum - 1] ?? SDG_ITEMS[5];

  const switchView = (next: AuthView) => {
    setErrorMsg(null);
    setShowPassword(false);
    setView(next);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setErrorMsg('Enter your email address.');
      return;
    }
    if (!email.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!password.trim()) {
      setErrorMsg('Enter your password.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await loginWithCredentials(email, password, undefined, rememberMe);
      navigate('/quizzes');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Check your email address and password, then try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    setErrorMsg(null);
    showToast('Password reset emails are unavailable in this demo environment.');
    switchView('login');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setErrorMsg('Enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Use at least 8 characters for your password.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await registerAccount(fullName, email, password);
      showToast('Account created');
      navigate('/quizzes');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'We couldn’t create your account right now. Try again in a moment.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-split">
      {/* Left Panel: Crisp Auth Form */}
      <section className="auth-split-left">
        <header className="auth-split-topbar">
          <strong className="quiz-wordmark">Sustainability Quiz</strong>

          <div className="dropdown-wrap" ref={langRef}>
            <button
              type="button"
              className="auth-lang-pill"
              aria-haspopup="menu"
              aria-expanded={langOpen}
              onClick={() => setLangOpen((v) => !v)}
            >
              <Globe size={14} aria-hidden="true" />
              <span>{language}</span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>

            {langOpen && (
              <div className="dropdown-menu" role="menu" aria-label="Language">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    role="menuitemradio"
                    aria-checked={language === lang}
                    className={`dropdown-item${language === lang ? ' active' : ''}`}
                    onClick={() => {
                      setLanguage(lang);
                      setLangOpen(false);
                      showToast(`Language set to ${lang}`);
                    }}
                  >
                    <span>{lang}</span>
                    {language === lang && <span aria-hidden="true">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        <div className="auth-split-form-wrap">
          <div className="auth-split-head">
            <h1>
              {view === 'login'
                ? 'Sign in to Sustainability Quiz'
                : view === 'register'
                ? 'Create your account'
                : 'Reset your password'}
            </h1>
            <p>
              {view === 'login'
                ? 'Use your work email and password to continue.'
                : view === 'register'
                ? 'Take short SDG quizzes and track your progress.'
                : 'Password reset emails are currently unavailable in this demo environment.'}
            </p>
          </div>

          {view !== 'forgot' && (
            <div className="auth-seg" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'login'}
                className={view === 'login' ? 'active' : ''}
                onClick={() => switchView('login')}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'register'}
                className={view === 'register' ? 'active' : ''}
                onClick={() => switchView('register')}
              >
                Create account
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="wf-error-box" role="alert">
              <strong>✕</strong>
              <span>{errorMsg}</span>
            </div>
          )}

          {view === 'login' && (
            <form onSubmit={handleLogin} noValidate>
              <div className="auth-field">
                <label htmlFor="login-email">Email address</label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  className="auth-input"
                  placeholder="name@example.invalid"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="auth-field">
                <label htmlFor="login-password">Password</label>
                <div className="auth-input-wrap">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="auth-input has-eye"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="auth-row-between">
                <label className="auth-check">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Keep me signed in</span>
                </label>

                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchView('forgot')}
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" className="auth-submit-btn" disabled={busy}>
                <span>{busy ? 'Signing in…' : 'Sign in'}</span>
                {!busy && <ArrowRight size={16} aria-hidden="true" />}
              </button>
            </form>
          )}

          {view === 'register' && (
            <form onSubmit={handleRegister} noValidate>
              <div className="auth-field">
                <label htmlFor="reg-name">Full name</label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  className="auth-input"
                  placeholder="Your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="auth-field">
                <label htmlFor="reg-email">Work email</label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  className="auth-input"
                  placeholder="name@example.invalid"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="auth-field">
                <label htmlFor="reg-password">Password</label>
                <div className="auth-input-wrap">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="auth-input has-eye"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                <div className="auth-field-hint">Use at least 8 characters.</div>
              </div>

              <button type="submit" className="auth-submit-btn" style={{ marginTop: 8 }} disabled={busy}>
                <span>{busy ? 'Creating account…' : 'Create account'}</span>
                {!busy && <ArrowRight size={16} aria-hidden="true" />}
              </button>
            </form>
          )}

          {view === 'forgot' && (
            <form onSubmit={handleForgot} noValidate>
              <div className="auth-field">
                <label htmlFor="reset-email">Email address</label>
                <input
                  id="reset-email"
                  type="email"
                  className="auth-input"
                  placeholder="name@example.invalid"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <button type="submit" className="auth-submit-btn" style={{ marginBottom: 12 }}>
                <span>Back to sign in</span>
              </button>

              <div style={{ textAlign: 'center' }}>
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchView('login')}
                >
                  ← Return to Sign in
                </button>
              </div>
            </form>
          )}
        </div>

        <footer className="auth-split-foot">
          Sustainability Quiz · UN 2030 Agenda
        </footer>
      </section>

      {/* Right Panel: Interactive 17-SDG Explorer Wall */}
      <aside className="auth-split-right" aria-label="17 UN Sustainable Development Goals Explorer">
        <div className="auth-split-stage">
          <div>
            <div className="auth-stage-eyebrow">
              <span aria-hidden="true">●</span> 17 UN Sustainable Development Goals
            </div>
            <h2 className="auth-stage-title">
              Explore all 17 global goals through short, practical quizzes.
            </h2>
            <p className="auth-stage-sub">
              Click or hover any goal below to preview what you’ll master inside Sustainability Quiz.
            </p>
          </div>

          <div className="auth-sdg-grid" role="list" aria-label="17 Sustainable Development Goals">
            {SDG_ITEMS.map((item) => {
              const isSelected = item.num === activeSdg.num;
              return (
                <button
                  key={item.num}
                  type="button"
                  role="listitem"
                  className={`auth-sdg-tile${isSelected ? ' active' : ''}`}
                  aria-label={`Goal ${item.num}: ${item.title}`}
                  aria-pressed={isSelected}
                  onClick={() => setActiveSdgNum(item.num)}
                  onMouseEnter={() => setActiveSdgNum(item.num)}
                  onFocus={() => setActiveSdgNum(item.num)}
                >
                  <img src={sdgCoverUrl(item.num)} alt="" loading="lazy" />
                </button>
              );
            })}
            <div className="auth-sdg-tile auth-sdg-final" aria-label="Final Quiz — 17 goals">
              <span>17 goals</span>
              <small>Final Quiz</small>
            </div>
          </div>

          <div className="auth-sdg-spotlight" aria-live="polite">
            <img src={sdgCoverUrl(activeSdg.num)} alt="" />
            <div>
              <div className="auth-spot-badge">
                Goal {activeSdg.num} · {activeSdg.area}
              </div>
              <div className="auth-spot-title">{activeSdg.title}</div>
              <div className="auth-spot-desc">{activeSdg.desc}</div>
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
};
