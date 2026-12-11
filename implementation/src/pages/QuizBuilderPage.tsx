import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, X } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { SUSTAINABILITY_AREAS } from '../data/seedData';
import { apiClient } from '../lib/apiClient';
import type {
  BuilderSelection,
  QuestionBankItem,
  QuizDefinition,
} from '../types/api';

interface SelectedBuilderItem {
  key: string;
  selection: BuilderSelection;
  bankId?: string;
  isLegacy?: boolean;
  sdgNum: number;
  area: string;
  prompt: string;
}

export const QuizBuilderPage: React.FC = () => {
  const { customQuizzes, saveCustomQuiz, deleteCustomQuiz, showToast } = useApp();

  const [bankItems, setBankItems] = useState<QuestionBankItem[]>([]);
  const [bankLoading, setBankLoading] = useState(true);
  const [bankError, setBankError] = useState<string | null>(null);

  const [mode, setMode] = useState<'list' | 'edit'>('list');
  const [step, setStep] = useState<1 | 2>(1);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedItems, setSelectedItems] = useState<SelectedBuilderItem[]>([]);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [bankArea, setBankArea] = useState('all');
  const [bankSdg, setBankSdg] = useState('all');
  const [bankSearch, setBankSearch] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadBank() {
      setBankLoading(true);
      setBankError(null);
      try {
        const res = await apiClient.getQuestionBank();
        if (!cancelled) setBankItems(res.items);
      } catch (err) {
        if (!cancelled) {
          setBankError(err instanceof Error ? err.message : 'Could not load question bank.');
        }
      } finally {
        if (!cancelled) setBankLoading(false);
      }
    }
    void loadBank();
    return () => {
      cancelled = true;
    };
  }, []);

  const startNewQuiz = () => {
    setEditingId(undefined);
    setTitle('');
    setDescription('');
    setSelectedItems([]);
    setTitleError(null);
    setStep(1);
    setMode('edit');
  };

  const startEditQuiz = async (quiz: QuizDefinition) => {
    setLoadingQuiz(true);
    setTitleError(null);
    try {
      const detail = await apiClient.getBuilderQuiz(quiz.id);
      setEditingId(detail.id);
      setTitle(detail.title);
      setDescription(detail.description);
      setSelectedItems(
        detail.questions.map((q) => ({
          key: `existing:${q.id}`,
          selection: { kind: 'existing', id: q.id },
          bankId: q.bankQuestionId || undefined,
          isLegacy: q.isLegacy,
          sdgNum: q.sdgNum,
          area: q.area,
          prompt: q.prompt,
        }))
      );
      setStep(1);
      setMode('edit');
    } catch {
      showToast('We couldn’t open this quiz for editing. Try again.');
    } finally {
      setLoadingQuiz(false);
    }
  };

  const sdgFilterOptions = useMemo(() => {
    const labels = Array.from(new Set(bankItems.map((b) => b.sdgLabel)));
    return labels.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [bankItems]);

  const bankFiltered = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    return bankItems.filter((item) => {
      const okArea = bankArea === 'all' || item.area === bankArea;
      const okSdg = bankSdg === 'all' || item.sdgLabel === bankSdg;
      const okSearch =
        !q ||
        item.prompt.toLowerCase().includes(q) ||
        item.sdgLabel.toLowerCase().includes(q);
      return okArea && okSdg && okSearch;
    });
  }, [bankItems, bankArea, bankSdg, bankSearch]);

  const isBankItemSelected = (bankId: string) =>
    selectedItems.some(
      (s) =>
        (s.selection.kind === 'bank' && s.selection.id === bankId) ||
        s.bankId === bankId
    );

  const handleAddBankItem = (item: QuestionBankItem) => {
    if (isBankItemSelected(item.id)) return;
    setSelectedItems((prev) => [
      ...prev,
      {
        key: `bank:${item.id}`,
        selection: { kind: 'bank', id: item.id },
        bankId: item.id,
        isLegacy: false,
        sdgNum: item.sdgNum,
        area: item.area,
        prompt: item.prompt,
      },
    ]);
  };

  const handleRemoveBankItem = (bankId: string) => {
    setSelectedItems((prev) =>
      prev.filter(
        (s) =>
          !(
            (s.selection.kind === 'bank' && s.selection.id === bankId) ||
            s.bankId === bankId
          )
      )
    );
  };

  const handleGoStep2 = () => {
    if (!title.trim()) {
      setTitleError('Enter a quiz title.');
      return;
    }
    setTitleError(null);
    setStep(2);
  };

  const handleSaveQuiz = async () => {
    if (!title.trim()) {
      setTitleError('Enter a quiz title.');
      setStep(1);
      return;
    }
    if (selectedItems.length === 0 || saving) return;

    setSaving(true);
    try {
      await saveCustomQuiz({
        id: editingId,
        title,
        description,
        selections: selectedItems.map((s) => s.selection),
      });
      showToast(
        `Quiz saved (${selectedItems.length} question${selectedItems.length === 1 ? '' : 's'})`
      );
      setMode('list');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'We couldn’t save this quiz. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteCustomQuiz(deleteTarget.id);
      showToast(`Deleted "${deleteTarget.title}"`);
      setDeleteTarget(null);
      setMode('list');
    } catch {
      showToast('We couldn’t delete this quiz. Try again.');
    }
  };

  if (mode === 'edit') {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <button type="button" className="w-btn" onClick={() => setMode('list')}>
            <ArrowLeft size={16} aria-hidden="true" /> Back to Quiz Builder
          </button>

          <div className="steps-bar" style={{ minWidth: 320 }}>
            <button
              type="button"
              className={`step-chip${step === 1 ? ' active' : ''}`}
              onClick={() => setStep(1)}
            >
              1. Quiz details
            </button>
            <button
              type="button"
              className={`step-chip${step === 2 ? ' active' : ''}`}
              onClick={handleGoStep2}
            >
              2. Choose questions ({selectedItems.length})
            </button>
          </div>
        </div>

        {step === 1 ? (
          <section className="box" style={{ maxWidth: 640 }}>
            <h1 style={{ fontSize: 22, lineHeight: '30px', marginBottom: 16 }}>
              Quiz Details
            </h1>

            {titleError && (
              <div className="wf-error-box" role="alert">
                <strong>✕</strong>
                <span>{titleError}</span>
              </div>
            )}

            <div className="field">
              <label htmlFor="qb-title">Title *</label>
              <input
                id="qb-title"
                className="input-wire"
                placeholder="e.g., Q4 Sustainability Onboarding"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (titleError) setTitleError(null);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="qb-desc">Description</label>
              <textarea
                id="qb-desc"
                className="input-wire"
                rows={3}
                placeholder="Short description for your learners..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                marginTop: 8,
              }}
            >
              {editingId ? (
                <button
                  type="button"
                  className="w-btn ghost"
                  onClick={() => setDeleteTarget({ id: editingId, title: title || 'this quiz' })}
                >
                  Delete quiz
                </button>
              ) : (
                <span />
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="w-btn" onClick={() => setMode('list')}>
                  Cancel
                </button>
                {editingId && selectedItems.length > 0 && (
                  <button
                    type="button"
                    className="w-btn"
                    disabled={saving}
                    onClick={() => void handleSaveQuiz()}
                  >
                    {saving ? 'Saving…' : 'Save details'}
                  </button>
                )}
                <button type="button" className="w-btn primary" onClick={handleGoStep2}>
                  <span>Next: Choose questions</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        ) : (
          <div className="builder-split">
            <section className="box builder-left-sticky">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  gap: 8,
                }}
              >
                <h2 style={{ fontSize: 18, lineHeight: '24px' }}>
                  {title.trim() || 'Untitled Quiz'}
                </h2>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>
                  {selectedItems.length} question{selectedItems.length === 1 ? '' : 's'}
                </span>
              </div>

              {selectedItems.length === 0 ? (
                <div className="box-dashed" style={{ margin: '16px 0', padding: 24 }}>
                  <p style={{ fontSize: 14 }}>
                    Select <strong>+ Add</strong> on any question from the Verified SDG Bank.
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gap: 8,
                    margin: '16px 0',
                    maxHeight: 420,
                    overflowY: 'auto',
                  }}
                >
                  {selectedItems.map((item, idx) => (
                    <div key={item.key} className="sel-q-row">
                      <strong>{idx + 1}.</strong>
                      <span className="sdg-num-sq">{item.sdgNum}</span>
                      <span>
                        {item.prompt}
                        {item.isLegacy && (
                          <span
                            className="pill"
                            style={{ marginLeft: 6, minHeight: 20, fontSize: 11 }}
                          >
                            Existing
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        className="w-btn sm"
                        aria-label={`Remove question ${idx + 1}`}
                        onClick={() =>
                          setSelectedItems((prev) => prev.filter((s) => s.key !== item.key))
                        }
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  paddingTop: 12,
                  borderTop: '1px solid var(--line-soft)',
                }}
              >
                <button type="button" className="w-btn" onClick={() => setStep(1)}>
                  <ArrowLeft size={15} aria-hidden="true" /> Back to Details
                </button>
                <div style={{ textAlign: 'right' }}>
                  <button
                    type="button"
                    className="w-btn primary"
                    disabled={selectedItems.length === 0 || saving}
                    onClick={() => void handleSaveQuiz()}
                  >
                    {saving
                      ? 'Saving…'
                      : `Save quiz (${selectedItems.length} ${
                          selectedItems.length === 1 ? 'question' : 'questions'
                        })`}
                  </button>
                  {selectedItems.length === 0 && (
                    <div className="wf-hint">Add at least one question to save this quiz.</div>
                  )}
                </div>
              </div>
            </section>

            <section className="box">
              <h2 style={{ fontSize: 18, lineHeight: '24px', marginBottom: 12 }}>
                Question bank
              </h2>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <select
                  className="input-wire"
                  aria-label="Filter question bank by topic"
                  value={bankArea}
                  onChange={(e) => setBankArea(e.target.value)}
                >
                  <option value="all">All topics</option>
                  {SUSTAINABILITY_AREAS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>

                <select
                  className="input-wire"
                  aria-label="Filter question bank by goal"
                  value={bankSdg}
                  onChange={(e) => setBankSdg(e.target.value)}
                >
                  <option value="all">All goals</option>
                  {sdgFilterOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="search"
                className="input-wire"
                style={{ width: '100%', marginBottom: 12 }}
                aria-label="Search questions"
                placeholder="Search questions..."
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
              />

              {bankLoading ? (
                <p style={{ fontSize: 14, color: 'var(--muted)' }}>Loading question bank…</p>
              ) : bankError ? (
                <div className="wf-error-box" role="alert">
                  <strong>✕</strong>
                  <span>{bankError}</span>
                </div>
              ) : bankFiltered.length === 0 ? (
                <div className="box-dashed" style={{ padding: 24 }}>
                  <p style={{ fontSize: 14 }}>
                    No questions match your filters. Try a different search or topic.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {bankFiltered.map((item) => {
                    const added = isBankItemSelected(item.id);
                    return (
                      <div key={item.id} className={`q-pick-item${added ? ' added' : ''}`}>
                        <span className="sdg-num-sq">{item.sdgNum}</span>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>{item.prompt}</div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                            {item.area} · {item.sdgLabel}
                          </div>
                        </div>
                        {added ? (
                          <button
                            type="button"
                            className="w-btn sm"
                            aria-label={`Remove question: ${item.prompt}`}
                            onClick={() => handleRemoveBankItem(item.id)}
                          >
                            <Check size={14} aria-hidden="true" /> Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="w-btn primary sm"
                            style={{ minHeight: 34 }}
                            aria-label={`Add question: ${item.prompt}`}
                            onClick={() => handleAddBankItem(item)}
                          >
                            <Plus size={14} aria-hidden="true" /> Add
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        <Modal
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          ariaLabel="Delete quiz confirmation"
        >
          <h2 style={{ fontSize: 20, lineHeight: '28px', marginBottom: 8 }}>
            Delete {deleteTarget?.title}?
          </h2>
          <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 20 }}>
            This quiz will be removed from Company quizzes. You can’t undo this.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="w-btn" onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button type="button" className="w-btn primary" onClick={handleConfirmDelete}>
              Delete quiz
            </button>
          </div>
        </Modal>
      </div>
    );
  }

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
        <div>
          <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Quiz Builder</h1>
          <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 4 }}>
            Create and manage custom quizzes for your company from the verified SDG question bank.
          </p>
        </div>

        <button type="button" className="w-btn primary" onClick={startNewQuiz}>
          <Plus size={16} aria-hidden="true" /> Create quiz
        </button>
      </div>

      {customQuizzes.length === 0 ? (
        <div className="box-dashed" style={{ marginTop: 18, padding: 36 }}>
          <strong style={{ color: 'var(--ink)', fontSize: 16 }}>
            No custom quizzes yet
          </strong>
          <p style={{ fontSize: 14, marginTop: 6 }}>
            Build a custom quiz using verified sustainability questions for your team.
          </p>
          <button
            type="button"
            className="w-btn primary"
            style={{ marginTop: 16 }}
            onClick={startNewQuiz}
          >
            <Plus size={16} aria-hidden="true" /> Create your first quiz
          </button>
        </div>
      ) : (
        <div className="table-wrap" style={{ marginTop: 18 }}>
          <table>
            <thead>
              <tr>
                <th scope="col">Quiz title</th>
                <th scope="col">Questions</th>
                <th scope="col">Updated</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {customQuizzes.map((q) => (
                <tr key={q.id}>
                  <td>
                    <strong>{q.title}</strong>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                      {q.overviewPrompt}
                    </div>
                  </td>
                  <td>{q.questionCount}</td>
                  <td style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    {q.updatedAt || '—'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="w-btn sm"
                        disabled={loadingQuiz}
                        onClick={() => void startEditQuiz(q)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="w-btn ghost sm"
                        onClick={() => setDeleteTarget({ id: q.id, title: q.title })}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        ariaLabel="Delete quiz confirmation"
      >
        <h2 style={{ fontSize: 20, lineHeight: '28px', marginBottom: 8 }}>
          Delete {deleteTarget?.title}?
        </h2>
        <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 20 }}>
          This quiz will be removed from Company quizzes. You can’t undo this.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="w-btn" onClick={() => setDeleteTarget(null)}>
            Cancel
          </button>
          <button type="button" className="w-btn primary" onClick={handleConfirmDelete}>
            Delete quiz
          </button>
        </div>
      </Modal>
    </section>
  );
};
