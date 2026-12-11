import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, Plus, Upload, X } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { computeTotalSdgPoints } from '../lib/scoring';

function neutralizeCsvCell(cell: string): string {
  const raw = String(cell ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((row) => row.map((cell) => neutralizeCsvCell(cell)).join(','))
    .join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const ManageUsersPage: React.FC = () => {
  const { cohortMembers, addCohortMember, scoringConfig, showToast } = useApp();

  const [cohortFilter, setCohortFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newCohort, setNewCohort] = useState('Cohort A');
  const [addError, setAddError] = useState<string | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importCohort, setImportCohort] = useState('Cohort A');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [selectedUser, setSelectedUser] = useState<(typeof cohortMembers)[number] | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cohortMembers.filter((u) => {
      const okCohort = cohortFilter === 'all' || u.cohort === cohortFilter;
      const okSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q);
      return okCohort && okSearch;
    });
  }, [cohortMembers, cohortFilter, search]);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setAddError('Enter the user’s full name.');
      return;
    }
    if (!newEmail.trim() || !newEmail.includes('@')) {
      setAddError('Enter a valid email address.');
      return;
    }
    try {
      const addedName = newName.trim();
      await addCohortMember(addedName, newEmail.trim(), newCohort);
      setNewName('');
      setNewEmail('');
      setAddError(null);
      setAddModalOpen(false);
      showToast(`${addedName} was added to ${newCohort}.`);
    } catch (err) {
      setAddError(
        err instanceof Error ? err.message : 'We couldn’t add this user. Try again.'
      );
    }
  };

  const handleExportResults = () => {
    const rows: string[][] = [
      ['Name', 'Email', 'Group', 'Leaderboard Points', 'Topic Quizzes Passed'],
      ...filteredUsers.map((u) => {
        const pts = computeTotalSdgPoints(u.bestSdgPercentages, scoringConfig);
        const passedSdgs = Object.entries(u.bestSdgPercentages)
          .filter(([, pct]) => pct >= scoringConfig.passingThreshold)
          .map(([n]) => `Goal ${n}`)
          .join('; ');
        return [u.name, u.email, u.cohort, String(pts), passedSdgs || 'None'];
      }),
    ];
    downloadCsv('quizzability-results.csv', rows);
    setExportOpen(false);
    showToast('Downloaded quizzability-results.csv');
  };

  const handleExportByGoal = () => {
    const rows: string[][] = [['Goal', 'Learners Passed', 'Average Best Score (%)']];
    for (let sdg = 1; sdg <= 17; sdg++) {
      const scores = filteredUsers
        .map((u) => u.bestSdgPercentages[sdg])
        .filter((v): v is number => v !== undefined);
      const passedCount = scores.filter((s) => s >= scoringConfig.passingThreshold).length;
      const avg =
        scores.length > 0
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : 0;
      rows.push([`Goal ${sdg}`, String(passedCount), scores.length > 0 ? String(avg) : '—']);
    }
    downloadCsv('quizzability-results-by-goal.csv', rows);
    setExportOpen(false);
    showToast('Downloaded quizzability-results-by-goal.csv');
  };

  const handleDownloadTemplate = () => {
    downloadCsv('quizzability-users-template.csv', [
      ['Full Name', 'Email Address', 'Group'],
      ['Example Learner', 'learner@example.invalid', 'Cohort A'],
    ]);
    showToast('Downloaded quizzability-users-template.csv');
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFileName) {
      setImportError('Select a .csv spreadsheet file before importing.');
      return;
    }
    setImportError('Bulk spreadsheet import is not connected to the server yet. Use Add user to add learners individually.');
  };

  return (
    <section className="box">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Manage Users</h1>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="w-btn primary"
            onClick={() => {
              setAddError(null);
              setAddModalOpen(true);
            }}
          >
            <Plus size={16} aria-hidden="true" /> Add User
          </button>

          <button
            type="button"
            className="w-btn"
            onClick={() => {
              setImportError(null);
              setImportModalOpen(true);
            }}
          >
            <Upload size={15} aria-hidden="true" /> Import XLSX
          </button>

          <div className="export-wrap" ref={exportRef}>
            <button
              type="button"
              className="w-btn"
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              onClick={() => setExportOpen((o) => !o)}
            >
              <span>Export</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {exportOpen && (
              <div className="dropdown-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportResults}
                >
                  <span>Download results (.csv)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportByGoal}
                >
                  <span>Download results by goal (.csv)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          marginTop: 16,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="input-wire"
            style={{ width: 190 }}
            aria-label="Filter users by group"
            value={cohortFilter}
            onChange={(e) => setCohortFilter(e.target.value)}
          >
            <option value="all">All groups</option>
            <option value="Cohort A">Cohort A</option>
            <option value="Cohort B">Cohort B</option>
          </select>

          <input
            type="search"
            className="input-wire"
            style={{ width: 220 }}
            aria-label="Search name or email"
            placeholder="Search name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <span style={{ fontSize: 13, color: 'var(--muted)' }}>
          {filteredUsers.length} member{filteredUsers.length === 1 ? '' : 's'} shown
        </span>
      </div>

      {filteredUsers.length === 0 ? (
        <div className="box-dashed" style={{ marginTop: 16, padding: 28 }}>
          <p style={{ fontSize: 14 }}>No users match your current filter.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Group</th>
                <th scope="col" style={{ textAlign: 'right' }}>Leaderboard points</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const pts = computeTotalSdgPoints(u.bestSdgPercentages, scoringConfig);
                return (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong>
                    </td>
                    <td>{u.email}</td>
                    <td>{u.cohort}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{pts} pts</td>
                    <td>
                      <button
                        type="button"
                        className="w-btn ghost sm"
                        style={{ color: 'var(--brand-hover)', textDecoration: 'underline' }}
                        aria-label={`View user ${u.name}`}
                        onClick={() => setSelectedUser(u)}
                      >
                        View user
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add User Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        ariaLabel="Add a new user"
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
          }}
        >
          <h2 style={{ fontSize: 18, lineHeight: '24px' }}>Add a New User</h2>
          <button
            type="button"
            className="w-btn sm"
            onClick={() => setAddModalOpen(false)}
            aria-label="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleAddUser}>
          {addError && (
            <div className="wf-error-box" role="alert">
              <strong>✕</strong>
              <span>{addError}</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="add-user-name">Full Name *</label>
            <input
              id="add-user-name"
              className="input-wire"
              placeholder="e.g., Example Learner"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="add-user-email">Email Address *</label>
            <input
              id="add-user-email"
              type="email"
              className="input-wire"
              placeholder="learner@example.invalid"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="add-user-cohort">Class / Cohort *</label>
            <select
              id="add-user-cohort"
              className="input-wire"
              value={newCohort}
              onChange={(e) => setNewCohort(e.target.value)}
            >
              <option value="Cohort A">Cohort A</option>
              <option value="Cohort B">Cohort B</option>
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
            <button
              type="button"
              className="w-btn"
              onClick={() => setAddModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="w-btn primary">
              Save User
            </button>
          </div>
        </form>
      </Modal>

      {/* Import XLSX Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        ariaLabel="Import users from spreadsheet"
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
          }}
        >
          <h2 style={{ fontSize: 18, lineHeight: '24px' }}>Import Users (.xlsx)</h2>
          <button
            type="button"
            className="w-btn sm"
            onClick={() => setImportModalOpen(false)}
            aria-label="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleImportSubmit}>
          {importError && (
            <div className="wf-error-box" role="alert">
              <strong>✕</strong>
              <span>{importError}</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="import-cohort">Target Class / Cohort *</label>
            <select
              id="import-cohort"
              className="input-wire"
              value={importCohort}
              onChange={(e) => setImportCohort(e.target.value)}
            >
              <option value="Cohort A">Cohort A</option>
              <option value="Cohort B">Cohort B</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="import-file">Spreadsheet File (.xlsx)</label>
            <div className="box-dashed" style={{ padding: 24 }}>
              <input
                id="import-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setImportFileName(file ? file.name : null);
                  setImportError(null);
                }}
              />
              {importFileName && (
                <p style={{ marginTop: 8, fontSize: 13, color: 'var(--ink)' }}>
                  Selected: <strong>{importFileName}</strong>
                </p>
              )}
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <button
              type="button"
              className="w-btn ghost sm"
              onClick={handleDownloadTemplate}
            >
              <Download size={14} aria-hidden="true" /> Download sample spreadsheet (.csv)
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              className="w-btn"
              onClick={() => setImportModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="w-btn primary">
              Import Users
            </button>
          </div>
        </form>
      </Modal>

      {/* User Detail Modal */}
      <Modal
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        ariaLabel="User details"
      >
        {selectedUser && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="circle">{selectedUser.initials}</span>
                <div>
                  <h2 style={{ fontSize: 18, lineHeight: '24px' }}>{selectedUser.name}</h2>
                  <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                    {selectedUser.email} · {selectedUser.cohort}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="w-btn sm"
                onClick={() => setSelectedUser(null)}
                aria-label="Close"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <p style={{ fontSize: 14, marginBottom: 12 }}>
              Leaderboard points:{' '}
              <strong>
                {computeTotalSdgPoints(selectedUser.bestSdgPercentages, scoringConfig)} points
              </strong>
            </p>
            <p style={{ fontSize: 13, color: 'var(--muted)' }}>
              Topic quizzes passed:{' '}
              {Object.entries(selectedUser.bestSdgPercentages).filter(
                ([, pct]) => pct >= scoringConfig.passingThreshold
              ).length > 0
                ? Object.entries(selectedUser.bestSdgPercentages)
                    .filter(([, pct]) => pct >= scoringConfig.passingThreshold)
                    .map(([n]) => `Goal ${n}`)
                    .join(', ')
                : 'No topic quizzes passed yet'}
            </p>
          </div>
        )}
      </Modal>
    </section>
  );
};
