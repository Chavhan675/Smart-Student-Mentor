import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Lock,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import {
  buildLiveEssaySuggestions,
  countWords,
  evaluateCompletedSections,
  evaluateEssayReadiness,
  extractPlainSuggestionSteps,
  generateUniqueEssayId,
  MTE_MISSIONS,
} from '../lib/mte-utils.ts';
import { mteSubmissionValidationSchema } from '../lib/validation.ts';
import {
  deletePrivateDocument,
  uploadPrivateDocument,
} from '../lib/firestore-service.ts';
import type { MteSubmission, PrivateDocument } from '../types/mte.ts';

interface MteMissionEditorProps {
  initialDraft: Omit<MteSubmission, 'createdAt' | 'updatedAt'>;
  isNewRecord: boolean;
  documents: PrivateDocument[];
  onRefreshDocuments: () => Promise<void>;
  onSaveDraft: (
    draft: Omit<MteSubmission, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => Promise<void>;
  onSubmitFinal: (
    submission: Omit<MteSubmission, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => Promise<void>;
  onCancel: () => void;
}

const ALLOWED_MIME: Record<string, PrivateDocument['mimeType']> = {
  'application/pdf': 'application/pdf',
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'text/plain': 'text/plain',
};

function clampNumber(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

const VALIDATION_SECTION_LABELS: Record<string, string> = {
  academicProgress: 'Section 1 (Academic Progress)',
  coCurricular: 'Section 2 (Activities & Plan)',
  financialRequirements: 'Section 3 (Financial Requirement)',
  difficulties: 'Section 4 (Difficulties)',
  examResults: 'Section 5 (Exam Results)',
  readingRecords: 'Section 6 (Reading & Videos)',
  habits: 'Section 7 (Daily Habits)',
  socialLearning: 'Section 8 (New Connections)',
  essay: 'Section 9 (Monthly Essay)',
  actionPlan: 'Section 10 (Action Plan)',
};

function formatFriendlyValidationIssue(path: PropertyKey[], message: string): string {
  const rootKey = typeof path[0] === 'string' ? path[0] : '';
  const friendlySection = VALIDATION_SECTION_LABELS[rootKey];
  return friendlySection ? `${friendlySection}: ${message}` : message;
}

export const MteMissionEditor: React.FC<MteMissionEditorProps> = ({
  initialDraft,
  isNewRecord,
  documents,
  onRefreshDocuments,
  onSaveDraft,
  onSubmitFinal,
  onCancel,
}) => {
  const [draft, setDraft] = useState<Omit<MteSubmission, 'createdAt' | 'updatedAt'>>(initialDraft);
  const [isNew, setIsNew] = useState(isNewRecord);
  const [activeSection, setActiveSection] = useState<number>(1);
  const [reviewMode, setReviewMode] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);

  const dirtyRef = useRef(false);

  const updateDraft = (updater: (prev: Omit<MteSubmission, 'createdAt' | 'updatedAt'>) => Omit<MteSubmission, 'createdAt' | 'updatedAt'>) => {
    dirtyRef.current = true;
    setDraft((prev) => {
      const next = updater(prev);
      const { completedSections, xpEarned } = evaluateCompletedSections(next);
      return { ...next, completedSections, xpEarned };
    });
  };

  // Debounced autosave every 4 seconds when draft has unsaved changes
  useEffect(() => {
    const timer = setInterval(async () => {
      if (!dirtyRef.current || reviewMode || submitting) return;
      dirtyRef.current = false;
      setSavingState('saving');
      try {
        await onSaveDraft(draft, isNew);
        if (isNew) setIsNew(false);
        setSavingState('saved');
        setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch {
        setSavingState('error');
        dirtyRef.current = true;
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [draft, isNew, onSaveDraft, reviewMode, submitting]);

  const handleManualSave = async () => {
    dirtyRef.current = false;
    setSavingState('saving');
    try {
      await onSaveDraft(draft, isNew);
      if (isNew) setIsNew(false);
      setSavingState('saved');
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch {
      setSavingState('error');
    }
  };

  const handleFileUpload = async (file: File, folderCategory: string) => {
    setUploadError('');
    const mime = ALLOWED_MIME[file.type];
    if (!mime) {
      setUploadError('Supported formats: PDF, PNG, JPG, or TXT.');
      return;
    }
    if (file.size > 650 * 1024) {
      setUploadError('File exceeds 650 KB limit for private encrypted record storage.');
      return;
    }
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
      await uploadPrivateDocument({
        ownerId: draft.studentId,
        studentId: draft.studentId,
        assignedMentorId: draft.assignedMentorId || '',
        submissionId: draft.id,
        storagePath: `student-documents/${draft.studentId}/${draft.id}/${folderCategory}_${safeFileName}`,
        fileName: safeFileName,
        mimeType: mime,
        sizeBytes: file.size,
        dataBase64: base64,
      });
      await onRefreshDocuments();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const validateForFinalReview = () => {
    const normalizedEssay = {
      ...draft.essay,
      wordCount: countWords(draft.essay.content),
    };
    const parsed = mteSubmissionValidationSchema.safeParse({
      academicProgress: draft.academicProgress,
      coCurricular: draft.coCurricular,
      financialRequirements: draft.financialRequirements,
      difficulties: draft.difficulties,
      examResults: draft.examResults,
      readingRecords: draft.readingRecords,
      habits: draft.habits,
      socialLearning: draft.socialLearning,
      essay: normalizedEssay,
      actionPlan: draft.actionPlan,
    });
    if (!parsed.success) {
      setValidationErrors(
        parsed.error.issues.map((issue) =>
          formatFriendlyValidationIssue(issue.path, issue.message)
        )
      );
      return false;
    }
    setValidationErrors([]);
    return true;
  };

  const handleOpenFinalReview = async () => {
    await handleManualSave();
    validateForFinalReview();
    setReviewMode(true);
  };

  const handleConfirmedSubmit = async () => {
    setSubmitError('');
    if (!validateForFinalReview()) {
      setConfirmModalOpen(false);
      return;
    }
    setSubmitting(true);
    try {
      const resolvedEssayId = generateUniqueEssayId({
        submissionId: draft.id,
        studentId: draft.studentId,
        academicYear: draft.academicYear,
        month: draft.month,
        existingEssayId: draft.essay.essayId,
      });
      const normalizedDraft: Omit<MteSubmission, 'createdAt' | 'updatedAt'> = {
        ...draft,
        essay: {
          ...draft.essay,
          essayId: resolvedEssayId,
          wordCount: countWords(draft.essay.content),
        },
      };
      const { completedSections, xpEarned } = evaluateCompletedSections(normalizedDraft);
      const finalRecord: Omit<MteSubmission, 'createdAt' | 'updatedAt'> = {
        ...normalizedDraft,
        completedSections,
        xpEarned,
        status: 'submitted',
        aiJobStatus: 'queued',
        submittedAt: new Date().toISOString(),
      };
      await onSubmitFinal(finalRecord, isNew);
      setConfirmModalOpen(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit MTE. Your draft is preserved.');
      setConfirmModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const completedCount = draft.completedSections.filter((n) => n !== 11).length;
  const progressPct = Math.round((completedCount / 10) * 100);
  const currentMission = MTE_MISSIONS.find((m) => m.sectionNumber === activeSection)!;
  const submissionDocs = documents.filter((d) => d.submissionId === draft.id);

  return (
    <div className="space-y-6">
      {/* Top Mission Journey Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1 text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Dashboard
              </button>
              <span aria-hidden="true">·</span>
              <span>{draft.monthLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{draft.academicYear}</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Monthly Thinking Exercise
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {savingState === 'saving'
                ? 'Saving draft...'
                : savingState === 'saved'
                ? `Saved at ${lastSavedAt}`
                : savingState === 'error'
                ? 'Saving...'
                : 'Draft ready'}
            </span>
            <button
              type="button"
              onClick={() => void handleManualSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => void handleOpenFinalReview()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg transition-colors cursor-pointer"
            >
              Review &amp; Submit
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Sections Completed ({completedCount} of 10)</span>
            <span className="font-mono tabular-nums font-medium">{progressPct}%</span>
          </div>
          <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0F5C4D] dark:bg-teal-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Split: 11 Mission Cards + Active Section Editor (or Final Review Screen) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 11 Mission Cards */}
        <aside className="lg:col-span-4 space-y-2.5">
          {MTE_MISSIONS.map((mission) => {
            const isCompleted = draft.completedSections.includes(mission.sectionNumber);
            const isActive = !reviewMode && activeSection === mission.sectionNumber;
            return (
              <button
                key={mission.sectionNumber}
                type="button"
                onClick={() => {
                  setReviewMode(false);
                  setActiveSection(mission.sectionNumber);
                }}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 border-[#0F5C4D] dark:border-teal-500 ring-1 ring-[#0F5C4D]/20'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {mission.officialTitle}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {mission.description}
                    </p>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    {isCompleted ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {mission.sectionNumber}/11
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right: Active Mission Form OR Final Review */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8 space-y-6">
          {reviewMode ? (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Final Review Before Submission
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  Verify all 11 sections below before submitting your monthly record.
                </p>
              </div>

              {submitError && (
                <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                  {submitError}
                </div>
              )}

              {validationErrors.length > 0 && (
                <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4" />
                    Please complete the remaining required fields:
                  </div>
                  <ul className="list-disc pl-5 text-xs text-red-700 dark:text-red-300 space-y-1">
                    {validationErrors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                {MTE_MISSIONS.map((m) => {
                  const done = draft.completedSections.includes(m.sectionNumber);
                  return (
                    <div
                      key={m.sectionNumber}
                      className="flex items-center justify-between gap-4 py-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {m.officialTitle}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {m.sectionNumber === 11
                            ? 'Completed by Mentor after submission'
                            : done
                            ? 'Ready'
                            : 'Needs attention'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewMode(false);
                          setActiveSection(m.sectionNumber);
                        }}
                        className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        Edit Section
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReviewMode(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Continue Editing
                </button>
                <button
                  type="button"
                  disabled={validationErrors.length > 0}
                  onClick={() => setConfirmModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Submit Completed MTE
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <p className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400">
                  Section {currentMission.sectionNumber} of 11
                </p>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {currentMission.officialTitle}
                </h2>
              </div>

              {/* SECTION 1: Academic Progress / Vacation Plan */}
              {activeSection === 1 && (
                <div className="space-y-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Subjects, Self-Assessment (1–10) &amp; Justification
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            academicProgress: {
                              ...p.academicProgress,
                              subjects: [
                                ...p.academicProgress.subjects,
                                { subjectName: '', selfAssessment: 7, justification: '' },
                              ],
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Subject
                      </button>
                    </div>

                    {draft.academicProgress.subjects.map((sub, idx) => (
                      <div
                        key={idx}
                        className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="md:col-span-2">
                            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Subject Name
                            </label>
                            <input
                              type="text"
                              value={sub.subjectName}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.academicProgress.subjects];
                                  next[idx] = { ...next[idx], subjectName: e.target.value };
                                  return { ...p, academicProgress: { ...p.academicProgress, subjects: next } };
                                })
                              }
                              placeholder="e.g., Data Structures / Mathematics"
                              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Self-Assessment (1–10)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={10}
                              value={sub.selfAssessment}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.academicProgress.subjects];
                                  next[idx] = {
                                    ...next[idx],
                                    selfAssessment: clampNumber(e.target.value, 1, 10, 1),
                                  };
                                  return { ...p, academicProgress: { ...p.academicProgress, subjects: next } };
                                })
                              }
                              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Justification (Why did you assign this self-assessment?)
                          </label>
                          <textarea
                            rows={2}
                            value={sub.justification}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.academicProgress.subjects];
                                next[idx] = { ...next[idx], justification: e.target.value };
                                return { ...p, academicProgress: { ...p.academicProgress, subjects: next } };
                              })
                            }
                            placeholder="Explain topics mastered, attendance, test performance, or areas needing work..."
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                        {draft.academicProgress.subjects.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                academicProgress: {
                                  ...p.academicProgress,
                                  subjects: p.academicProgress.subjects.filter((_, i) => i !== idx),
                                },
                              }))
                            }
                            className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> Remove Subject
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Vacation / Study Plan Notes
                    </label>
                    <textarea
                      rows={2}
                      value={draft.academicProgress.vacationOrStudyPlanNotes}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          academicProgress: { ...p.academicProgress, vacationOrStudyPlanNotes: e.target.value },
                        }))
                      }
                      placeholder="Describe your study timetable or vacation preparation plan..."
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Real Life Project Title
                      </label>
                      <input
                        type="text"
                        value={draft.academicProgress.realLifeProjectTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            academicProgress: { ...p.academicProgress, realLifeProjectTitle: e.target.value },
                          }))
                        }
                        placeholder="e.g., Community Water Testing Kit"
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Extra English Activities Completed
                      </label>
                      <input
                        type="text"
                        value={draft.academicProgress.extraEnglishActivities}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            academicProgress: { ...p.academicProgress, extraEnglishActivities: e.target.value },
                          }))
                        }
                        placeholder="e.g., Daily newspaper summaries, 15 min speaking practice"
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Real Life Project Progress &amp; Learnings
                    </label>
                    <textarea
                      rows={3}
                      value={draft.academicProgress.realLifeProjectProgress}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          academicProgress: { ...p.academicProgress, realLifeProjectProgress: e.target.value },
                        }))
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Extra English Reflection
                    </label>
                    <textarea
                      rows={2}
                      value={draft.academicProgress.extraEnglishReflection}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          academicProgress: { ...p.academicProgress, extraEnglishReflection: e.target.value },
                        }))
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* SECTION 2: Co and Extra Curricular Progress-Plan */}
              {activeSection === 2 && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Co &amp; Extra Curricular Activities
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          coCurricular: {
                            ...p.coCurricular,
                            activities: [
                              ...p.coCurricular.activities,
                              { activityName: '', category: 'Sports / Club / Volunteering', participationAndProgress: '' },
                            ],
                          },
                        }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Activity
                    </button>
                  </div>

                  {draft.coCurricular.activities.map((act, idx) => (
                    <div key={idx} className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={act.activityName}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.coCurricular.activities];
                              next[idx] = { ...next[idx], activityName: e.target.value };
                              return { ...p, coCurricular: { ...p.coCurricular, activities: next } };
                            })
                          }
                          placeholder="Activity name (e.g., NSS, Robotics Club, Debate)"
                          className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <input
                          type="text"
                          value={act.category}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.coCurricular.activities];
                              next[idx] = { ...next[idx], category: e.target.value };
                              return { ...p, coCurricular: { ...p.coCurricular, activities: next } };
                            })
                          }
                          placeholder="Category"
                          className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={act.participationAndProgress}
                        onChange={(e) =>
                          updateDraft((p) => {
                            const next = [...p.coCurricular.activities];
                            next[idx] = { ...next[idx], participationAndProgress: e.target.value };
                            return { ...p, coCurricular: { ...p.coCurricular, activities: next } };
                          })
                        }
                        placeholder="Participation details, role played, and progress..."
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  ))}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Overall Co &amp; Extra Curricular Progress-Plan Summary
                    </label>
                    <textarea
                      rows={3}
                      value={draft.coCurricular.overallPlan}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          coCurricular: { ...p.coCurricular, overallPlan: e.target.value },
                        }))
                      }
                      placeholder="Summarize what you participated in and your upcoming plan..."
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* SECTION 3: Financial Requirement for next 3 months */}
              {activeSection === 3 && (
                <div className="space-y-5">
                  <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300">
                    This section records upcoming academic/living financial support requests and voucher submission dates for Guruji Education Foundation review. It carries 0 XP and never affects academic scoring.
                  </div>

                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.financialRequirements.hasRequirement}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          financialRequirements: { ...p.financialRequirements, hasRequirement: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-[#0F5C4D]"
                    />
                    I have financial requirements to submit for the next 3 months
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Earlier Receipts / Vouchers Submitted Date
                      </label>
                      <input
                        type="date"
                        value={draft.financialRequirements.earlierReceiptsSubmittedDate}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            financialRequirements: {
                              ...p.financialRequirements,
                              earlierReceiptsSubmittedDate: e.target.value,
                            },
                          }))
                        }
                        className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Voucher / Receipt Remarks
                      </label>
                      <input
                        type="text"
                        value={draft.financialRequirements.voucherRemarks}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            financialRequirements: { ...p.financialRequirements, voucherRemarks: e.target.value },
                          }))
                        }
                        placeholder="Reference or receipt notes"
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  {draft.financialRequirements.hasRequirement && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Three Financial Requirement Entries (Next 3 Months)
                      </h3>
                      {draft.financialRequirements.entries.map((entry, idx) => (
                        <div key={idx} className="grid grid-cols-1 md:grid-cols-4 gap-3 p-3.5 border border-slate-200 dark:border-slate-800 rounded-lg">
                          <input
                            type="text"
                            value={entry.monthWindow}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.financialRequirements.entries];
                                next[idx] = { ...next[idx], monthWindow: e.target.value };
                                return { ...p, financialRequirements: { ...p.financialRequirements, entries: next } };
                              })
                            }
                            placeholder={`Month ${idx + 1}`}
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <input
                            type="text"
                            value={entry.purpose}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.financialRequirements.entries];
                                next[idx] = { ...next[idx], purpose: e.target.value };
                                return { ...p, financialRequirements: { ...p.financialRequirements, entries: next } };
                              })
                            }
                            placeholder="Purpose (Tuition, Hostel, Books)"
                            className="md:col-span-2 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <input
                            type="number"
                            min={0}
                            value={entry.amountInr}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.financialRequirements.entries];
                                next[idx] = {
                                  ...next[idx],
                                  amountInr: clampNumber(e.target.value, 0, 10000000, 0),
                                };
                                return { ...p, financialRequirements: { ...p.financialRequirements, entries: next } };
                              })
                            }
                            placeholder="INR Amount"
                            className="px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Private Receipt Upload */}
                  <div className="pt-2 space-y-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Attach Private Receipt / Fee Voucher (Optional · PDF/PNG/JPG up to 650 KB)
                    </label>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                      <FileUp className="w-3.5 h-3.5" />
                      {uploading ? 'Uploading...' : 'Upload Private Receipt'}
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.png,.jpg,.jpeg,.txt"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleFileUpload(f, 'receipt');
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* SECTION 4: Difficulties (Social, Family, etc.) */}
              {activeSection === 4 && (
                <div className="space-y-5">
                  <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300">
                    Share any social, family, health, or academic difficulties honestly so your mentor and the Foundation can support you. This section is strictly confidential and never affects XP or performance metrics.
                  </div>

                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.difficulties.hasDifficultiesToShare}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          difficulties: { ...p.difficulties, hasDifficultiesToShare: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-[#0F5C4D]"
                    />
                    I would like to share difficulties or support needs this month
                  </label>

                  {draft.difficulties.hasDifficultiesToShare && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Social / Family Difficulties
                        </label>
                        <textarea
                          rows={3}
                          value={draft.difficulties.socialOrFamilyDifficulties}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              difficulties: { ...p.difficulties, socialOrFamilyDifficulties: e.target.value },
                            }))
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Academic / Other Challenges
                        </label>
                        <textarea
                          rows={2}
                          value={draft.difficulties.academicOrOtherDifficulties}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              difficulties: { ...p.difficulties, academicOrOtherDifficulties: e.target.value },
                            }))
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Support Required from Mentor / Foundation
                        </label>
                        <textarea
                          rows={2}
                          value={draft.difficulties.supportRequired}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              difficulties: { ...p.difficulties, supportRequired: e.target.value },
                            }))
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SECTION 5: Results of the exams */}
              {activeSection === 5 && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.examResults.noExamsThisMonth}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            examResults: { ...p.examResults, noExamsThisMonth: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-[#0F5C4D]"
                      />
                      No exams taken / declared this month
                    </label>

                    {!draft.examResults.noExamsThisMonth && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            examResults: {
                              ...p.examResults,
                              exams: [
                                ...p.examResults.exams,
                                {
                                  examName: '',
                                  examCategory: 'Regular College / University',
                                  examDate: '',
                                  marksOrGrade: '',
                                  maxMarksOrScale: '',
                                  reflection: '',
                                },
                              ],
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Exam Result
                      </button>
                    )}
                  </div>

                  {!draft.examResults.noExamsThisMonth &&
                    draft.examResults.exams.map((ex, idx) => (
                      <div key={idx} className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={ex.examName}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.examResults.exams];
                                next[idx] = { ...next[idx], examName: e.target.value };
                                return { ...p, examResults: { ...p.examResults, exams: next } };
                              })
                            }
                            placeholder="Exam name (e.g., Mid-Sem Physics)"
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <select
                            value={ex.examCategory}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.examResults.exams];
                                next[idx] = {
                                  ...next[idx],
                                  examCategory: e.target.value as 'Regular College / University' | 'Other / Competitive',
                                };
                                return { ...p, examResults: { ...p.examResults, exams: next } };
                              })
                            }
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="Regular College / University">Regular College / University</option>
                            <option value="Other / Competitive">Other / Competitive</option>
                          </select>
                          <input
                            type="date"
                            value={ex.examDate}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.examResults.exams];
                                next[idx] = { ...next[idx], examDate: e.target.value };
                                return { ...p, examResults: { ...p.examResults, exams: next } };
                              })
                            }
                            className="px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={ex.marksOrGrade}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.examResults.exams];
                                next[idx] = { ...next[idx], marksOrGrade: e.target.value };
                                return { ...p, examResults: { ...p.examResults, exams: next } };
                              })
                            }
                            placeholder="Marks / Grade obtained (e.g., 84 or 8.9 CGPA)"
                            className="px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <input
                            type="text"
                            value={ex.maxMarksOrScale}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.examResults.exams];
                                next[idx] = { ...next[idx], maxMarksOrScale: e.target.value };
                                return { ...p, examResults: { ...p.examResults, exams: next } };
                              })
                            }
                            placeholder="Max marks / Scale (e.g., 100 or 10.0)"
                            className="px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={ex.reflection}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.examResults.exams];
                              next[idx] = { ...next[idx], reflection: e.target.value };
                              return { ...p, examResults: { ...p.examResults, exams: next } };
                            })
                          }
                          placeholder="Reflection on performance and preparation..."
                          className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    ))}

                  <div className="pt-2 space-y-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Attach Private Marksheet / Scorecard (Optional · PDF/PNG/JPG up to 650 KB)
                    </label>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                      <FileUp className="w-3.5 h-3.5" />
                      {uploading ? 'Uploading...' : 'Upload Marksheet'}
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.png,.jpg,.jpeg,.txt"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleFileUpload(f, 'exam');
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* SECTION 6: Reading Books / Watching Videos */}
              {activeSection === 6 && (
                <div className="space-y-6">
                  {/* Ladder Items */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Ladder Books / Videos Read &amp; Reviewed
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            readingRecords: {
                              ...p.readingRecords,
                              ladderItems: [
                                ...p.readingRecords.ladderItems,
                                { title: '', mediaType: 'Book', isLadder: true, ladderStatus: 'In Progress', reviewSummary: '' },
                              ],
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Ladder Book/Video
                      </button>
                    </div>
                    {draft.readingRecords.ladderItems.map((item, idx) => (
                      <div key={idx} className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.readingRecords.ladderItems];
                                next[idx] = { ...next[idx], title: e.target.value };
                                return { ...p, readingRecords: { ...p.readingRecords, ladderItems: next } };
                              })
                            }
                            placeholder="Title of Ladder book/video"
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <select
                            value={item.mediaType}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.readingRecords.ladderItems];
                                next[idx] = { ...next[idx], mediaType: e.target.value as 'Book' | 'Video' };
                                return { ...p, readingRecords: { ...p.readingRecords, ladderItems: next } };
                              })
                            }
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="Book">Book</option>
                            <option value="Video">Video</option>
                          </select>
                          <select
                            value={item.ladderStatus}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.readingRecords.ladderItems];
                                next[idx] = {
                                  ...next[idx],
                                  ladderStatus: e.target.value as 'Not Started' | 'In Progress' | 'Completed',
                                };
                                return { ...p, readingRecords: { ...p.readingRecords, ladderItems: next } };
                              })
                            }
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="Not Started">Not Started</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={item.reviewSummary}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.readingRecords.ladderItems];
                              next[idx] = { ...next[idx], reviewSummary: e.target.value };
                              return { ...p, readingRecords: { ...p.readingRecords, ladderItems: next } };
                            })
                          }
                          placeholder="Your review and key takeaways..."
                          className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Other Books / Videos */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Other Books / Videos Read &amp; Reviewed
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            readingRecords: {
                              ...p.readingRecords,
                              otherItems: [
                                ...p.readingRecords.otherItems,
                                { title: '', mediaType: 'Book', isLadder: false, ladderStatus: 'Completed', reviewSummary: '' },
                              ],
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Other Book/Video
                      </button>
                    </div>
                    {draft.readingRecords.otherItems.map((item, idx) => (
                      <div key={idx} className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.readingRecords.otherItems];
                                next[idx] = { ...next[idx], title: e.target.value };
                                return { ...p, readingRecords: { ...p.readingRecords, otherItems: next } };
                              })
                            }
                            placeholder="Title of other book/video"
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <select
                            value={item.mediaType}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.readingRecords.otherItems];
                                next[idx] = { ...next[idx], mediaType: e.target.value as 'Book' | 'Video' };
                                return { ...p, readingRecords: { ...p.readingRecords, otherItems: next } };
                              })
                            }
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="Book">Book</option>
                            <option value="Video">Video</option>
                          </select>
                          <select
                            value={item.ladderStatus}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.readingRecords.otherItems];
                                next[idx] = {
                                  ...next[idx],
                                  ladderStatus: e.target.value as 'Not Started' | 'In Progress' | 'Completed',
                                };
                                return { ...p, readingRecords: { ...p.readingRecords, otherItems: next } };
                              })
                            }
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="Not Started">Not Started</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={item.reviewSummary}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.readingRecords.otherItems];
                              next[idx] = { ...next[idx], reviewSummary: e.target.value };
                              return { ...p, readingRecords: { ...p.readingRecords, otherItems: next } };
                            })
                          }
                          placeholder="Review notes..."
                          className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SECTION 7: Exercise, eat and sleep habits */}
              {activeSection === 7 && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Exercise Routine
                      </label>
                      <textarea
                        rows={2}
                        value={draft.habits.exerciseRoutine}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            habits: { ...p.habits, exerciseRoutine: e.target.value },
                          }))
                        }
                        placeholder="Running, yoga, sports, walking..."
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Exercise Days Per Week (0–7)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={7}
                        value={draft.habits.exerciseDaysPerWeek}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            habits: {
                              ...p.habits,
                              exerciseDaysPerWeek: clampNumber(e.target.value, 0, 7, 0),
                            },
                          }))
                        }
                        className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Sleep Schedule &amp; Consistency
                      </label>
                      <textarea
                        rows={2}
                        value={draft.habits.sleepSchedule}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            habits: { ...p.habits, sleepSchedule: e.target.value },
                          }))
                        }
                        placeholder="Bedtime/wake time consistency, energy levels..."
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Average Sleep Hours per Night
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={24}
                        step={0.5}
                        value={draft.habits.averageSleepHours}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            habits: {
                              ...p.habits,
                              averageSleepHours: clampNumber(e.target.value, 0, 24, 0),
                            },
                          }))
                        }
                        className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Eating &amp; Hydration Habits
                    </label>
                    <textarea
                      rows={2}
                      value={draft.habits.eatHabits}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          habits: { ...p.habits, eatHabits: e.target.value },
                        }))
                      }
                      placeholder="Regularity of meals, nutrition, junk food control..."
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Overall Habit Reflection
                    </label>
                    <textarea
                      rows={2}
                      value={draft.habits.overallHabitReflection}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          habits: { ...p.habits, overallHabitReflection: e.target.value },
                        }))
                      }
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* SECTION 8: New friends or acquaintances made and what you learnt from them */}
              {activeSection === 8 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Connections &amp; Peer Learnings
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          socialLearning: {
                            connections: [
                              ...p.socialLearning.connections,
                              { personNameOrInitials: '', context: '', whatYouLearnt: '' },
                            ],
                          },
                        }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Person
                    </button>
                  </div>

                  {draft.socialLearning.connections.map((conn, idx) => (
                    <div key={idx} className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={conn.personNameOrInitials}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.socialLearning.connections];
                              next[idx] = { ...next[idx], personNameOrInitials: e.target.value };
                              return { ...p, socialLearning: { connections: next } };
                            })
                          }
                          placeholder="Name or initials"
                          className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <input
                          type="text"
                          value={conn.context}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.socialLearning.connections];
                              next[idx] = { ...next[idx], context: e.target.value };
                              return { ...p, socialLearning: { connections: next } };
                            })
                          }
                          placeholder="Where / how you met (study group, lab, event)"
                          className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={conn.whatYouLearnt}
                        onChange={(e) =>
                          updateDraft((p) => {
                            const next = [...p.socialLearning.connections];
                            next[idx] = { ...next[idx], whatYouLearnt: e.target.value };
                            return { ...p, socialLearning: { connections: next } };
                          })
                        }
                        placeholder="What specific perspective, habit, or skill did you learn from them?"
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* SECTION 9: Essay on a topic of your choice including learning from the books read */}
              {activeSection === 9 && (
                <div className="space-y-4">
                  <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      Write in your own words. After submitting, this essay is compared with your previous essay to generate your result.
                    </span>
                    <span className="font-mono font-semibold text-[#0F5C4D] dark:text-teal-400">
                      Essay ID:{' '}
                      {generateUniqueEssayId({
                        submissionId: draft.id,
                        studentId: draft.studentId,
                        academicYear: draft.academicYear,
                        month: draft.month,
                        existingEssayId: draft.essay.essayId,
                      })}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Essay Topic
                      </label>
                      <input
                        type="text"
                        value={draft.essay.topic}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            essay: { ...p.essay, topic: e.target.value },
                          }))
                        }
                        placeholder="Your chosen topic"
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Books / Videos Referenced in Essay
                      </label>
                      <input
                        type="text"
                        value={draft.essay.booksReferenced}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            essay: { ...p.essay, booksReferenced: e.target.value },
                          }))
                        }
                        placeholder="List books/videos integrated into your thoughts"
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Essay Content (Minimum 100 characters)
                      </label>
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {draft.essay.wordCount} words
                      </span>
                    </div>
                    <textarea
                      rows={10}
                      value={draft.essay.content}
                      onChange={(e) => {
                        const text = e.target.value;
                        const wc = countWords(text);
                        updateDraft((p) => ({
                          ...p,
                          essay: { ...p.essay, content: text, wordCount: wc },
                        }));
                      }}
                      placeholder="Write your essay here in your own words..."
                      className="w-full px-4 py-3 text-sm leading-7 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.essay.writtenInOwnWords}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          essay: { ...p.essay, writtenInOwnWords: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-[#0F5C4D]"
                    />
                    I confirm this essay is written genuinely in my own words.
                  </label>

                  {/* Live Essay Coach & Readiness Pre-Check */}
                  {(() => {
                    const readingTitles = [
                      ...draft.readingRecords.ladderItems,
                      ...draft.readingRecords.otherItems,
                    ]
                      .map((r) => r.title)
                      .filter(Boolean);
                    const checks = evaluateEssayReadiness({
                      topic: draft.essay.topic,
                      booksReferenced: draft.essay.booksReferenced,
                      content: draft.essay.content,
                      writtenInOwnWords: draft.essay.writtenInOwnWords,
                      readingTitles,
                    });
                    const liveCoach = buildLiveEssaySuggestions({
                      topic: draft.essay.topic,
                      booksReferenced: draft.essay.booksReferenced,
                      content: draft.essay.content,
                      writtenInOwnWords: draft.essay.writtenInOwnWords,
                      readingTitles,
                    });
                    const passedCount = checks.filter((c) => c.passed).length;
                    return (
                      <div className="p-5 bg-slate-50/70 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Essay Suggestion · {liveCoach.headline}
                          </h4>
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                            {passedCount}/{checks.length} ready
                          </span>
                        </div>

                        <div className="space-y-2">
                          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                            {liveCoach.primarySuggestion}
                          </p>
                          {(() => {
                            const coachSteps = extractPlainSuggestionSteps(liveCoach.secondarySuggestion);
                            if (coachSteps.length === 0) return null;
                            return (
                              <ol className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                {coachSteps.map((step, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <span className="font-mono font-semibold text-[#0F5C4D] dark:text-teal-400 shrink-0">
                                      {idx + 1}.
                                    </span>
                                    <span>{step}</span>
                                  </li>
                                ))}
                              </ol>
                            );
                          })()}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                          {checks.map((c) => (
                            <div key={c.id} className="text-xs flex items-start gap-2">
                              {c.passed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D] dark:text-teal-400 shrink-0 mt-0.5" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              )}
                              <div>
                                <p
                                  className={
                                    c.passed
                                      ? 'font-medium text-slate-900 dark:text-slate-100'
                                      : 'font-medium text-slate-700 dark:text-slate-300'
                                  }
                                >
                                  {c.label}
                                </p>
                                {!c.passed && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {c.hint}
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* SECTION 10: Action Plan for the coming month */}
              {activeSection === 10 && (
                <div className="space-y-6">
                  {draft.actionPlan.previousMonthGoalsReview.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Review of Previous Month&apos;s Action Plan
                      </h3>
                      {draft.actionPlan.previousMonthGoalsReview.map((pg, idx) => (
                        <div key={idx} className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {pg.previousGoal}
                            </p>
                            <select
                              value={pg.completionStatus}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.actionPlan.previousMonthGoalsReview];
                                  next[idx] = {
                                    ...next[idx],
                                    completionStatus: e.target.value as
                                      | 'Completed'
                                      | 'Partially Completed'
                                      | 'Not Completed',
                                  };
                                  return {
                                    ...p,
                                    actionPlan: { ...p.actionPlan, previousMonthGoalsReview: next },
                                  };
                                })
                              }
                              className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            >
                              <option value="Completed">Completed</option>
                              <option value="Partially Completed">Partially Completed</option>
                              <option value="Not Completed">Not Completed</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            value={pg.reflection}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.actionPlan.previousMonthGoalsReview];
                                next[idx] = { ...next[idx], reflection: e.target.value };
                                return {
                                  ...p,
                                  actionPlan: { ...p.actionPlan, previousMonthGoalsReview: next },
                                };
                              })
                            }
                            placeholder="What helped or blocked this goal?"
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Goals for the Coming Month
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            actionPlan: {
                              ...p.actionPlan,
                              comingMonthGoals: [
                                ...p.actionPlan.comingMonthGoals,
                                { goalTitle: '', category: 'Academic', measurableStep: '', targetDate: '', status: 'planned' },
                              ],
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Goal
                      </button>
                    </div>

                    {draft.actionPlan.comingMonthGoals.map((goal, idx) => (
                      <div key={idx} className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={goal.goalTitle}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.actionPlan.comingMonthGoals];
                                next[idx] = { ...next[idx], goalTitle: e.target.value };
                                return { ...p, actionPlan: { ...p.actionPlan, comingMonthGoals: next } };
                              })
                            }
                            placeholder="Goal title"
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <input
                            type="text"
                            value={goal.category}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.actionPlan.comingMonthGoals];
                                next[idx] = { ...next[idx], category: e.target.value };
                                return { ...p, actionPlan: { ...p.actionPlan, comingMonthGoals: next } };
                              })
                            }
                            placeholder="Category (Academic, Habit, Reading)"
                            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <input
                            type="date"
                            value={goal.targetDate}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.actionPlan.comingMonthGoals];
                                next[idx] = { ...next[idx], targetDate: e.target.value };
                                return { ...p, actionPlan: { ...p.actionPlan, comingMonthGoals: next } };
                              })
                            }
                            className="px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                        <input
                          type="text"
                          value={goal.measurableStep}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.actionPlan.comingMonthGoals];
                              next[idx] = { ...next[idx], measurableStep: e.target.value };
                              return { ...p, actionPlan: { ...p.actionPlan, comingMonthGoals: next } };
                            })
                          }
                          placeholder="Concrete measurable step and how you will verify completion"
                          className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SECTION 11: Comments by the mentor */}
              {activeSection === 11 && (
                <div className="py-8 text-center space-y-3">
                  <Lock className="w-6 h-6 text-slate-400 mx-auto" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Section 11 — For Your Mentor
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                    After you submit your Monthly Thinking Exercise, your mentor will read your answers and add their feedback here.
                  </p>
                </div>
              )}

              {/* Attached Private Documents List */}
              {submissionDocs.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Attached Files ({submissionDocs.length})
                  </h4>
                  <div className="space-y-1.5">
                    {submissionDocs.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between text-xs py-1.5 px-3 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800"
                      >
                        <span className="truncate">{d.fileName}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await deletePrivateDocument(d.id);
                            await onRefreshDocuments();
                          }}
                          className="text-red-600 hover:underline ml-3 shrink-0 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {uploadError && (
                <p className="text-xs text-red-600 dark:text-red-400">{uploadError}</p>
              )}

              {/* Step Navigation Footer */}
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={activeSection <= 1}
                  onClick={() => setActiveSection((s) => Math.max(1, s - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Previous Section
                </button>

                {activeSection < 11 ? (
                  <button
                    type="button"
                    onClick={() => setActiveSection((s) => Math.min(11, s + 1))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                  >
                    Next Section
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleOpenFinalReview()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                  >
                    Review &amp; Submit
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Confirmation Dialog */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Submit Monthly Thinking Exercise
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Submit your {draft.monthLabel} ({draft.academicYear}) Monthly Thinking Exercise now? Your answers will be saved and your growth report will open automatically.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmedSubmit()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
