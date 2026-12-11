import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export const AccountPage: React.FC = () => {
  const { user, updateProfile, updatePassword, showToast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = searchParams.get('tab') === 'password' ? 'password' : 'profile';
  const [tab, setTab] = useState<'profile' | 'password'>(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'password' || t === 'profile') {
      setTab(t);
    }
  }, [searchParams]);

  // Profile fields
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone);
  const [organisation, setOrganisation] = useState(user.organisation);
  const [website, setWebsite] = useState(user.website);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
    setPhone(user.phone);
    setOrganisation(user.organisation);
    setWebsite(user.website);
  }, [user.id, user.name, user.email, user.phone, user.organisation, user.website]);

  // Password fields
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);

  const handleTabChange = (nextTab: 'profile' | 'password') => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setProfileError('Enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setProfileError('Enter a valid email address.');
      return;
    }
    setProfileError(null);
    try {
      await updateProfile({ name, email, phone, organisation, website });
      showToast('Profile changes saved');
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'We couldn’t save your profile. Try again.'
      );
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPwd) {
      setPwdError('Enter your current password.');
      return;
    }
    if (newPwd.length < 8) {
      setPwdError('Use at least 8 characters for your new password.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('Enter the same new password in both fields.');
      return;
    }
    setPwdError(null);
    try {
      await updatePassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      showToast('Password updated');
    } catch (err) {
      setPwdError(
        err instanceof Error ? err.message : 'We couldn’t update your password. Try again.'
      );
    }
  };

  return (
    <section className="box" style={{ maxWidth: 720 }}>
      <h1 style={{ fontSize: 24, lineHeight: '32px', marginBottom: 12 }}>My Account</h1>

      <div className="page-tabs" role="tablist" aria-label="Account sections">
        <button
          type="button"
          role="tab"
          className="page-tab"
          aria-selected={tab === 'profile'}
          onClick={() => handleTabChange('profile')}
        >
          Personal Information
        </button>
        <button
          type="button"
          role="tab"
          className="page-tab"
          aria-selected={tab === 'password'}
          onClick={() => handleTabChange('password')}
        >
          Change Password
        </button>
      </div>

      {tab === 'profile' ? (
        <form onSubmit={handleSaveProfile}>
          {profileError && (
            <div className="wf-error-box" role="alert">
              <strong>✕</strong>
              <span>{profileError}</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="acc-name">Full name</label>
            <input
              id="acc-name"
              className="input-wire"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="acc-email">Email address</label>
            <input
              id="acc-email"
              type="email"
              className="input-wire"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="acc-phone">Phone number (optional)</label>
            <input
              id="acc-phone"
              className="input-wire"
              placeholder="Phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="acc-org">Organisation (optional)</label>
            <input
              id="acc-org"
              className="input-wire"
              value={organisation}
              onChange={(e) => setOrganisation(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="acc-web">Website (optional)</label>
            <input
              id="acc-web"
              className="input-wire"
              placeholder="https://..."
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <button type="submit" className="w-btn primary">
            Save changes
          </button>
        </form>
      ) : (
        <form onSubmit={handleUpdatePassword}>
          {pwdError && (
            <div className="wf-error-box" role="alert">
              <strong>✕</strong>
              <span>{pwdError}</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="pwd-current">Current password</label>
            <input
              id="pwd-current"
              type="password"
              className="input-wire"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="pwd-new">New password</label>
            <input
              id="pwd-new"
              type="password"
              className="input-wire"
              placeholder="New password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
            />
            <div className="wf-hint">Use at least 8 characters.</div>
          </div>

          <div className="field">
            <label htmlFor="pwd-confirm">Confirm password</label>
            <input
              id="pwd-confirm"
              type="password"
              className="input-wire"
              placeholder="Confirm password"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
            />
          </div>

          <button type="submit" className="w-btn primary">
            Update Password
          </button>
        </form>
      )}
    </section>
  );
};
