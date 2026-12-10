import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  FileText,
  Send,
  UserCheck,
} from 'lucide-react';
import { formatSubmissionStatus } from '../lib/mte-utils.ts';
import { mentorFeedbackSchema, mentoringSessionSchema } from '../lib/validation.ts';
import {
  createMentoringSession,
  saveMentorFeedbackVersion,
  upsertMentorProfile,
  writeAuditLog,
} from '../lib/firestore-service.ts';
import { GrowthComparisonChart } from './GrowthComparisonChart.tsx';
import { ReportViewModal } from './ReportViewModal.tsx';
import type {
  AiFeedbackReport,
  GrowthMetric,
  MentorFeedback,
  MentorProfile,
  MentoringSession,
  MteMessage,
  MteSubmission,
  StudentProfile,
} from '../types/mte.ts';

interface MentorPortalProps {
  activeTab: string;
  mentorEmail: string;
  mentorProfile: MentorProfile;
  assignedStudents: StudentProfile[];
  submissions: MteSubmission[];
  aiReports: AiFeedbackReport[];
  mentorFeedbacks: MentorFeedback[];
  growthMetrics: GrowthMetric[];
  mentoringSessions: MentoringSession[];
  mteMessages: MteMessage[];
  onRefreshAll: () => Promise<void>;
}

export const MentorPortal: React.FC<MentorPortalProps> = ({
  activeTab,
  mentorEmail,
  mentorProfile,
  assignedStudents,
  submissions,
  aiReports,
  mentorFeedbacks,
  growthMetrics,
  mentoringSessions,
  mteMessages,
  onRefreshAll,
}) => {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    assignedStudents[0]?.uid || ''
  );
  const [selectedSubmission, setSelectedSubmission] = useState<MteSubmission | null>(null);
  const [viewingReportSub, setViewingReportSub] = useState<MteSubmission | null>(null);

  // Mentor Evaluation Form State
  const [ratings, setRatings] = useState({
    academic: 7,
    intellectual: 7,
    communication: 7,
    personalHabits: 7,
    reading: 7,
    essay: 7,
    overall: 7,
  });
  const [observations, setObservations] = useState('');
  const [strengths, setStrengths] = useState('');
  const [improvementAreas, setImprovementAreas] = useState('');
  const [practicalActions, setPracticalActions] = useState('');
  const [concludingMessage, setConcludingMessage] = useState('');
  const [fbError, setFbError] = useState('');
  const [fbSuccess, setFbSuccess] = useState('');
  const [savingFb, setSavingFb] = useState(false);

  // 1-on-1 Mentoring Session Form State
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sessionMode, setSessionMode] = useState<MentoringSession['mode']>('Video Call');
  const [sessionSummary, setSessionSummary] = useState('');
  const [sessionFollowUp, setSessionFollowUp] = useState('');
  const [sessionMsg, setSessionMsg] = useState('');
  const [sessionErr, setSessionErr] = useState('');
  const [savingSession, setSavingSession] = useState(false);

  // Side-by-side comparison state
  const [compareSubA, setCompareSubA] = useState('');
  const [compareSubB, setCompareSubB] = useState('');

  // Mentor profile edit state
  const [profileForm, setProfileForm] = useState({
    fullName: mentorProfile.fullName,
    expertise: mentorProfile.expertise,
    organizationUnit: mentorProfile.organizationUnit || '',
    bio: mentorProfile.bio || '',
    maxStudents: mentorProfile.maxStudents,
  });
  const [profileMsg, setProfileMsg] = useState('');

  const activeStudent =
    assignedStudents.find((s) => s.uid === selectedStudentId) || assignedStudents[0] || null;

  const studentAlertsMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const stu of assignedStudents) {
      const alerts: string[] = [];
      const stuSubs = submissions.filter((s) => s.studentId === stu.uid && s.status !== 'draft');
      const latestSub = stuSubs[0];
      const stuMetrics = growthMetrics.filter((m) => m.studentId === stu.uid);
      if (stuSubs.length === 0) {
        alerts.push('No submitted MTE yet');
      }
      if (latestSub?.difficulties.hasDifficultiesToShare) {
        alerts.push('Shared difficulties / support need');
      }
      if (latestSub?.financialRequirements.hasRequirement) {
        alerts.push('Submitted financial support plan');
      }
      if (latestSub?.status === 'ai_completed') {
        alerts.push('Awaiting human mentor review');
      }
      if (stuMetrics.length >= 2) {
        const prev = stuMetrics[stuMetrics.length - 2];
        const curr = stuMetrics[stuMetrics.length - 1];
        if (
          curr.academicScore - prev.academicScore <= -1 ||
          curr.essayScore - prev.essayScore <= -1 ||
          curr.personalScore - prev.personalScore <= -1
        ) {
          alerts.push('Noticeable score dip vs prior month');
        }
      }
      if (alerts.length > 0) {
        map[stu.uid] = alerts;
      }
    }
    return map;
  }, [assignedStudents, submissions, growthMetrics]);

  const priorityStudents = useMemo(
    () =>
      assignedStudents.filter((s) => {
        const alerts = studentAlertsMap[s.uid] || [];
        return alerts.some(
          (a) =>
            a.includes('difficulties') ||
            a.includes('score dip') ||
            a.includes('No submitted')
        );
      }),
    [assignedStudents, studentAlertsMap]
  );

  const studentSubmissions = useMemo(
    () =>
      activeStudent
        ? submissions.filter((s) => s.studentId === activeStudent.uid && s.status !== 'draft')
        : [],
    [activeStudent, submissions]
  );

  const studentMetrics = useMemo(
    () => (activeStudent ? growthMetrics.filter((m) => m.studentId === activeStudent.uid) : []),
    [activeStudent, growthMetrics]
  );

  const studentSessions = useMemo(
    () => (activeStudent ? mentoringSessions.filter((ms) => ms.studentId === activeStudent.uid) : []),
    [activeStudent, mentoringSessions]
  );

  const effectiveCompareA =
    studentSubmissions.find((s) => s.id === compareSubA) || studentSubmissions[1] || null;
  const effectiveCompareB =
    studentSubmissions.find((s) => s.id === compareSubB) || studentSubmissions[0] || null;

  const openEvaluationForm = (sub: MteSubmission) => {
    setSelectedSubmission(sub);
    setFbError('');
    setFbSuccess('');
    const existingList = mentorFeedbacks
      .filter((f) => f.submissionId === sub.id)
      .sort((a, b) => b.version - a.version);
    const latest = existingList[0];
    if (latest) {
      setRatings(latest.ratings);
      setObservations(latest.observations);
      setStrengths(latest.strengths || '');
      setImprovementAreas(latest.improvementAreas || '');
      setPracticalActions(latest.practicalActions || '');
      setConcludingMessage(latest.concludingMessage || '');
    } else {
      setRatings({
        academic: 7,
        intellectual: 7,
        communication: 7,
        personalHabits: 7,
        reading: 7,
        essay: 7,
        overall: 7,
      });
      setObservations('');
      setStrengths('');
      setImprovementAreas('');
      setPracticalActions('');
      setConcludingMessage('');
    }
  };

  const handleSaveFeedback = async (publish: boolean) => {
    if (!selectedSubmission) return;
    setFbError('');
    setFbSuccess('');

    const parsed = mentorFeedbackSchema.safeParse({
      ratings,
      observations,
      strengths,
      improvementAreas,
      practicalActions,
      concludingMessage,
      published: publish,
    });
    if (!parsed.success) {
      setFbError(parsed.error.issues[0]?.message || 'Please check your feedback fields.');
      return;
    }

    setSavingFb(true);
    try {
      const existingVersions = mentorFeedbacks.filter(
        (f) => f.submissionId === selectedSubmission.id
      );
      const nextVersion = existingVersions.length
        ? Math.max(...existingVersions.map((v) => v.version)) + 1
        : 1;
      const fbId = `mfb_${selectedSubmission.id}_v${nextVersion}_${Date.now().toString(36)}`;

      await saveMentorFeedbackVersion({
        submissionId: selectedSubmission.id,
        feedback: {
          id: fbId,
          submissionId: selectedSubmission.id,
          studentId: selectedSubmission.studentId,
          mentorId: mentorProfile.uid,
          mentorName: mentorProfile.fullName,
          academicYear: selectedSubmission.academicYear,
          month: selectedSubmission.month,
          monthLabel: selectedSubmission.monthLabel,
          version: nextVersion,
          published: publish,
          reviewStatus: publish ? 'published' : 'draft',
          ratings: parsed.data.ratings,
          observations: parsed.data.observations,
          strengths: parsed.data.strengths,
          improvementAreas: parsed.data.improvementAreas,
          practicalActions: parsed.data.practicalActions,
          concludingMessage: parsed.data.concludingMessage,
          publishedAt: publish ? new Date().toISOString() : '',
        },
      });

      await writeAuditLog({
        actorId: mentorProfile.uid,
        actorEmail: mentorEmail,
        actorRole: 'mentor',
        action: publish ? 'MENTOR_FEEDBACK_PUBLISHED' : 'MENTOR_FEEDBACK_DRAFT_SAVED',
        targetType: 'mentor_feedback',
        targetId: fbId,
        details: `Version ${nextVersion} for ${selectedSubmission.studentName} (${selectedSubmission.monthLabel})`,
      });

      setFbSuccess(
        publish
          ? `Published Mentor Feedback v${nextVersion} to ${selectedSubmission.studentName}.`
          : `Saved private draft v${nextVersion}.`
      );
      await onRefreshAll();
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Failed to save mentor feedback.');
    } finally {
      setSavingFb(false);
    }
  };

  if (activeTab === 'profile') {
    return (
      <div className="max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Mentor Profile
        </h1>
        {profileMsg && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">{profileMsg}</p>
        )}
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setProfileMsg('');
            try {
              await upsertMentorProfile({
                ...mentorProfile,
                fullName: profileForm.fullName,
                expertise: profileForm.expertise,
                organizationUnit: profileForm.organizationUnit,
                bio: profileForm.bio,
                maxStudents: profileForm.maxStudents,
              });
              setProfileMsg('Mentor profile saved.');
              await onRefreshAll();
            } catch (err) {
              setProfileMsg(err instanceof Error ? err.message : 'Failed to save mentor profile.');
            }
          }}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Area of Expertise
              </label>
              <input
                type="text"
                required
                value={profileForm.expertise}
                onChange={(e) => setProfileForm({ ...profileForm, expertise: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Mentorship Bio
            </label>
            <textarea
              rows={3}
              value={profileForm.bio}
              onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
          >
            Update Mentor Profile
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-8 space-y-1.5">
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Assigned Students &amp; Reviews
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold tabular-nums">{assignedStudents.length}</span> assigned student(s) ·{' '}
            <span className="font-mono font-semibold tabular-nums">
              {submissions.filter((s) => s.status === 'ai_completed').length}
            </span>{' '}
            awaiting review
          </p>
        </div>
        <div className="lg:col-span-4 h-36 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
          <img
            src="/src/assets/images/mentor_guidance_card_1795630317050.jpg"
            alt="Academic mentor guiding a scholar"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Priority Attention Alerts Banner */}
      {priorityStudents.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            Priority Attention Alerts ({priorityStudents.length} scholar{priorityStudents.length === 1 ? '' : 's'})
          </div>
          <div className="flex flex-wrap gap-2">
            {priorityStudents.map((ps) => (
              <button
                key={ps.uid}
                type="button"
                onClick={() => {
                  setSelectedStudentId(ps.uid);
                  setSelectedSubmission(null);
                }}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg text-slate-800 dark:text-slate-200 hover:bg-amber-100/50 cursor-pointer text-left"
              >
                <span className="font-semibold">{ps.fullName}:</span>{' '}
                <span className="text-amber-800 dark:text-amber-300">
                  {(studentAlertsMap[ps.uid] || []).join(' · ')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {assignedStudents.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-2">
          <UserCheck className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No students are assigned to you yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            A Foundation Administrator will assign scholars to your roster. Access is strictly scoped to your assigned students.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Assigned Student List */}
          <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 pb-1">
              Assigned Students ({assignedStudents.length})
            </h2>
            {assignedStudents.map((stu) => {
              const isSelected = activeStudent?.uid === stu.uid;
              const subCount = submissions.filter(
                (s) => s.studentId === stu.uid && s.status !== 'draft'
              ).length;
              const stuAlerts = studentAlertsMap[stu.uid] || [];
              return (
                <button
                  key={stu.uid}
                  type="button"
                  onClick={() => {
                    setSelectedStudentId(stu.uid);
                    setSelectedSubmission(null);
                    setCompareSubA('');
                    setCompareSubB('');
                  }}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                    isSelected
                      ? 'border-[#0F5C4D] bg-teal-50/40 dark:bg-teal-950/20 dark:border-teal-500'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {stu.fullName}
                    </p>
                    {stuAlerts.length > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded">
                        {stuAlerts.length} alert{stuAlerts.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {stu.institution} · {stu.courseOrGrade}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-slate-500">
                    {subCount} submitted MTE(s)
                  </p>
                </button>
              );
            })}
          </aside>

          {/* Selected Student Details, Growth Chart, & Review Editor */}
          <section className="lg:col-span-8 space-y-6">
            {activeStudent && (
              <>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                        {activeStudent.fullName}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {activeStudent.institution} · {activeStudent.courseOrGrade} · {activeStudent.academicYear}
                      </p>
                    </div>
                    <div className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {activeStudent.currentStreak > 0
                        ? `${activeStudent.currentStreak} month streak`
                        : 'Active student'}
                    </div>
                  </div>

                  {studentMetrics.length > 0 && (
                    <div className="pt-2">
                      <GrowthComparisonChart metrics={studentMetrics} height={220} compact />
                    </div>
                  )}
                </div>

                {/* Student MTE History Table */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Submitted MTEs
                  </h3>
                  {studentSubmissions.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      This student has not submitted any Monthly Thinking Exercises yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {studentSubmissions.map((sub) => {
                        const mfb = mentorFeedbacks
                          .filter((f) => f.submissionId === sub.id)
                          .sort((a, b) => b.version - a.version)[0];
                        return (
                          <div
                            key={sub.id}
                            className="py-3.5 flex flex-wrap items-center justify-between gap-4"
                          >
                            <div>
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {sub.monthLabel} ({sub.academicYear})
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Essay: {sub.essay.topic} · {formatSubmissionStatus(sub.status)} ·{' '}
                                {mfb ? `Feedback shared (${mfb.reviewStatus})` : 'Needs mentor feedback'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setViewingReportSub(sub)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                View Report
                              </button>
                              <button
                                type="button"
                                onClick={() => openEvaluationForm(sub)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Write Feedback
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Side-by-Side Month Comparison for Scholar */}
                {studentSubmissions.length >= 2 && effectiveCompareA && effectiveCompareB && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <ArrowLeftRight className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                        Side-by-Side Month Comparison
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={effectiveCompareA.id}
                          onChange={(e) => setCompareSubA(e.target.value)}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          {studentSubmissions.map((s) => (
                            <option key={s.id} value={s.id}>
                              Earlier: {s.monthLabel}
                            </option>
                          ))}
                        </select>
                        <select
                          value={effectiveCompareB.id}
                          onChange={(e) => setCompareSubB(e.target.value)}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          {studentSubmissions.map((s) => (
                            <option key={s.id} value={s.id}>
                              Recent: {s.monthLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {(() => {
                      const mA = studentMetrics.find((m) => m.submissionId === effectiveCompareA.id);
                      const mB = studentMetrics.find((m) => m.submissionId === effectiveCompareB.id);
                      const items = [
                        { label: 'Academic', a: mA?.academicScore ?? '—', b: mB?.academicScore ?? '—' },
                        { label: 'Intellectual', a: mA?.intellectualScore ?? '—', b: mB?.intellectualScore ?? '—' },
                        { label: 'Essay', a: mA?.essayScore ?? '—', b: mB?.essayScore ?? '—' },
                        { label: 'Reading', a: mA?.readingScore ?? '—', b: mB?.readingScore ?? '—' },
                        { label: 'Word Count', a: effectiveCompareA.essay.wordCount || 0, b: effectiveCompareB.essay.wordCount || 0 },
                        { label: 'Action Plan %', a: mA?.actionPlanCompletionRate ?? 0, b: mB?.actionPlanCompletionRate ?? 0 },
                      ];
                      return (
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                          {items.map((it) => (
                            <div key={it.label} className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                              <p className="text-slate-500 dark:text-slate-400">{it.label}</p>
                              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-1">
                                {it.a} → {it.b}
                              </p>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* 1-on-1 Mentoring Call / Meeting Log */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#0F5C4D] dark:text-teal-400" />
                    1-on-1 Mentoring Call &amp; Meeting Log
                  </h3>

                  {sessionErr && <p className="text-xs text-red-600 dark:text-red-400">{sessionErr}</p>}
                  {sessionMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{sessionMsg}</p>}

                  <form
                    className="space-y-3 p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!activeStudent) return;
                      setSessionErr('');
                      setSessionMsg('');
                      const parsed = mentoringSessionSchema.safeParse({
                        studentId: activeStudent.uid,
                        sessionDate,
                        mode: sessionMode,
                        summary: sessionSummary,
                        nextFollowUpDate: sessionFollowUp,
                      });
                      if (!parsed.success) {
                        setSessionErr(parsed.error.issues[0]?.message || 'Check session fields.');
                        return;
                      }
                      setSavingSession(true);
                      try {
                        await createMentoringSession({
                          studentId: activeStudent.uid,
                          mentorId: mentorProfile.uid,
                          mentorName: mentorProfile.fullName,
                          sessionDate: parsed.data.sessionDate,
                          mode: parsed.data.mode,
                          summary: parsed.data.summary,
                          nextFollowUpDate: parsed.data.nextFollowUpDate,
                        });
                        setSessionSummary('');
                        setSessionFollowUp('');
                        setSessionMsg(`Logged ${parsed.data.mode} session for ${activeStudent.fullName}.`);
                        await onRefreshAll();
                      } catch (err) {
                        setSessionErr(err instanceof Error ? err.message : 'Unable to save session log.');
                      } finally {
                        setSavingSession(false);
                      }
                    }}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Session Date
                        </label>
                        <input
                          type="date"
                          value={sessionDate}
                          onChange={(e) => setSessionDate(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Mode
                        </label>
                        <select
                          value={sessionMode}
                          onChange={(e) => setSessionMode(e.target.value as MentoringSession['mode'])}
                          className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="Video Call">Video Call</option>
                          <option value="Phone Call">Phone Call</option>
                          <option value="In-Person">In-Person</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Next Follow-Up Date (Optional)
                        </label>
                        <input
                          type="date"
                          value={sessionFollowUp}
                          onChange={(e) => setSessionFollowUp(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={sessionSummary}
                      onChange={(e) => setSessionSummary(e.target.value)}
                      placeholder="Key takeaways, action steps agreed, and student wellbeing notes..."
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingSession}
                        className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        {savingSession ? 'Saving...' : 'Log 1-on-1 Session'}
                      </button>
                    </div>
                  </form>

                  {studentSessions.length > 0 && (
                    <div className="space-y-2">
                      {studentSessions.map((sess) => (
                        <div key={sess.id} className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg text-xs space-y-1">
                          <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                            <span>{sess.sessionDate} · {sess.mode}</span>
                            {sess.nextFollowUpDate && (
                              <span className="font-mono text-[11px] text-[#0F5C4D] dark:text-teal-400">
                                Follow-up: {sess.nextFollowUpDate}
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{sess.summary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Human Mentor Evaluation Form */}
                {selectedSubmission && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                    <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                      <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                        Mentor Review · {selectedSubmission.studentName} ({selectedSubmission.monthLabel})
                      </h3>
                    </div>

                    {fbError && (
                      <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                        {fbError}
                      </div>
                    )}
                    {fbSuccess && (
                      <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-lg text-xs text-emerald-700 dark:text-emerald-300">
                        {fbSuccess}
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3">
                      {(
                        [
                          ['academic', 'Academic'],
                          ['intellectual', 'Intellectual'],
                          ['communication', 'Communication'],
                          ['personalHabits', 'Habits'],
                          ['reading', 'Reading'],
                          ['essay', 'Essay'],
                          ['overall', 'Overall'],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key}>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {label} (1–10)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={ratings[key]}
                            onChange={(e) =>
                              setRatings({ ...ratings, [key]: Number(e.target.value) })
                            }
                            className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Mentor Observations (Required)
                      </label>
                      <textarea
                        rows={3}
                        value={observations}
                        onChange={(e) => setObservations(e.target.value)}
                        placeholder="Share your honest observations on this month's reflection and effort..."
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Strengths Identified
                        </label>
                        <textarea
                          rows={2}
                          value={strengths}
                          onChange={(e) => setStrengths(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Improvement Areas
                        </label>
                        <textarea
                          rows={2}
                          value={improvementAreas}
                          onChange={(e) => setImprovementAreas(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Recommended Practical Actions
                      </label>
                      <textarea
                        rows={2}
                        value={practicalActions}
                        onChange={(e) => setPracticalActions(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Concluding Personalized Message
                      </label>
                      <textarea
                        rows={2}
                        value={concludingMessage}
                        onChange={(e) => setConcludingMessage(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                      <button
                        type="button"
                        disabled={savingFb}
                        onClick={() => void handleSaveFeedback(false)}
                        className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Save Draft (Private)
                      </button>
                      <button
                        type="button"
                        disabled={savingFb}
                        onClick={() => void handleSaveFeedback(true)}
                        className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {savingFb ? 'Publishing...' : 'Publish Feedback to Student'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {viewingReportSub && (
        <ReportViewModal
          submission={viewingReportSub}
          aiReports={aiReports.filter((r) => r.submissionId === viewingReportSub.id)}
          mentorFeedbacks={mentorFeedbacks.filter((f) => f.submissionId === viewingReportSub.id)}
          messages={mteMessages.filter((m) => m.submissionId === viewingReportSub.id)}
          currentUser={{
            uid: mentorProfile.uid,
            fullName: mentorProfile.fullName,
            role: 'mentor',
          }}
          onRefreshMessages={onRefreshAll}
          canRegenerateAi={false}
          onClose={() => setViewingReportSub(null)}
        />
      )}
    </div>
  );
};
