import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  HandHeart,
  MessageSquare,
  Play,
  RefreshCw,
  Target,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  createEmptyMteDraft,
  formatSubmissionStatus,
  getLiveCyclePreset,
} from '../lib/mte-utils.ts';
import { studentRegistrationSchema } from '../lib/validation.ts';
import {
  runAiAnalysisWorkflow,
  saveMteDraftOrSubmission,
  updateStudentActionPlanGoals,
  updateStudentProfile,
  writeAuditLog,
} from '../lib/firestore-service.ts';
import { GrowthComparisonChart } from './GrowthComparisonChart.tsx';
import { MteMissionEditor } from './MteMissionEditor.tsx';
import { ReportViewModal } from './ReportViewModal.tsx';
import type {
  ActionGoalEntry,
  AiFeedbackReport,
  FoundationSettings,
  GrowthMetric,
  MentorFeedback,
  MentoringSession,
  MteCycle,
  MteMessage,
  MteSubmission,
  PrivateDocument,
  StudentProfile,
} from '../types/mte.ts';

interface StudentPortalProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  userEmail: string;
  studentProfile: StudentProfile;
  cycles: MteCycle[];
  submissions: MteSubmission[];
  aiReports: AiFeedbackReport[];
  mentorFeedbacks: MentorFeedback[];
  growthMetrics: GrowthMetric[];
  documents: PrivateDocument[];
  mentoringSessions: MentoringSession[];
  mteMessages: MteMessage[];
  settings: FoundationSettings;
  onRefreshAll: () => Promise<void>;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  activeTab,
  onSelectTab,
  userEmail,
  studentProfile,
  cycles,
  submissions,
  aiReports,
  mentorFeedbacks,
  growthMetrics,
  documents,
  mentoringSessions,
  mteMessages,
  settings,
  onRefreshAll,
}) => {
  const [editingCycle, setEditingCycle] = useState<MteCycle | null>(null);
  const [editingSubmission, setEditingSubmission] = useState<MteSubmission | null>(null);
  const [viewingSubmission, setViewingSubmission] = useState<MteSubmission | null>(null);
  const [aiStatusBanner, setAiStatusBanner] = useState('');
  const [aiErrorBanner, setAiErrorBanner] = useState('');
  const [retryingId, setRetryingId] = useState('');
  const [goalSavingIdx, setGoalSavingIdx] = useState<number | null>(null);
  const [compareIdA, setCompareIdA] = useState('');
  const [compareIdB, setCompareIdB] = useState('');
  const [selectedCycleId, setSelectedCycleId] = useState('');
  const autoRecoveredRef = useRef<Set<string>>(new Set());

  // History filters
  const [filterYear, setFilterYear] = useState('all');
  const [filterMonth, setFilterMonth] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  // Profile form state
  const [profileForm, setProfileForm] = useState({
    fullName: studentProfile.fullName,
    enrollmentCode: studentProfile.enrollmentCode || '',
    institution: studentProfile.institution,
    courseOrGrade: studentProfile.courseOrGrade,
    academicYear: studentProfile.academicYear,
    city: studentProfile.city || '',
    guardianContact: studentProfile.guardianContact || '',
  });
  const [profileSavedMsg, setProfileSavedMsg] = useState('');
  const [profileErrorMsg, setProfileErrorMsg] = useState('');

  const submittedList = useMemo(
    () => submissions.filter((s) => s.status !== 'draft'),
    [submissions]
  );

  const livePreset = useMemo(() => getLiveCyclePreset(), []);
  const currentCycle =
    cycles.find((c) => c.id === selectedCycleId) ||
    cycles.find((c) => c.id === livePreset.id) ||
    cycles[0] ||
    null;
  const currentCycleSubmission = currentCycle
    ? submissions.find((s) => s.cycleId === currentCycle.id)
    : undefined;
  const previousSubmission = submittedList.find((s) => s.cycleId !== currentCycle?.id) || submittedList[1];

  const latestMetric = growthMetrics[growthMetrics.length - 1];
  const latestReport = aiReports[0];
  const latestMentorFb = mentorFeedbacks[0];
  const latestSubmittedForGoals = submittedList[0] || null;
  const supportSubmissions = useMemo(
    () =>
      submittedList.filter(
        (s) => s.financialRequirements.hasRequirement || s.difficulties.hasDifficultiesToShare
      ),
    [submittedList]
  );

  const effectiveCompareA =
    submittedList.find((s) => s.id === compareIdA) || submittedList[1] || null;
  const effectiveCompareB =
    submittedList.find((s) => s.id === compareIdB) || submittedList[0] || null;

  const availableYears = useMemo(
    () => Array.from(new Set(submissions.map((s) => s.academicYear))),
    [submissions]
  );

  const filteredHistory = useMemo(() => {
    return submissions.filter((s) => {
      if (filterYear !== 'all' && s.academicYear !== filterYear) return false;
      if (filterMonth !== 'all' && String(s.month) !== filterMonth) return false;
      if (filterStatus !== 'all' && s.status !== filterStatus) return false;
      return true;
    });
  }, [submissions, filterYear, filterMonth, filterStatus]);

  const handleOpenCycleEditor = (cycle: MteCycle) => {
    const existing = submissions.find((s) => s.cycleId === cycle.id);
    if (existing && existing.status !== 'draft') {
      setViewingSubmission(existing);
      return;
    }
    setEditingCycle(cycle);
    setEditingSubmission(existing || null);
  };

  const triggerAiForSubmission = async (
    sub: MteSubmission,
    regenerationReason?: string
  ): Promise<AiFeedbackReport | null> => {
    setAiErrorBanner('');
    setAiStatusBanner(`Generating Holistic Growth Report for ${sub.monthLabel}...`);
    try {
      const historicalSubs = submissions.filter(
        (s) => s.id !== sub.id && s.status !== 'draft'
      );
      const existingVersions = aiReports.filter((r) => r.submissionId === sub.id);
      const nextVersion = existingVersions.length
        ? Math.max(...existingVersions.map((r) => r.version)) + 1
        : 1;

      const report = await runAiAnalysisWorkflow({
        submission: sub,
        studentProfile,
        historicalSubmissions: historicalSubs,
        previousReports: aiReports.filter((r) => r.submissionId !== sub.id),
        previousMentorFeedback: mentorFeedbacks.filter((f) => f.submissionId !== sub.id),
        aiModel: settings.aiModel,
        nextVersion,
        regenerationReason,
      });

      setAiStatusBanner(`Holistic Growth Report (v${nextVersion}) is ready for ${sub.monthLabel}.`);
      await onRefreshAll();
      return report;
    } catch {
      setAiStatusBanner('');
      setAiErrorBanner('');
      await onRefreshAll();
      return null;
    }
  };

  // Automatically recover any stuck ai_failed or reportless submitted MTE once per session
  useEffect(() => {
    if (editingCycle || retryingId) return;
    const stuckSubmission = submissions.find(
      (s) =>
        !autoRecoveredRef.current.has(s.id) &&
        (s.status === 'ai_failed' ||
          s.aiJobStatus === 'failed' ||
          (s.status === 'submitted' && !aiReports.some((r) => r.submissionId === s.id)))
    );
    if (!stuckSubmission) return;

    autoRecoveredRef.current.add(stuckSubmission.id);
    setRetryingId(stuckSubmission.id);
    void triggerAiForSubmission(stuckSubmission, 'Automatic growth report recovery').finally(() => {
      setRetryingId('');
    });
  }, [submissions, aiReports, editingCycle, retryingId]);

  // Active Mission Editor view
  if (editingCycle) {
    const deterministicId = `mte_${studentProfile.uid}_${editingCycle.id}`;
    const prevGoals =
      submittedList[0]?.actionPlan.comingMonthGoals
        .filter((g) => g.goalTitle.trim().length > 0)
        .map((g) => ({ goalTitle: g.goalTitle, status: g.status })) || [];

    const initialDraft = editingSubmission
      ? {
          ...editingSubmission,
        }
      : createEmptyMteDraft({
          id: deterministicId,
          studentId: studentProfile.uid,
          studentName: studentProfile.fullName,
          assignedMentorId: studentProfile.assignedMentorId,
          cycleId: editingCycle.id,
          academicYear: editingCycle.academicYear,
          month: editingCycle.month,
          monthLabel: editingCycle.monthLabel,
          previousGoals: prevGoals,
        });

    return (
      <MteMissionEditor
        initialDraft={initialDraft}
        isNewRecord={!editingSubmission}
        documents={documents}
        onRefreshDocuments={onRefreshAll}
        onSaveDraft={async (draftData, isNew) => {
          await saveMteDraftOrSubmission(draftData, isNew);
          await onRefreshAll();
        }}
        onSubmitFinal={async (finalSub, isNew) => {
          await saveMteDraftOrSubmission(finalSub, isNew);

          try {
            const newXp = studentProfile.xpPoints + finalSub.xpEarned;
            const newStreak = studentProfile.currentStreak + 1;
            const nextBadges = Array.from(
              new Set([
                ...studentProfile.badges,
                ...(newStreak >= 1 ? ['Consistent Reflector'] : []),
                ...(newStreak >= 3 ? ['3-Month Growth Streak'] : []),
              ])
            ).slice(0, 30);

            await updateStudentProfile(studentProfile.uid, {
              xpPoints: newXp,
              currentStreak: newStreak,
              badges: nextBadges,
            });
          } catch {
            // Do not block report generation on secondary XP sync
          }

          try {
            await writeAuditLog({
              actorId: studentProfile.uid,
              actorEmail: userEmail,
              actorRole: 'student',
              action: 'MTE_SUBMITTED',
              targetType: 'mte_submission',
              targetId: finalSub.id,
              details: `Submitted MTE for ${finalSub.monthLabel} (${finalSub.academicYear})`,
            });
          } catch {
            // Audit logging is secondary
          }

          setEditingCycle(null);
          setEditingSubmission(null);
          setAiErrorBanner('');

          const completedReport = await triggerAiForSubmission(finalSub as MteSubmission);
          setViewingSubmission({
            ...(finalSub as MteSubmission),
            status: completedReport ? 'ai_completed' : 'submitted',
            aiJobStatus: completedReport ? 'completed' : 'queued',
            aiJobError: '',
          });
        }}
        onCancel={() => {
          setEditingCycle(null);
          setEditingSubmission(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-8">
      {/* Status Banners */}
      {aiStatusBanner && (
        <div className="p-4 bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-xl flex items-center justify-between gap-4 text-sm text-teal-900 dark:text-teal-200">
          <span>{aiStatusBanner}</span>
          <button
            type="button"
            onClick={() => setAiStatusBanner('')}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {aiErrorBanner && (
        <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl flex items-center justify-between gap-4 text-sm text-red-700 dark:text-red-300">
          <span>{aiErrorBanner}</span>
          <button
            type="button"
            onClick={() => setAiErrorBanner('')}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB: DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-8">
          {/* Header Hero Row */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8 flex flex-wrap items-center justify-between gap-6">
            <div className="space-y-1.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {studentProfile.institution} · {studentProfile.courseOrGrade} · Mentor:{' '}
                {studentProfile.assignedMentorName || 'Pending Assignment'}
              </p>
              <h1 className="font-display text-2xl md:text-3xl font-semibold text-slate-900 dark:text-slate-100">
                Welcome back, {studentProfile.fullName}
              </h1>
            </div>

            {currentCycle ? (
              <div className="flex flex-wrap items-center gap-3">
                {cycles.length > 1 && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Month:</span>
                    <select
                      aria-label="Select MTE Month"
                      value={currentCycle.id}
                      onChange={(e) => setSelectedCycleId(e.target.value)}
                      className="px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
                    >
                      {cycles.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.monthLabel}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {currentCycleSubmission && currentCycleSubmission.status !== 'draft' ? (
                  <button
                    type="button"
                    onClick={() => setViewingSubmission(currentCycleSubmission)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    View {currentCycle.monthLabel} Report
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOpenCycleEditor(currentCycle)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    {currentCycleSubmission ? `Resume ${currentCycle.monthLabel} Draft` : `Start ${currentCycle.monthLabel} MTE`}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No active MTE cycle published yet.
              </p>
            )}
          </div>

          {/* Automatic background recovery only shows retry control if still needed after recovery */}
          {submissions
            .filter(
              (s) =>
                retryingId !== s.id &&
                !aiReports.some((r) => r.submissionId === s.id) &&
                (s.status === 'ai_failed' || s.aiJobStatus === 'failed')
            )
            .map((failedSub) => (
              <div
                key={failedSub.id}
                className="p-4 bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-xl flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Preparing Growth Report for {failedSub.monthLabel}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Your MTE submission is safely preserved. Click below if your report has not opened yet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setRetryingId(failedSub.id);
                    try {
                      const rep = await triggerAiForSubmission(failedSub, 'Generate growth report');
                      if (rep) {
                        setViewingSubmission({
                          ...failedSub,
                          status: 'ai_completed',
                          aiJobStatus: 'completed',
                          aiJobError: '',
                        });
                      }
                    } finally {
                      setRetryingId('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  View Growth Report
                </button>
              </div>
            ))}

          {/* Real KPI Summary Grid (Zero fabricated records) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Submitted MTEs</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {submittedList.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Streak: <span className="font-mono tabular-nums">{studentProfile.currentStreak}</span> months ·{' '}
                <span className="font-mono tabular-nums">{studentProfile.xpPoints}</span> XP
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Current Cycle Status</p>
              <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {currentCycle
                  ? currentCycleSubmission
                    ? formatSubmissionStatus(currentCycleSubmission.status)
                    : 'Not Started'
                  : 'No Open Cycle'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {currentCycle ? `${currentCycle.monthLabel} · Due ${currentCycle.dueDate}` : 'Check back soon'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Previous MTE Status</p>
              <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {previousSubmission ? formatSubmissionStatus(previousSubmission.status) : 'No Prior MTE'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {previousSubmission ? `${previousSubmission.monthLabel} (${previousSubmission.academicYear})` : 'Baseline cycle'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Action Plan &amp; Reading</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {latestMetric ? `${latestMetric.actionPlanCompletionRate}%` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {latestMetric ? `${latestMetric.booksCompleted} books completed last MTE` : 'Complete first MTE to measure'}
              </p>
            </div>
          </div>

          {/* Growth Trajectory Chart & Latest Insights */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
              <div className="flex items-center justify-between gap-4 mb-4">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                  Growth Analysis
                </h2>
              </div>

              <GrowthComparisonChart metrics={growthMetrics} height={270} />
            </div>

            {/* Full Reports, Feedback & Analyzed Growth Card */}
            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Full Reports, Feedback &amp; Growth
                </h2>

                {latestMentorFb && (
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1">
                    <p className="text-xs font-medium text-[#B4690E] dark:text-amber-400">
                      Mentor Feedback · {latestMentorFb.mentorName} ({latestMentorFb.ratings.overall}/10)
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {latestMentorFb.monthLabel} evaluation is ready inside your full report.
                    </p>
                  </div>
                )}

                {latestReport ? (
                  <div className="space-y-4">
                    <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                      <p className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400">
                        {latestReport.monthLabel} · Version {latestReport.version}
                      </p>
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        Essay {latestReport.structuredAnalysis.essayEvaluation.overallEssayScore}/10
                      </span>
                    </div>

                    {/* Essay-Only Suggestion */}
                    <div className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Essay Suggestion
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {latestReport.structuredAnalysis.specificRecommendations.find((r) => /essay/i.test(r)) ||
                          latestReport.structuredAnalysis.specificRecommendations[0] ||
                          latestReport.structuredAnalysis.improvementAreas[0]?.practicalAction}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                      {[
                        {
                          label: 'Essay',
                          score: latestReport.structuredAnalysis.essayEvaluation.overallEssayScore,
                          verdict: `${latestMetric?.wordCount ?? 0} words`,
                        },
                        {
                          label: 'Academic',
                          score: latestReport.structuredAnalysis.academicDevelopment.scoreOutOf10,
                          verdict: latestReport.structuredAnalysis.academicDevelopment.verdict,
                        },
                        {
                          label: 'Intellectual',
                          score: latestReport.structuredAnalysis.intellectualDevelopment.scoreOutOf10,
                          verdict: latestReport.structuredAnalysis.intellectualDevelopment.verdict,
                        },
                        {
                          label: 'Communication',
                          score: latestReport.structuredAnalysis.communicationAndSocial.scoreOutOf10,
                          verdict: latestReport.structuredAnalysis.communicationAndSocial.verdict,
                        },
                        {
                          label: 'Habits',
                          score: latestReport.structuredAnalysis.personalDevelopment.scoreOutOf10,
                          verdict: latestReport.structuredAnalysis.personalDevelopment.verdict,
                        },
                        {
                          label: 'Reading',
                          score: latestReport.structuredAnalysis.readingAndKnowledge.scoreOutOf10,
                          verdict: latestReport.structuredAnalysis.readingAndKnowledge.verdict,
                        },
                      ].map((item) => (
                        <div key={item.label} className="space-y-0.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs text-slate-600 dark:text-slate-400">
                              {item.label}
                            </span>
                            <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {item.score}/10
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.verdict === 'Insufficient historical evidence' ? 'Baseline month' : item.verdict}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Submit your Monthly Thinking Exercise to see your section-by-section growth analysis and full feedback report.
                  </p>
                )}

                {studentProfile.badges.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1">
                      <Award className="w-3.5 h-3.5 text-[#B4690E]" />
                      Milestones Earned
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {studentProfile.badges.join(' · ')}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {latestReport && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetSub =
                        submissions.find((s) => s.id === latestReport.submissionId) ||
                        submittedList[0];
                      if (targetSub) {
                        setViewingSubmission(targetSub);
                      } else {
                        onSelectTab('history');
                      }
                    }}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg transition-colors cursor-pointer"
                  >
                    See Full Report &amp; Feedback
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectTab('history')}
                  className="w-full py-2 px-4 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Open Full MTE History &amp; Reports
                </button>
              </div>
            </div>
          </div>

          {/* Essay-Only Suggestion Board */}
          {latestReport && (() => {
            const essayArea =
              latestReport.structuredAnalysis.improvementAreas.find((a) =>
                a.areaTitle.toLowerCase().includes('essay')
              ) || latestReport.structuredAnalysis.improvementAreas[0];
            const essayRec =
              latestReport.structuredAnalysis.specificRecommendations.find((r) =>
                /essay/i.test(r)
              ) || latestReport.structuredAnalysis.specificRecommendations[0];

            return (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8 space-y-5">
                <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                      Essay Suggestion
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {latestReport.monthLabel} · Score{' '}
                      <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                        {latestReport.structuredAnalysis.essayEvaluation.overallEssayScore}/10
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const targetSub =
                        submissions.find((s) => s.id === latestReport.submissionId) || submittedList[0];
                      if (targetSub) setViewingSubmission(targetSub);
                    }}
                    className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Open full feedback report →
                  </button>
                </div>

                <div className="space-y-3">
                  {essayArea?.whatNeedsImprovement && (
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      {essayArea.whatNeedsImprovement}
                    </p>
                  )}
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Next step: </span>
                    {essayArea?.practicalAction || essayRec}
                  </p>
                  {essayArea?.howToImprove && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-200 dark:border-slate-800">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Strategy to improve: </span>
                      {essayArea.howToImprove.replace(/^Strategy:\s*/i, '')}
                    </p>
                  )}
                  {essayArea?.howSuccessMeasured && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Goal check: </span>
                      {essayArea.howSuccessMeasured}
                    </p>
                  )}
                </div>
              </section>
            );
          })()}

          {/* Mid-Month Action Plan Check-Ins, Support Tracker & 1-on-1 Session Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Mid-Month Action Plan Check-Ins */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Target className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                  Action Plan Check-Ins
                </h2>
              </div>

              {!latestSubmittedForGoals ||
              latestSubmittedForGoals.actionPlan.comingMonthGoals.filter((g) => g.goalTitle.trim()).length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Submit an MTE with Section 10 goals to track mid-month check-ins here.
                </p>
              ) : (
                <div className="space-y-3">
                  {latestSubmittedForGoals.actionPlan.comingMonthGoals.map((goal, idx) => {
                    if (!goal.goalTitle.trim()) return null;
                    return (
                      <div
                        key={idx}
                        className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {goal.goalTitle}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {goal.category} · {goal.measurableStep}
                            </p>
                          </div>
                          <select
                            disabled={goalSavingIdx === idx}
                            value={goal.status}
                            onChange={async (e) => {
                              const nextStatus = e.target.value as ActionGoalEntry['status'];
                              setGoalSavingIdx(idx);
                              setAiErrorBanner('');
                              try {
                                const updatedGoals = latestSubmittedForGoals.actionPlan.comingMonthGoals.map(
                                  (g, i) => (i === idx ? { ...g, status: nextStatus } : g)
                                );
                                await updateStudentActionPlanGoals(latestSubmittedForGoals.id, {
                                  ...latestSubmittedForGoals.actionPlan,
                                  comingMonthGoals: updatedGoals,
                                });
                                await onRefreshAll();
                              } catch (err) {
                                setAiErrorBanner(
                                  err instanceof Error ? err.message : 'Unable to update goal status.'
                                );
                              } finally {
                                setGoalSavingIdx(null);
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="planned">Planned</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Support & Financial Request Status Tracker + Mentoring Sessions */}
            <div className="lg:col-span-6 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <HandHeart className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                  Support &amp; Financial Tracker
                </h2>
                {supportSubmissions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No active financial or personal support requests submitted. Any Section 3 or Section 4 requests appear here with transparent status updates.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {supportSubmissions.slice(0, 3).map((sub) => {
                      const finStatus =
                        sub.supportStatus?.financialStatus ||
                        (sub.financialRequirements.hasRequirement ? 'submitted' : 'not_applicable');
                      const diffStatus =
                        sub.supportStatus?.difficultyStatus ||
                        (sub.difficulties.hasDifficultiesToShare ? 'submitted' : 'not_applicable');
                      return (
                        <div
                          key={sub.id}
                          className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                            <span>{sub.monthLabel}</span>
                            <span className="font-mono text-[11px] text-slate-500">{sub.academicYear}</span>
                          </div>
                          {sub.financialRequirements.hasRequirement && (
                            <p className="text-slate-600 dark:text-slate-300">
                              Financial Support:{' '}
                              <span className="font-semibold capitalize text-[#0F5C4D] dark:text-teal-400">
                                {finStatus.replace('_', ' ')}
                              </span>
                            </p>
                          )}
                          {sub.difficulties.hasDifficultiesToShare && (
                            <p className="text-slate-600 dark:text-slate-300">
                              Mentorship &amp; Wellbeing Support:{' '}
                              <span className="font-semibold capitalize text-[#B4690E] dark:text-amber-400">
                                {diffStatus.replace('_', ' ')}
                              </span>
                            </p>
                          )}
                          {sub.supportStatus?.adminNote && (
                            <p className="text-slate-500 dark:text-slate-400">
                              Foundation Note: {sub.supportStatus.adminNote}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                  Mentoring Session Notes
                </h2>
                {mentoringSessions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    When your mentor logs a 1-on-1 mentoring call or meeting, the key takeaways and next follow-up date appear here.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[220px] overflow-y-auto">
                    {mentoringSessions.slice(0, 4).map((sess) => (
                      <div
                        key={sess.id}
                        className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between text-slate-900 dark:text-slate-100 font-semibold">
                          <span>
                            {sess.sessionDate} · {sess.mode}
                          </span>
                          <span className="text-slate-500 font-normal">{sess.mentorName}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{sess.summary}</p>
                        {sess.nextFollowUpDate && (
                          <p className="text-[11px] font-mono text-[#0F5C4D] dark:text-teal-400">
                            Next follow-up: {sess.nextFollowUpDate}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Open Cycles Section */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Monthly Thinking Exercise Cycles
            </h2>
            {cycles.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No MTE cycles are currently published by the Foundation Admin.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {cycles.map((c) => {
                  const sub = submissions.find((s) => s.cycleId === c.id);
                  return (
                    <div key={c.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {c.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {c.monthLabel} · {c.academicYear} · Due {c.dueDate} ·{' '}
                          {sub ? `Status: ${formatSubmissionStatus(sub.status)}` : 'Not started'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenCycleEditor(c)}
                        className="px-4 py-2 text-xs font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                      >
                        {sub && sub.status !== 'draft'
                          ? 'Inspect Report'
                          : sub
                          ? 'Resume Draft'
                          : 'Start Exercise'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: MY PERFORMANCE */}
      {activeTab === 'performance' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                My Performance
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {studentProfile.fullName} · {studentProfile.institution} · {studentProfile.courseOrGrade}
              </p>
            </div>
            {latestReport && (
              <button
                type="button"
                onClick={() => {
                  const targetSub =
                    submissions.find((s) => s.id === latestReport.submissionId) || submittedList[0];
                  if (targetSub) setViewingSubmission(targetSub);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                See Full Report &amp; Feedback
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Submitted MTEs</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {submittedList.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {studentProfile.currentStreak} month streak · {studentProfile.xpPoints} XP
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Latest Essay Score</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {latestMetric ? `${latestMetric.essayScore}/10` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {latestMetric ? `${latestMetric.wordCount} words written` : 'Submit MTE to score'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Academic Score</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {latestMetric ? `${latestMetric.academicScore}/10` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {latestMetric ? latestMetric.monthLabel : 'No completed cycle yet'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Action Plan &amp; Reading</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {latestMetric ? `${latestMetric.actionPlanCompletionRate}%` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {latestMetric ? `${latestMetric.booksCompleted} books completed` : 'Complete first MTE to track'}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
              Growth Comparison vs Previous Month
            </h2>
            <GrowthComparisonChart metrics={growthMetrics} height={300} />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
              Month-to-Month Scoreboard
            </h2>
            {growthMetrics.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submit an MTE to inspect your monthly performance scoreboard.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Month</th>
                      <th className="py-2.5 pr-4 font-medium">Essay</th>
                      <th className="py-2.5 pr-4 font-medium">Academic</th>
                      <th className="py-2.5 pr-4 font-medium">Intellectual</th>
                      <th className="py-2.5 pr-4 font-medium">Communication</th>
                      <th className="py-2.5 pr-4 font-medium">Reading</th>
                      <th className="py-2.5 pr-4 font-medium">Habits</th>
                      <th className="py-2.5 font-medium">Mentor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...growthMetrics].reverse().map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                          {m.monthLabel}
                        </td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{m.essayScore}/10</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{m.academicScore}/10</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{m.intellectualScore}/10</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{m.communicationScore}/10</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{m.readingScore}/10</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{m.personalScore}/10</td>
                        <td className="py-2.5 font-mono tabular-nums text-[#B4690E] dark:text-amber-400">
                          {typeof m.mentorOverallScore === 'number' ? `${m.mentorOverallScore}/10` : 'Pending'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: GROWTH & RECOMMENDATIONS */}
      {activeTab === 'growth' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                Growth &amp; Recommendations
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Essay-based improvement strategies and holistic category growth across your submitted MTEs.
              </p>
            </div>
            {latestReport && (
              <button
                type="button"
                onClick={() => {
                  const targetSub =
                    submissions.find((s) => s.id === latestReport.submissionId) || submittedList[0];
                  if (targetSub) setViewingSubmission(targetSub);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Open Full 15-Section Report
              </button>
            )}
          </div>

          {!latestReport ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No growth report generated yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submit a Monthly Thinking Exercise to view your essay-based recommendations and growth breakdown.
              </p>
            </div>
          ) : (
            <>
              {/* Essay-Based Recommendation & Strategy */}
              {(() => {
                const essayArea =
                  latestReport.structuredAnalysis.improvementAreas.find((a) =>
                    a.areaTitle.toLowerCase().includes('essay')
                  ) || latestReport.structuredAnalysis.improvementAreas[0];
                const essayRec =
                  latestReport.structuredAnalysis.specificRecommendations.find((r) =>
                    /essay/i.test(r)
                  ) || latestReport.structuredAnalysis.specificRecommendations[0];

                return (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8 space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                      <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                        Essay Suggestion · {latestReport.monthLabel}
                      </h2>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                        {latestReport.structuredAnalysis.essayEvaluation.overallEssayScore}/10
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {latestReport.structuredAnalysis.essayEvaluation.detailedEvaluation}
                    </p>

                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      {essayArea?.whatNeedsImprovement && (
                        <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                          {essayArea.whatNeedsImprovement}
                        </p>
                      )}
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">Next step: </span>
                        {essayArea?.practicalAction || essayRec}
                      </p>
                      {essayArea?.howToImprove && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Strategy to improve: </span>
                          {essayArea.howToImprove.replace(/^Strategy:\s*/i, '')}
                        </p>
                      )}
                      {essayArea?.howSuccessMeasured && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          <span className="font-medium text-slate-700 dark:text-slate-300">Goal check: </span>
                          {essayArea.howSuccessMeasured}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Category Growth Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  latestReport.structuredAnalysis.academicDevelopment,
                  latestReport.structuredAnalysis.intellectualDevelopment,
                  latestReport.structuredAnalysis.communicationAndSocial,
                  latestReport.structuredAnalysis.personalDevelopment,
                  latestReport.structuredAnalysis.readingAndKnowledge,
                ].map((cat) => (
                  <div
                    key={cat.category}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {cat.category}
                      </h3>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                        {cat.scoreOutOf10}/10 ·{' '}
                        {cat.verdict === 'Insufficient historical evidence' ? 'Baseline month' : cat.verdict}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {cat.summary}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <strong className="text-slate-700 dark:text-slate-200">Evidence:</strong>{' '}
                      {cat.evidenceFromCurrentMte}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB: MENTOR FEEDBACK */}
      {activeTab === 'mentor_feedback' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#0F5C4D] dark:text-teal-400" />
                Mentor Feedback
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Assigned Mentor: {studentProfile.assignedMentorName || 'Pending Assignment'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Published Mentor Reviews */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Mentor Reviews
                </h2>
                {mentorFeedbacks.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                    No published mentor reviews yet. Once your Guruji Education Foundation mentor reviews your submission, their detailed notes and ratings appear here.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {mentorFeedbacks.map((fb) => {
                      const targetSub = submissions.find((s) => s.id === fb.submissionId);
                      return (
                        <div
                          key={fb.id}
                          className="p-5 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                            <div>
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {fb.monthLabel} ({fb.academicYear})
                              </p>
                              <p className="text-xs text-[#B4690E] dark:text-amber-400">
                                Reviewed by {fb.mentorName} · Version {fb.version}
                              </p>
                            </div>
                            <span className="font-mono text-sm font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                              Overall {fb.ratings.overall}/10
                            </span>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                            {[
                              ['Academic', fb.ratings.academic],
                              ['Intellectual', fb.ratings.intellectual],
                              ['Comm.', fb.ratings.communication],
                              ['Habits', fb.ratings.personalHabits],
                              ['Reading', fb.ratings.reading],
                              ['Essay', fb.ratings.essay],
                            ].map(([label, score]) => (
                              <div
                                key={String(label)}
                                className="p-2 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg"
                              >
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
                                <p className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                  {score}/10
                                </p>
                              </div>
                            ))}
                          </div>

                          <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            <p>
                              <strong className="text-slate-900 dark:text-slate-100">Observations:</strong>{' '}
                              {fb.observations}
                            </p>
                            {fb.strengths && (
                              <p>
                                <strong className="text-slate-900 dark:text-slate-100">Strengths:</strong>{' '}
                                {fb.strengths}
                              </p>
                            )}
                            {fb.practicalActions && (
                              <p>
                                <strong className="text-slate-900 dark:text-slate-100">Recommended Actions:</strong>{' '}
                                {fb.practicalActions}
                              </p>
                            )}
                            {fb.concludingMessage && (
                              <p>
                                <strong className="text-slate-900 dark:text-slate-100">Message:</strong>{' '}
                                {fb.concludingMessage}
                              </p>
                            )}
                          </div>

                          {targetSub && (
                            <button
                              type="button"
                              onClick={() => setViewingSubmission(targetSub)}
                              className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                            >
                              Open Full Report &amp; Q&amp;A →
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Session Notes & Mentor Q&A Messages */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                  1-on-1 Session Notes
                </h2>
                {mentoringSessions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No 1-on-1 mentoring session notes recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {mentoringSessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                          <span>
                            {sess.sessionDate} · {sess.mode}
                          </span>
                          <span className="text-slate-500 font-normal">{sess.mentorName}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{sess.summary}</p>
                        {sess.nextFollowUpDate && (
                          <p className="text-[11px] font-mono text-[#0F5C4D] dark:text-teal-400">
                            Next follow-up: {sess.nextFollowUpDate}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                  Recent Mentor Q&amp;A
                </h2>
                {mteMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No Q&amp;A messages yet. Open any submitted MTE report to message your mentor directly.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[260px] overflow-y-auto">
                    {mteMessages.slice(0, 8).map((msg) => {
                      const targetSub = submissions.find((s) => s.id === msg.submissionId);
                      return (
                        <div
                          key={msg.id}
                          className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {msg.authorName}
                            </span>
                            <span className="text-[11px] capitalize text-slate-500">{msg.authorRole}</span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{msg.message}</p>
                          {targetSub && (
                            <button
                              type="button"
                              onClick={() => setViewingSubmission(targetSub)}
                              className="text-[11px] font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                            >
                              Reply in {targetSub.monthLabel} Q&amp;A →
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: PREVIOUS MTE HISTORY & REPORTS */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                MTE History &amp; Reports
              </h1>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                <select
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="all">All Months</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={String(m)}>
                      Month {m}
                    </option>
                  ))}
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="all">All Statuses</option>
                  <option value="draft">In Progress (Draft)</option>
                  <option value="submitted">Submitted for Mentorship</option>
                  <option value="ai_completed">Growth Report Ready</option>
                  <option value="ai_failed">Report Retry Needed</option>
                  <option value="mentor_reviewed">Mentor Reviewed</option>
                </select>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                No submissions match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 pr-4 font-medium">Period</th>
                      <th className="py-3 pr-4 font-medium">Essay Topic</th>
                      <th className="py-3 pr-4 font-medium">Status</th>
                      <th className="py-3 pr-4 font-medium">Report Versions</th>
                      <th className="py-3 pr-4 font-medium">Mentor Review</th>
                      <th className="py-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredHistory.map((sub) => {
                      const reportsForSub = aiReports.filter((r) => r.submissionId === sub.id);
                      const mentorForSub = mentorFeedbacks.filter((f) => f.submissionId === sub.id);
                      return (
                        <tr key={sub.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3.5 pr-4">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {sub.monthLabel}
                            </div>
                            <div className="font-mono text-xs text-slate-500 tabular-nums">
                              {sub.academicYear}
                            </div>
                          </td>
                          <td className="py-3.5 pr-4 max-w-xs truncate text-slate-700 dark:text-slate-300">
                            {sub.essay.topic || 'Untitled draft'}
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-700 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D] dark:text-teal-400" />
                              {formatSubmissionStatus(sub.status)}
                            </span>
                          </td>
                          <td className="py-3.5 pr-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                            {reportsForSub.length}
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-600 dark:text-slate-400">
                            {mentorForSub.length > 0 ? `Published (${mentorForSub[0].ratings.overall}/10)` : 'Pending'}
                          </td>
                          <td className="py-3.5 text-right">
                            {sub.status === 'draft' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const cyc = cycles.find((c) => c.id === sub.cycleId);
                                  if (cyc) handleOpenCycleEditor(cyc);
                                }}
                                className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                              >
                                Resume Draft
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setViewingSubmission(sub)}
                                className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
                              >
                                Open Report &amp; Essay
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Side-by-Side Month Comparison */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                Month-to-Month Comparison
              </h2>
              {submittedList.length >= 2 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={effectiveCompareA?.id || ''}
                    onChange={(e) => setCompareIdA(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {submittedList.map((s) => (
                      <option key={s.id} value={s.id}>
                        Earlier: {s.monthLabel} ({s.academicYear})
                      </option>
                    ))}
                  </select>
                  <select
                    value={effectiveCompareB?.id || ''}
                    onChange={(e) => setCompareIdB(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {submittedList.map((s) => (
                      <option key={s.id} value={s.id}>
                        Recent: {s.monthLabel} ({s.academicYear})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {submittedList.length < 2 || !effectiveCompareA || !effectiveCompareB ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Submit at least two monthly MTEs to unlock side-by-side month-to-month comparison.
              </p>
            ) : (
              (() => {
                const metricA = growthMetrics.find((m) => m.submissionId === effectiveCompareA.id);
                const metricB = growthMetrics.find((m) => m.submissionId === effectiveCompareB.id);
                const rows: Array<{ label: string; a: number | string; b: number | string; suffix?: string }> = [
                  { label: 'Academic Score', a: metricA?.academicScore ?? '—', b: metricB?.academicScore ?? '—', suffix: '/10' },
                  { label: 'Intellectual Score', a: metricA?.intellectualScore ?? '—', b: metricB?.intellectualScore ?? '—', suffix: '/10' },
                  { label: 'Communication Score', a: metricA?.communicationScore ?? '—', b: metricB?.communicationScore ?? '—', suffix: '/10' },
                  { label: 'Daily Habits Score', a: metricA?.personalScore ?? '—', b: metricB?.personalScore ?? '—', suffix: '/10' },
                  { label: 'Reading Score', a: metricA?.readingScore ?? '—', b: metricB?.readingScore ?? '—', suffix: '/10' },
                  { label: 'Essay Score', a: metricA?.essayScore ?? '—', b: metricB?.essayScore ?? '—', suffix: '/10' },
                  { label: 'Essay Word Count', a: effectiveCompareA.essay.wordCount || 0, b: effectiveCompareB.essay.wordCount || 0, suffix: ' words' },
                  { label: 'Books Completed', a: metricA?.booksCompleted ?? 0, b: metricB?.booksCompleted ?? 0 },
                  { label: 'Action Plan Completion', a: metricA?.actionPlanCompletionRate ?? 0, b: metricB?.actionPlanCompletionRate ?? 0, suffix: '%' },
                ];
                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4 font-medium">Dimension</th>
                          <th className="py-2.5 pr-4 font-medium">{effectiveCompareA.monthLabel}</th>
                          <th className="py-2.5 pr-4 font-medium">{effectiveCompareB.monthLabel}</th>
                          <th className="py-2.5 font-medium">Change</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {rows.map((r) => {
                          const numA = typeof r.a === 'number' ? r.a : null;
                          const numB = typeof r.b === 'number' ? r.b : null;
                          const diff = numA !== null && numB !== null ? Number((numB - numA).toFixed(1)) : null;
                          return (
                            <tr key={r.label}>
                              <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{r.label}</td>
                              <td className="py-2.5 pr-4 font-mono tabular-nums">{r.a}{typeof r.a === 'number' && r.suffix ? r.suffix : ''}</td>
                              <td className="py-2.5 pr-4 font-mono tabular-nums">{r.b}{typeof r.b === 'number' && r.suffix ? r.suffix : ''}</td>
                              <td className={`py-2.5 font-mono tabular-nums font-semibold ${
                                diff === null
                                  ? 'text-slate-400'
                                  : diff > 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : diff < 0
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-500'
                              }`}>
                                {diff === null ? '—' : diff > 0 ? `+${diff}` : String(diff)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* TAB: PROFILE & PRIVATE DOCUMENTS */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
            onSubmit={async (e) => {
              e.preventDefault();
              setProfileErrorMsg('');
              setProfileSavedMsg('');
              const parsed = studentRegistrationSchema.safeParse(profileForm);
              if (!parsed.success) {
                setProfileErrorMsg(parsed.error.issues[0]?.message || 'Check profile inputs.');
                return;
              }
              try {
                await updateStudentProfile(studentProfile.uid, parsed.data);
                setProfileSavedMsg('Student profile updated.');
                await onRefreshAll();
              } catch (err) {
                setProfileErrorMsg(
                  err instanceof Error ? err.message : 'Failed to update student profile.'
                );
              }
            }}
          >
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Student Profile
            </h2>
            {profileErrorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400">{profileErrorMsg}</p>
            )}
            {profileSavedMsg && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{profileSavedMsg}</p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Enrollment Code
                </label>
                <input
                  type="text"
                  value={profileForm.enrollmentCode}
                  onChange={(e) => setProfileForm({ ...profileForm, enrollmentCode: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  College / School
                </label>
                <input
                  type="text"
                  value={profileForm.institution}
                  onChange={(e) => setProfileForm({ ...profileForm, institution: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Course / Grade
                </label>
                <input
                  type="text"
                  value={profileForm.courseOrGrade}
                  onChange={(e) => setProfileForm({ ...profileForm, courseOrGrade: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Academic Year
                </label>
                <input
                  type="text"
                  value={profileForm.academicYear}
                  onChange={(e) => setProfileForm({ ...profileForm, academicYear: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  City / District
                </label>
                <input
                  type="text"
                  value={profileForm.city}
                  onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
            >
              Save Profile Changes
            </button>
          </form>

          {/* Private Documents Vault */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Private Documents
            </h2>
            {documents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                No documents uploaded yet. Upload receipts or exam marksheets directly inside your MTE sections.
              </p>
            ) : (
              <div className="space-y-2">
                {documents.map((d) => (
                  <div
                    key={d.id}
                    className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {d.fileName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 truncate">{d.storagePath}</p>
                    </div>
                    <a
                      href={`data:${d.mimeType};base64,${d.dataBase64}`}
                      download={d.fileName}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Report Modal */}
      {viewingSubmission && (
        <ReportViewModal
          submission={viewingSubmission}
          aiReports={aiReports.filter((r) => r.submissionId === viewingSubmission.id)}
          mentorFeedbacks={mentorFeedbacks.filter((f) => f.submissionId === viewingSubmission.id)}
          messages={mteMessages.filter((m) => m.submissionId === viewingSubmission.id)}
          currentUser={{
            uid: studentProfile.uid,
            fullName: studentProfile.fullName,
            role: 'student',
          }}
          onRefreshMessages={onRefreshAll}
          canRegenerateAi={true}
          onRegenerateAi={async (reason) => {
            await triggerAiForSubmission(viewingSubmission, reason);
          }}
          onClose={() => setViewingSubmission(null)}
        />
      )}
    </div>
  );
};
