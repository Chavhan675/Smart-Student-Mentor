import React, { useMemo, useState } from 'react';
import { BellRing, CalendarPlus, Download, FileSpreadsheet, HandHeart, Shield, UserPlus } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { exportBatchSubmissionsToExcel, exportSubmissionToExcel } from '../lib/excel-export.ts';
import {
  buildCyclePreset,
  formatSubmissionStatus,
  getLiveCyclePreset,
  MONTH_NAMES,
} from '../lib/mte-utils.ts';
import { mteCycleSchema, supportStatusUpdateSchema } from '../lib/validation.ts';
import {
  assignMentorToStudentAdmin,
  createMentorInvite,
  createOrUpdateCycle,
  resolveRoleRequestAdmin,
  saveFoundationSettings,
  sendCycleReminderNotification,
  updateSupportStatusAdmin,
  updateUserRoleOrStatusAdmin,
  writeAuditLog,
} from '../lib/firestore-service.ts';
import { ReportViewModal } from './ReportViewModal.tsx';
import type {
  AiFeedbackReport,
  AuditLog,
  FoundationSettings,
  GrowthMetric,
  MentorFeedback,
  MentorInvite,
  MentorProfile,
  MentoringSession,
  MteCycle,
  MteMessage,
  MteSubmission,
  RoleRequest,
  StudentProfile,
  SupportStatusSummary,
  UserAccount,
  UserRole,
} from '../types/mte.ts';

interface AdminPortalProps {
  activeTab: string;
  adminUser: UserAccount;
  users: UserAccount[];
  students: StudentProfile[];
  mentors: MentorProfile[];
  invites: MentorInvite[];
  roleRequests: RoleRequest[];
  cycles: MteCycle[];
  submissions: MteSubmission[];
  aiReports: AiFeedbackReport[];
  mentorFeedbacks: MentorFeedback[];
  growthMetrics: GrowthMetric[];
  mentoringSessions: MentoringSession[];
  mteMessages: MteMessage[];
  auditLogs: AuditLog[];
  settings: FoundationSettings;
  onRefreshAll: () => Promise<void>;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  activeTab,
  adminUser,
  users,
  students,
  mentors,
  invites,
  roleRequests,
  cycles,
  submissions,
  aiReports,
  mentorFeedbacks,
  mteMessages,
  auditLogs,
  settings,
  onRefreshAll,
}) => {
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [viewingSubmission, setViewingSubmission] = useState<MteSubmission | null>(null);

  // Invite mentor state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'mentor' | 'foundation_member' | 'admin'>('mentor');

  // Support Queue edits keyed by submission.id
  const [supportDrafts, setSupportDrafts] = useState<
    Record<
      string,
      {
        financialStatus: SupportStatusSummary['financialStatus'];
        difficultyStatus: SupportStatusSummary['difficultyStatus'];
        adminNote: string;
      }
    >
  >({});
  const [savingSupportId, setSavingSupportId] = useState('');

  // Missing submission reminder tracker state
  const publishedCycles = useMemo(() => cycles.filter((c) => c.status === 'published'), [cycles]);
  const [reminderCycleId, setReminderCycleId] = useState('');
  const [sendingReminderId, setSendingReminderId] = useState('');

  // New Cycle state (defaults to live current calendar month)
  const initialLiveCycle = useMemo(() => getLiveCyclePreset(), []);
  const [cycleYear, setCycleYear] = useState(
    initialLiveCycle.academicYear || settings.currentAcademicYear || '2026-2027'
  );
  const [cycleMonth, setCycleMonth] = useState(initialLiveCycle.month);
  const [cycleMonthLabel, setCycleMonthLabel] = useState(initialLiveCycle.monthLabel);
  const [cycleTitle, setCycleTitle] = useState(initialLiveCycle.title);
  const [cycleDueDate, setCycleDueDate] = useState(initialLiveCycle.dueDate);
  const [cycleInstructions, setCycleInstructions] = useState(initialLiveCycle.instructions);

  const applyCycleMonthChange = (nextMonth: number, nextAcademicYear = cycleYear) => {
    const preset = buildCyclePreset({ month: nextMonth, academicYear: nextAcademicYear });
    setCycleYear(preset.academicYear);
    setCycleMonth(preset.month);
    setCycleMonthLabel(preset.monthLabel);
    setCycleTitle(preset.title);
    setCycleDueDate(preset.dueDate);
  };

  // Settings form state
  const [aiModel, setAiModel] = useState<FoundationSettings['aiModel']>(
    settings.aiModel === 'guruji-mentor-deep' ? 'guruji-mentor-deep' : 'guruji-mentor-v1'
  );
  const [orgName, setOrgName] = useState(settings.organizationName);
  const [currentAcademicYear, setCurrentAcademicYear] = useState(settings.currentAcademicYear);

  const supportQueue = useMemo(
    () =>
      submissions.filter(
        (s) =>
          s.status !== 'draft' &&
          (s.financialRequirements.hasRequirement || s.difficulties.hasDifficultiesToShare)
      ),
    [submissions]
  );

  const activeReminderCycle =
    publishedCycles.find((c) => c.id === reminderCycleId) || publishedCycles[0] || null;

  const missingOrDraftStudents = useMemo(() => {
    if (!activeReminderCycle) return [];
    return students
      .map((stu) => {
        const sub = submissions.find(
          (s) => s.cycleId === activeReminderCycle.id && s.studentId === stu.uid
        );
        if (!sub) return { student: stu, state: 'Not Started' as const };
        if (sub.status === 'draft') return { student: stu, state: 'In Progress (Draft)' as const };
        return null;
      })
      .filter((item): item is { student: StudentProfile; state: 'Not Started' | 'In Progress (Draft)' } => item !== null);
  }, [activeReminderCycle, students, submissions]);

  const statusChartData = useMemo(() => {
    const counts: Record<string, number> = {
      draft: 0,
      submitted: 0,
      ai_completed: 0,
      ai_failed: 0,
      mentor_reviewed: 0,
    };
    for (const s of submissions) {
      counts[s.status] = (counts[s.status] || 0) + 1;
    }
    return Object.entries(counts).map(([status, count]) => ({
      status: formatSubmissionStatus(status),
      count,
    }));
  }, [submissions]);

  const handleExportCsv = () => {
    const headers = [
      'SubmissionID',
      'StudentName',
      'AcademicYear',
      'MonthLabel',
      'Status',
      'WordCount',
      'AiReports',
      'MentorReviewed',
    ];
    const rows = submissions.map((s) => [
      s.id,
      `"${s.studentName.replace(/"/g, '""')}"`,
      s.academicYear,
      `"${s.monthLabel}"`,
      s.status,
      String(s.essay.wordCount || 0),
      String(aiReports.filter((r) => r.submissionId === s.id).length),
      mentorFeedbacks.some((f) => f.submissionId === s.id && f.published) ? 'Yes' : 'No',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `guruji-mte-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {(statusMessage || errorMessage) && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-4 ${
            errorMessage
              ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              : 'bg-teal-50 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200'
          }`}
        >
          <span>{errorMessage || statusMessage}</span>
          <button
            type="button"
            onClick={() => {
              setStatusMessage('');
              setErrorMessage('');
            }}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB: OVERVIEW & ANALYTICS */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Foundation Overview
            </h1>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  exportBatchSubmissionsToExcel({
                    submissions,
                    aiReports,
                    mentorFeedbacks,
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Official Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">Registered Students</p>
              <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{students.length}</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">Authorized Mentors</p>
              <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{mentors.length}</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">Published MTE Cycles</p>
              <p className="font-mono text-2xl font-semibold tabular-nums mt-1">
                {publishedCycles.length}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">Total MTE Submissions</p>
              <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{submissions.length}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold">Submission Pipeline Status</h2>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statusChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0F5C4D" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold">Recent Submissions &amp; Reviews</h2>
              {submissions.length === 0 ? (
                <p className="text-xs text-slate-500">No student MTE submissions yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[240px] overflow-y-auto">
                  {submissions.slice(0, 8).map((s) => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">{s.studentName}</p>
                        <p className="text-xs text-slate-500">
                          {s.monthLabel} · {formatSubmissionStatus(s.status)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            exportSubmissionToExcel({
                              submission: s,
                              aiReports: aiReports.filter((r) => r.submissionId === s.id),
                              mentorFeedbacks: mentorFeedbacks.filter((f) => f.submissionId === s.id),
                            })
                          }
                          className="text-xs text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                        >
                          Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewingSubmission(s)}
                          className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          Inspect
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Financial & Support Review Queue */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                <HandHeart className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                Financial &amp; Personal Support Queue ({supportQueue.length})
              </h2>
            </div>

            {supportQueue.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No scholar financial or personal support requests submitted yet.
              </p>
            ) : (
              <div className="space-y-4">
                {supportQueue.map((sub) => {
                  const totalInr = sub.financialRequirements.hasRequirement
                    ? sub.financialRequirements.entries.reduce(
                        (sum, e) => sum + (Number(e.amountInr) || 0),
                        0
                      )
                    : 0;
                  const currentDraft = supportDrafts[sub.id] || {
                    financialStatus:
                      sub.supportStatus?.financialStatus ||
                      (sub.financialRequirements.hasRequirement ? 'submitted' : 'not_applicable'),
                    difficultyStatus:
                      sub.supportStatus?.difficultyStatus ||
                      (sub.difficulties.hasDifficultiesToShare ? 'submitted' : 'not_applicable'),
                    adminNote: sub.supportStatus?.adminNote || '',
                  };

                  return (
                    <div
                      key={sub.id}
                      className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {sub.studentName} · {sub.monthLabel} ({sub.academicYear})
                          </p>
                          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5 mt-1">
                            {sub.financialRequirements.hasRequirement && (
                              <p>
                                <strong>Section 3 (INR {totalInr}):</strong>{' '}
                                {sub.financialRequirements.entries
                                  .filter((e) => e.purpose.trim())
                                  .map((e) => `${e.monthWindow}: ${e.purpose} (INR ${e.amountInr})`)
                                  .join(' · ') || 'Details attached'}
                              </p>
                            )}
                            {sub.difficulties.hasDifficultiesToShare && (
                              <p>
                                <strong>Section 4 Support:</strong>{' '}
                                {sub.difficulties.supportRequired ||
                                  sub.difficulties.socialOrFamilyDifficulties ||
                                  sub.difficulties.academicOrOtherDifficulties}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setViewingSubmission(sub)}
                          className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          Inspect Full MTE
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Financial Status
                          </label>
                          <select
                            value={currentDraft.financialStatus}
                            onChange={(e) =>
                              setSupportDrafts((prev) => ({
                                ...prev,
                                [sub.id]: {
                                  ...currentDraft,
                                  financialStatus: e.target.value as SupportStatusSummary['financialStatus'],
                                },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="not_applicable">Not Applicable</option>
                            <option value="submitted">Submitted</option>
                            <option value="under_review">Under Review</option>
                            <option value="approved">Approved</option>
                            <option value="disbursed">Disbursed</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Wellbeing / Difficulty Status
                          </label>
                          <select
                            value={currentDraft.difficultyStatus}
                            onChange={(e) =>
                              setSupportDrafts((prev) => ({
                                ...prev,
                                [sub.id]: {
                                  ...currentDraft,
                                  difficultyStatus: e.target.value as SupportStatusSummary['difficultyStatus'],
                                },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="not_applicable">Not Applicable</option>
                            <option value="submitted">Submitted</option>
                            <option value="under_review">Under Review</option>
                            <option value="addressed">Addressed</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Foundation Note for Scholar
                          </label>
                          <input
                            type="text"
                            value={currentDraft.adminNote}
                            onChange={(e) =>
                              setSupportDrafts((prev) => ({
                                ...prev,
                                [sub.id]: {
                                  ...currentDraft,
                                  adminNote: e.target.value,
                                },
                              }))
                            }
                            placeholder="Optional note on next steps..."
                            className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={savingSupportId === sub.id}
                          onClick={async () => {
                            setErrorMessage('');
                            setStatusMessage('');
                            const parsed = supportStatusUpdateSchema.safeParse(currentDraft);
                            if (!parsed.success) {
                              setErrorMessage(parsed.error.issues[0]?.message || 'Invalid support status.');
                              return;
                            }
                            setSavingSupportId(sub.id);
                            try {
                              await updateSupportStatusAdmin({
                                submission: sub,
                                supportStatus: {
                                  financialStatus: parsed.data.financialStatus,
                                  difficultyStatus: parsed.data.difficultyStatus,
                                  adminNote: parsed.data.adminNote,
                                  updatedBy: adminUser.fullName,
                                },
                                adminUid: adminUser.uid,
                                adminEmail: adminUser.email,
                              });
                              setStatusMessage(`Updated support status and notified ${sub.studentName}.`);
                              await onRefreshAll();
                            } catch (err) {
                              setErrorMessage(
                                err instanceof Error ? err.message : 'Unable to update support status.'
                              );
                            } finally {
                              setSavingSupportId('');
                            }
                          }}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
                        >
                          {savingSupportId === sub.id ? 'Saving...' : 'Save & Notify'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: USERS & MENTOR ASSIGNMENTS */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          {/* Pending Role Requests */}
          {roleRequests.filter((r) => r.status === 'pending').length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold">Pending Mentor / Staff Access Requests</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {roleRequests
                  .filter((r) => r.status === 'pending')
                  .map((req) => (
                    <div key={req.uid} className="py-3 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold">{req.fullName} ({req.email})</p>
                        <p className="text-xs text-slate-500">
                          Requested: {req.requestedRole} · {req.justification}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMessage('');
                            try {
                              await resolveRoleRequestAdmin({
                                request: req,
                                decision: 'approved',
                                adminUid: adminUser.uid,
                              });
                              await writeAuditLog({
                                actorId: adminUser.uid,
                                actorEmail: adminUser.email,
                                actorRole: adminUser.role,
                                action: 'ROLE_REQUEST_APPROVED',
                                targetType: 'user',
                                targetId: req.uid,
                                details: `Approved ${req.email} as ${req.requestedRole}`,
                              });
                              setStatusMessage(`Approved ${req.email} as ${req.requestedRole}.`);
                              await onRefreshAll();
                            } catch (err) {
                              setErrorMessage(
                                err instanceof Error ? err.message : 'Failed to approve role request.'
                              );
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] rounded-lg cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMessage('');
                            try {
                              await resolveRoleRequestAdmin({
                                request: req,
                                decision: 'rejected',
                                adminUid: adminUser.uid,
                              });
                              setStatusMessage(`Rejected request from ${req.email}.`);
                              await onRefreshAll();
                            } catch (err) {
                              setErrorMessage(
                                err instanceof Error ? err.message : 'Failed to reject role request.'
                              );
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Pre-authorize Mentor / Staff Invite */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0F5C4D]" />
              Pre-Authorize Mentor or Foundation Staff by Email
            </h2>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMessage('');
                setStatusMessage('');
                if (!inviteEmail.includes('@')) {
                  setErrorMessage('Enter a valid email address.');
                  return;
                }
                try {
                  const normalizedEmail = inviteEmail.trim().toLowerCase();
                  await createMentorInvite({
                    email: normalizedEmail,
                    intendedRole: inviteRole,
                    invitedBy: adminUser.uid,
                  });
                  await writeAuditLog({
                    actorId: adminUser.uid,
                    actorEmail: adminUser.email,
                    actorRole: adminUser.role,
                    action: 'MENTOR_INVITE_CREATED',
                    targetType: 'mentor_invite',
                    targetId: normalizedEmail,
                    details: `Pre-authorized ${normalizedEmail} as ${inviteRole}`,
                  });
                  setInviteEmail('');
                  setStatusMessage(`Pre-authorized ${normalizedEmail} as ${inviteRole}.`);
                  await onRefreshAll();
                } catch (err) {
                  setErrorMessage(
                    err instanceof Error ? err.message : 'Failed to issue mentor authorization.'
                  );
                }
              }}
            >
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="mentor@example.org"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'mentor' | 'foundation_member' | 'admin')}
                  className="px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="mentor">Mentor</option>
                  <option value="foundation_member">Foundation Member</option>
                  <option value="admin">Foundation Admin</option>
                </select>
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
              >
                Issue Authorization
              </button>
            </form>
            {invites.length > 0 && (
              <p className="text-xs text-slate-500">
                Active Invites: {invites.map((i) => `${i.email} (${i.intendedRole})`).join(' · ')}
              </p>
            )}
          </div>

          {/* Student -> Mentor Assignments */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Assign Mentors to Students</h2>
            {students.length === 0 ? (
              <p className="text-xs text-slate-500">No students registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Student</th>
                      <th className="py-2.5 pr-4 font-medium">Institution</th>
                      <th className="py-2.5 pr-4 font-medium">Assigned Mentor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {students.map((stu) => (
                      <tr key={stu.uid}>
                        <td className="py-3 pr-4 font-medium">{stu.fullName}</td>
                        <td className="py-3 pr-4 text-xs text-slate-500">{stu.institution}</td>
                        <td className="py-3 pr-4">
                          <select
                            value={stu.assignedMentorId || ''}
                            onChange={async (e) => {
                              setErrorMessage('');
                              const mentorId = e.target.value;
                              const mentor = mentors.find((m) => m.uid === mentorId);
                              try {
                                await assignMentorToStudentAdmin({
                                  studentId: stu.uid,
                                  mentorId,
                                  mentorName: mentor?.fullName || '',
                                  adminUid: adminUser.uid,
                                });
                                await writeAuditLog({
                                  actorId: adminUser.uid,
                                  actorEmail: adminUser.email,
                                  actorRole: adminUser.role,
                                  action: 'MENTOR_ASSIGNED',
                                  targetType: 'student_profile',
                                  targetId: stu.uid,
                                  details: `Assigned ${mentor?.fullName || 'Unassigned'} to ${stu.fullName}`,
                                });
                                setStatusMessage(
                                  `Updated mentor assignment for ${stu.fullName}.`
                                );
                                await onRefreshAll();
                              } catch (err) {
                                setErrorMessage(
                                  err instanceof Error ? err.message : 'Failed to assign mentor.'
                                );
                              }
                            }}
                            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="">Unassigned</option>
                            {mentors.map((m) => (
                              <option key={m.uid} value={m.uid}>
                                {m.fullName} ({m.expertise})
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* All Users & Role Permissions */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Foundation Members &amp; Access Permissions</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Name</th>
                    <th className="py-2.5 pr-4 font-medium">Email</th>
                    <th className="py-2.5 pr-4 font-medium">Role</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 pr-4 font-medium">{u.fullName}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-500">{u.email}</td>
                      <td className="py-3 pr-4">
                        <select
                          value={u.role}
                          onChange={async (e) => {
                            setErrorMessage('');
                            const newRole = e.target.value as UserRole;
                            try {
                              await updateUserRoleOrStatusAdmin({
                                uid: u.uid,
                                role: newRole,
                                status: u.status,
                                email: u.email,
                                fullName: u.fullName,
                                adminUid: adminUser.uid,
                              });
                              await writeAuditLog({
                                actorId: adminUser.uid,
                                actorEmail: adminUser.email,
                                actorRole: adminUser.role,
                                action: 'USER_ROLE_UPDATED',
                                targetType: 'user',
                                targetId: u.uid,
                                details: `Changed ${u.email} role to ${newRole}`,
                              });
                              setStatusMessage(`Updated role for ${u.email} to ${newRole}.`);
                              await onRefreshAll();
                            } catch (err) {
                              setErrorMessage(
                                err instanceof Error ? err.message : 'Failed to update user role.'
                              );
                            }
                          }}
                          className="px-2.5 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="student">student</option>
                          <option value="mentor">mentor</option>
                          <option value="foundation_member">foundation_member</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          value={u.status}
                          onChange={async (e) => {
                            setErrorMessage('');
                            const newStatus = e.target.value as UserAccount['status'];
                            try {
                              await updateUserRoleOrStatusAdmin({
                                uid: u.uid,
                                role: u.role,
                                status: newStatus,
                                email: u.email,
                                fullName: u.fullName,
                                adminUid: adminUser.uid,
                              });
                              setStatusMessage(`Updated status for ${u.email} to ${newStatus}.`);
                              await onRefreshAll();
                            } catch (err) {
                              setErrorMessage(
                                err instanceof Error ? err.message : 'Failed to update user status.'
                              );
                            }
                          }}
                          className="px-2.5 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="active">active</option>
                          <option value="pending">pending</option>
                          <option value="suspended">suspended</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: MTE CYCLES */}
      {activeTab === 'cycles' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <CalendarPlus className="w-4 h-4 text-[#0F5C4D]" />
              Publish Monthly Thinking Exercise Cycle
            </h2>
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMessage('');
                setStatusMessage('');
                const parsed = mteCycleSchema.safeParse({
                  academicYear: cycleYear,
                  month: cycleMonth,
                  monthLabel: cycleMonthLabel,
                  title: cycleTitle,
                  instructions: cycleInstructions,
                  status: 'published',
                  dueDate: cycleDueDate,
                });
                if (!parsed.success) {
                  setErrorMessage(parsed.error.issues[0]?.message || 'Check cycle fields.');
                  return;
                }
                const id = `cycle_${parsed.data.academicYear.replace(/[^a-zA-Z0-9]/g, '')}_m${parsed.data.month}`;
                try {
                  await createOrUpdateCycle({
                    id,
                    ...parsed.data,
                    createdBy: adminUser.uid,
                  });
                  await writeAuditLog({
                    actorId: adminUser.uid,
                    actorEmail: adminUser.email,
                    actorRole: adminUser.role,
                    action: 'MTE_CYCLE_PUBLISHED',
                    targetType: 'mte_cycle',
                    targetId: id,
                    details: `Published ${parsed.data.monthLabel} (${parsed.data.academicYear})`,
                  });
                  setStatusMessage(`Published MTE Cycle: ${parsed.data.title}.`);
                  await onRefreshAll();
                } catch (err) {
                  setErrorMessage(
                    err instanceof Error ? err.message : 'Failed to publish MTE cycle.'
                  );
                }
              }}
            >
              <div className="flex flex-wrap items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    const live = getLiveCyclePreset(new Date());
                    setCycleYear(live.academicYear);
                    setCycleMonth(live.month);
                    setCycleMonthLabel(live.monthLabel);
                    setCycleTitle(live.title);
                    setCycleDueDate(live.dueDate);
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Use Current Month
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextDate = new Date();
                    nextDate.setMonth(nextDate.getMonth() + 1);
                    const nextPreset = getLiveCyclePreset(nextDate);
                    setCycleYear(nextPreset.academicYear);
                    setCycleMonth(nextPreset.month);
                    setCycleMonthLabel(nextPreset.monthLabel);
                    setCycleTitle(nextPreset.title);
                    setCycleDueDate(nextPreset.dueDate);
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Use Next Month
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Academic Year
                  </label>
                  <input
                    type="text"
                    value={cycleYear}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCycleYear(val);
                      if (/^\d{4}-\d{4}$/.test(val.trim())) {
                        applyCycleMonthChange(cycleMonth, val.trim());
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Month
                  </label>
                  <select
                    value={cycleMonth}
                    onChange={(e) => applyCycleMonthChange(Number(e.target.value), cycleYear)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {MONTH_NAMES.map((name, idx) => (
                      <option key={name} value={idx + 1}>
                        {idx + 1} · {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Month Label
                  </label>
                  <input
                    type="text"
                    value={cycleMonthLabel}
                    onChange={(e) => setCycleMonthLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={cycleDueDate}
                    onChange={(e) => setCycleDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Cycle Title
                </label>
                <input
                  type="text"
                  value={cycleTitle}
                  onChange={(e) => setCycleTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Instructions for Scholars
                </label>
                <textarea
                  rows={2}
                  value={cycleInstructions}
                  onChange={(e) => setCycleInstructions(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
              >
                Publish MTE Cycle
              </button>
            </form>

            {cycles.length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  All Monthly Cycles ({cycles.length})
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cycles.map((c) => (
                    <div key={c.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.monthLabel} · {c.academicYear}
                        </p>
                        <p className="text-slate-500">
                          Due {c.dueDate} · Status: {c.status}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCycleYear(c.academicYear);
                            setCycleMonth(c.month);
                            setCycleMonthLabel(c.monthLabel);
                            setCycleTitle(c.title);
                            setCycleDueDate(c.dueDate);
                            setCycleInstructions(c.instructions || '');
                          }}
                          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus = c.status === 'published' ? 'closed' : 'published';
                            await createOrUpdateCycle({
                              ...c,
                              status: nextStatus,
                              createdBy: c.createdBy || adminUser.uid,
                            });
                            setStatusMessage(`${c.monthLabel} is now ${nextStatus}.`);
                            await onRefreshAll();
                          }}
                          className="px-3 py-1.5 font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                        >
                          {c.status === 'published' ? 'Close Cycle' : 'Publish Live'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Due-Date Reminder & Missing-Submission Tracker */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                Due-Date Reminders &amp; Missing Submissions
              </h2>
              {publishedCycles.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeReminderCycle?.id || ''}
                    onChange={(e) => setReminderCycleId(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {publishedCycles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.monthLabel} (Due {c.dueDate})
                      </option>
                    ))}
                  </select>
                  {missingOrDraftStudents.length > 0 && activeReminderCycle && (
                    <button
                      type="button"
                      disabled={sendingReminderId === 'all'}
                      onClick={async () => {
                        setSendingReminderId('all');
                        setErrorMessage('');
                        try {
                          for (const item of missingOrDraftStudents) {
                            await sendCycleReminderNotification({
                              cycle: activeReminderCycle,
                              student: item.student,
                              adminUid: adminUser.uid,
                            });
                          }
                          await writeAuditLog({
                            actorId: adminUser.uid,
                            actorEmail: adminUser.email,
                            actorRole: adminUser.role,
                            action: 'CYCLE_REMINDERS_SENT',
                            targetType: 'mte_cycle',
                            targetId: activeReminderCycle.id,
                            details: `Sent due-date reminders to ${missingOrDraftStudents.length} scholar(s)`,
                          });
                          setStatusMessage(
                            `Sent ${activeReminderCycle.monthLabel} reminders to ${missingOrDraftStudents.length} scholar(s).`
                          );
                          await onRefreshAll();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Unable to send reminders.'
                          );
                        } finally {
                          setSendingReminderId('');
                        }
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      {sendingReminderId === 'all'
                        ? 'Sending...'
                        : `Remind All (${missingOrDraftStudents.length})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {!activeReminderCycle ? (
              <p className="text-xs text-slate-500">Publish an MTE cycle above to track missing submissions.</p>
            ) : missingOrDraftStudents.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                All registered scholars have submitted for {activeReminderCycle.monthLabel}.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {missingOrDraftStudents.map(({ student, state }) => (
                  <div key={student.uid} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {student.fullName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {student.institution} · {state}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={sendingReminderId === student.uid}
                      onClick={async () => {
                        setSendingReminderId(student.uid);
                        setErrorMessage('');
                        try {
                          await sendCycleReminderNotification({
                            cycle: activeReminderCycle,
                            student,
                            adminUid: adminUser.uid,
                          });
                          setStatusMessage(`Sent reminder to ${student.fullName}.`);
                          await onRefreshAll();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Unable to send reminder.'
                          );
                        } finally {
                          setSendingReminderId('');
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 border border-[#0F5C4D]/30 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/30 cursor-pointer"
                    >
                      {sendingReminderId === student.uid ? 'Sending...' : 'Send Reminder'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-lg font-semibold">Monthly Thinking Exercise Cycles</h2>
            {cycles.length === 0 ? (
              <p className="text-xs text-slate-500">No cycles created yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {cycles.map((c) => (
                  <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold">{c.title}</p>
                      <p className="text-xs text-slate-500">
                        {c.monthLabel} · {c.academicYear} · Due {c.dueDate} · Status: {c.status}
                      </p>
                    </div>
                    <select
                      value={c.status}
                      onChange={async (e) => {
                        setErrorMessage('');
                        const newStatus = e.target.value as MteCycle['status'];
                        try {
                          await createOrUpdateCycle({
                            id: c.id,
                            academicYear: c.academicYear,
                            month: c.month,
                            monthLabel: c.monthLabel,
                            title: c.title,
                            instructions: c.instructions || '',
                            status: newStatus,
                            dueDate: c.dueDate,
                            createdBy: c.createdBy,
                          });
                          setStatusMessage(`Cycle ${c.monthLabel} set to ${newStatus}.`);
                          await onRefreshAll();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Failed to update cycle status.'
                          );
                        }
                      }}
                      className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <option value="draft">draft</option>
                      <option value="published">published</option>
                      <option value="closed">closed</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: SETTINGS & AUDIT LOGS */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0F5C4D]" />
              Foundation Settings
            </h2>
            <form
              className="grid grid-cols-1 md:grid-cols-3 gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMessage('');
                setStatusMessage('');
                try {
                  await saveFoundationSettings({
                    organizationName: orgName,
                    aiProvider: 'guruji-builtin',
                    aiModel,
                    currentAcademicYear,
                    allowSelfRegistration: true,
                    updatedBy: adminUser.uid,
                  });
                  await writeAuditLog({
                    actorId: adminUser.uid,
                    actorEmail: adminUser.email,
                    actorRole: adminUser.role,
                    action: 'SETTINGS_UPDATED',
                    targetType: 'foundation_settings',
                    targetId: 'global',
                    details: `Configured Guruji Built-In AI engine (${aiModel}) for ${currentAcademicYear}`,
                  });
                  setStatusMessage(`Saved settings (Built-In AI Engine: ${aiModel}).`);
                  await onRefreshAll();
                } catch (err) {
                  setErrorMessage(
                    err instanceof Error ? err.message : 'Failed to save foundation settings.'
                  );
                }
              }}
            >
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Organization Name
                </label>
                <input
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Report Analysis Depth
                </label>
                <select
                  value={aiModel === 'guruji-mentor-deep' ? 'guruji-mentor-deep' : 'guruji-mentor-v1'}
                  onChange={(e) => setAiModel(e.target.value as FoundationSettings['aiModel'])}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="guruji-mentor-v1">Standard Reflection Analysis</option>
                  <option value="guruji-mentor-deep">Deep Essay &amp; Longitudinal Analysis</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Current Academic Year
                </label>
                <input
                  type="text"
                  value={currentAcademicYear}
                  onChange={(e) => setCurrentAcademicYear(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                >
                  Save Foundation Settings
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Audit Logs</h2>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No audit events recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-4 font-medium">Actor</th>
                      <th className="py-2 pr-4 font-medium">Role</th>
                      <th className="py-2 pr-4 font-medium">Action</th>
                      <th className="py-2 pr-4 font-medium">Target</th>
                      <th className="py-2 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-4 font-mono">{log.actorEmail}</td>
                        <td className="py-2.5 pr-4">{log.actorRole}</td>
                        <td className="py-2.5 pr-4 font-mono">{log.action}</td>
                        <td className="py-2.5 pr-4 font-mono">{log.targetType}:{log.targetId}</td>
                        <td className="py-2.5 text-slate-600 dark:text-slate-300">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {viewingSubmission && (
        <ReportViewModal
          submission={viewingSubmission}
          aiReports={aiReports.filter((r) => r.submissionId === viewingSubmission.id)}
          mentorFeedbacks={mentorFeedbacks.filter((f) => f.submissionId === viewingSubmission.id)}
          messages={mteMessages.filter((m) => m.submissionId === viewingSubmission.id)}
          currentUser={{
            uid: adminUser.uid,
            fullName: adminUser.fullName,
            role: adminUser.role,
          }}
          onRefreshMessages={onRefreshAll}
          canRegenerateAi={false}
          onClose={() => setViewingSubmission(null)}
        />
      )}
    </div>
  );
};
