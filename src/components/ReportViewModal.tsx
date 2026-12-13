import React, { useState } from 'react';
import { FileSpreadsheet, MessageSquare, Printer, RefreshCw, Send, X } from 'lucide-react';
import { exportSubmissionToExcel } from '../lib/excel-export.ts';
import {
  extractPlainSuggestionSteps,
  filterStudentFacingPoints,
  formatSubmissionStatus,
  generateUniqueEssayId,
  splitIntoNumberedPoints,
} from '../lib/mte-utils.ts';
import { postMteMessage } from '../lib/firestore-service.ts';
import { mteMessageSchema } from '../lib/validation.ts';
import type {
  AiFeedbackReport,
  MentorFeedback,
  MteMessage,
  MteSubmission,
  UserRole,
} from '../types/mte.ts';

interface ReportViewModalProps {
  submission: MteSubmission;
  aiReports: AiFeedbackReport[];
  mentorFeedbacks: MentorFeedback[];
  messages?: MteMessage[];
  currentUser?: {
    uid: string;
    fullName: string;
    role: UserRole;
  };
  onRefreshMessages?: () => Promise<void>;
  canRegenerateAi: boolean;
  onRegenerateAi?: (reason: string) => Promise<void>;
  onClose: () => void;
}

export const ReportViewModal: React.FC<ReportViewModalProps> = ({
  submission,
  aiReports,
  mentorFeedbacks,
  messages = [],
  currentUser,
  onRefreshMessages,
  canRegenerateAi,
  onRegenerateAi,
  onClose,
}) => {
  const sortedAi = [...aiReports].sort((a, b) => b.version - a.version);
  const sortedMentor = [...mentorFeedbacks].sort((a, b) => b.version - a.version);

  const [selectedAiId, setSelectedAiId] = useState(sortedAi[0]?.id || '');
  const [selectedMentorId, setSelectedMentorId] = useState(sortedMentor[0]?.id || '');
  const [activeTab, setActiveTab] = useState<'ai' | 'mentor' | 'mte' | 'qa'>('ai');
  const [regenerating, setRegenerating] = useState(false);

  const [msgText, setMsgText] = useState('');
  const [msgError, setMsgError] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const currentAi = sortedAi.find((r) => r.id === selectedAiId) || sortedAi[0];
  const currentMentor = sortedMentor.find((m) => m.id === selectedMentorId) || sortedMentor[0];

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setMsgError('');
    const parsed = mteMessageSchema.safeParse({ message: msgText });
    if (!parsed.success) {
      setMsgError(parsed.error.issues[0]?.message || 'Enter a message.');
      return;
    }
    setSendingMsg(true);
    try {
      await postMteMessage({
        submission,
        authorId: currentUser.uid,
        authorName: currentUser.fullName,
        authorRole: currentUser.role,
        message: parsed.data.message,
      });
      setMsgText('');
      if (onRefreshMessages) {
        await onRefreshMessages();
      }
    } catch (err) {
      setMsgError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm overflow-y-auto p-4 md:p-8">
      <div className="print-container max-w-5xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Header Bar */}
        <div className="no-print px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {submission.studentName} · {submission.monthLabel} · {submission.academicYear} ·{' '}
              {formatSubmissionStatus(submission.status)}
            </p>
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Monthly Thinking Exercise Report
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportSubmissionToExcel({
                  submission,
                  aiReports,
                  mentorFeedbacks,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 border border-[#0F5C4D]/30 dark:border-teal-700 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/30 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report view"
              className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="no-print px-6 py-3 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'ai'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Growth Report
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mentor')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'mentor'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Mentor Feedback ({sortedMentor.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mte')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'mte'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Your Answers
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('qa')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'qa'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Questions &amp; Replies ({messages.length})
            </button>
          </div>

          {activeTab === 'ai' && sortedAi.length > 0 && currentUser?.role !== 'student' && (
            <div className="flex items-center gap-3">
              <label className="text-xs text-slate-500 dark:text-slate-400">Report Version</label>
              <select
                value={currentAi?.id || ''}
                onChange={(e) => setSelectedAiId(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {sortedAi.map((r) => (
                  <option key={r.id} value={r.id}>
                    Version {r.version}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === 'mentor' && sortedMentor.length > 0 && (
            <div className="flex items-center gap-3">
              <label className="text-xs text-slate-500 dark:text-slate-400">Review Version</label>
              <select
                value={currentMentor?.id || ''}
                onChange={(e) => setSelectedMentorId(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {sortedMentor.map((m) => (
                  <option key={m.id} value={m.id}>
                    Version {m.version} · {m.mentorName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-6 md:p-10 space-y-8">
          {/* Print Header */}
          <div className="hidden print:block pb-4 border-b border-slate-300">
            <h1 className="font-display text-2xl font-bold">
              Guruji Education Foundation — Monthly Thinking Exercise Report
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Student: {submission.studentName} · Period: {submission.monthLabel} ({submission.academicYear})
            </p>
          </div>

          {activeTab === 'ai' && (
            <div className="space-y-8">
              {!currentAi ? (
                <div className="py-12 text-center space-y-4">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Preparing your Holistic Growth Report for {submission.monthLabel}.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Status: {submission.status === 'ai_failed' ? 'Analyzing Holistic Growth' : formatSubmissionStatus(submission.status)}
                  </p>
                  {canRegenerateAi && onRegenerateAi && (
                    <div>
                      <button
                        type="button"
                        disabled={regenerating}
                        onClick={async () => {
                          setRegenerating(true);
                          try {
                            await onRegenerateAi('Generate holistic NLP growth report');
                          } finally {
                            setRegenerating(false);
                          }
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                        {regenerating ? 'Preparing Report...' : 'Generate Report Now'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {(() => {
                    const essayEval = currentAi.structuredAnalysis.essayEvaluation;
                    const currentEssayId =
                      essayEval.essayId ||
                      generateUniqueEssayId({
                        submissionId: submission.id,
                        studentId: submission.studentId,
                        academicYear: submission.academicYear,
                        month: submission.month,
                        existingEssayId: submission.essay.essayId,
                      });
                    const prevEssayId = essayEval.previousEssayId || null;
                    const delta = essayEval.scoreDeltaFromPrevious;
                    const understoodPoints = filterStudentFacingPoints(
                      splitIntoNumberedPoints(
                        essayEval.understoodMteMessage ||
                          currentAi.narrativeReport.overallGrowthReflection
                      )
                    );
                    const multiDiffPoints = filterStudentFacingPoints(
                      essayEval.howDifferentFromAllPrevious || []
                    );
                    const comparisonPoints = filterStudentFacingPoints(
                      splitIntoNumberedPoints(
                        essayEval.comparisonSummary ||
                          currentAi.narrativeReport.comparisonWithPreviousMte
                      )
                    );
                    const allEssayDiffPoints =
                      multiDiffPoints.length > 0 ? multiDiffPoints : comparisonPoints;
                    const essayTimeline = essayEval.essayJourneyTimeline || [];
                    const essayArea =
                      currentAi.structuredAnalysis.improvementAreas.find((a) =>
                        a.areaTitle.toLowerCase().includes('essay')
                      ) || currentAi.structuredAnalysis.improvementAreas[0];
                    const suggestionSteps = filterStudentFacingPoints(
                      extractPlainSuggestionSteps(
                        essayArea?.howToImprove || essayArea?.practicalAction
                      )
                    );
                    const isStudentViewer = !currentUser || currentUser.role === 'student';

                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {submission.monthLabel}
                            </span>
                            {essayEval.essaySuperpower && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-amber-700 dark:text-amber-300">
                                  {essayEval.essaySuperpower}
                                </span>
                              </>
                            )}
                            {!isStudentViewer && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono font-semibold text-[#0F5C4D] dark:text-teal-400">
                                  Essay ID: {currentEssayId}
                                </span>
                              </>
                            )}
                          </div>
                          {canRegenerateAi && onRegenerateAi && (
                            <button
                              type="button"
                              disabled={regenerating}
                              onClick={async () => {
                                setRegenerating(true);
                                try {
                                  await onRegenerateAi('Updated essay comparison');
                                } finally {
                                  setRegenerating(false);
                                }
                              }}
                              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F5C4D] dark:text-teal-400 border border-[#0F5C4D]/30 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/30 disabled:opacity-60 cursor-pointer"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                              {regenerating ? 'Updating...' : 'Refresh Result'}
                            </button>
                          )}
                        </div>

                        {/* 1. What We Understood From Your MTE */}
                        <section className="p-6 bg-slate-50/70 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                            What You Shared in Your MTE
                          </h3>
                          {essayEval.bestMomentQuote && (
                            <div className="border-l-2 border-amber-500/70 pl-4 py-0.5 space-y-1">
                              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                Brightest Line in Your Essay
                              </p>
                              <p className="text-sm italic text-slate-800 dark:text-slate-100 leading-relaxed">
                                &ldquo;{essayEval.bestMomentQuote}&rdquo;
                              </p>
                            </div>
                          )}
                          <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                            {understoodPoints.map((point, idx) => (
                              <li key={idx} className="flex items-start gap-2.5">
                                <span className="font-mono text-xs font-semibold text-[#0F5C4D] dark:text-teal-400 pt-0.5 shrink-0">
                                  {idx + 1}.
                                </span>
                                <span>{point}</span>
                              </li>
                            ))}
                          </ol>
                        </section>

                        {/* 2. Essay Journey & Comparison Across All Previous Essays */}
                        <section className="p-6 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                              {essayTimeline.length >= 2
                                ? `How This Essay Differs Across All ${essayTimeline.length} Essays`
                                : prevEssayId
                                ? 'Essay Comparison'
                                : 'Your Essay Highlights'}
                            </h3>
                            <span className="font-mono text-sm font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                              Score: {essayEval.overallEssayScore} / 10
                              {typeof delta === 'number' && (
                                <span className={delta >= 0 ? 'text-emerald-600 dark:text-emerald-400 ml-2' : 'text-amber-600 dark:text-amber-400 ml-2'}>
                                  ({delta > 0 ? `+${delta}` : delta})
                                </span>
                              )}
                            </span>
                          </div>

                          {essayTimeline.length >= 2 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {essayTimeline.map((item, idx) => (
                                <div
                                  key={`${item.monthLabel}-${idx}`}
                                  className={`p-3.5 rounded-lg border space-y-1 ${
                                    item.isCurrent
                                      ? 'bg-teal-50/40 dark:bg-teal-950/20 border-[#0F5C4D]/40 dark:border-teal-800'
                                      : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800'
                                  }`}
                                >
                                  <div className="flex items-baseline justify-between gap-2 text-xs">
                                    <span className={item.isCurrent ? 'font-semibold text-[#0F5C4D] dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'}>
                                      Essay {idx + 1} · {item.monthLabel}
                                    </span>
                                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                      {item.score}/10
                                    </span>
                                  </div>
                                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                                    {item.topic}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {item.wordCount} words{item.isCurrent ? ' · Latest' : ''}
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className={`grid grid-cols-1 ${prevEssayId ? 'md:grid-cols-2' : ''} gap-4`}>
                              {prevEssayId && (
                                <div className="p-4 bg-slate-50/60 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1">
                                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    Previous Essay
                                  </p>
                                  {!isStudentViewer && (
                                    <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                      {prevEssayId}
                                    </p>
                                  )}
                                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                                    {essayEval.previousEssayTopic || 'Previous Essay'}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {essayEval.previousEssayMonthLabel} ·{' '}
                                    {essayEval.previousEssayScore !== null && essayEval.previousEssayScore !== undefined
                                      ? `${essayEval.previousEssayScore}/10`
                                      : 'Submitted'}{' '}
                                    · {essayEval.previousEssayWordCount ?? 0} words
                                  </p>
                                </div>
                              )}

                              <div className="p-4 bg-teal-50/40 dark:bg-teal-950/20 border border-[#0F5C4D]/30 dark:border-teal-800 rounded-lg space-y-1">
                                <p className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400">
                                  Current Essay
                                </p>
                                {!isStudentViewer && (
                                  <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {currentEssayId}
                                  </p>
                                )}
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {submission.essay.topic || 'Monthly Essay'}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                  {submission.monthLabel} · {essayEval.overallEssayScore}/10 · {submission.essay.wordCount} words
                                </p>
                              </div>
                            </div>
                          )}

                          {allEssayDiffPoints.length === 1 && (
                            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                              {allEssayDiffPoints[0]}
                            </p>
                          )}
                          {allEssayDiffPoints.length > 1 && (
                            <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                              {allEssayDiffPoints.map((point, idx) => (
                                <li key={idx} className="flex items-start gap-2.5">
                                  <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 pt-0.5 shrink-0">
                                    {idx + 1}.
                                  </span>
                                  <span>{point}</span>
                                </li>
                              ))}
                            </ol>
                          )}
                        </section>

                        {/* 3. Joyful, Easy Essay Suggestions */}
                        {suggestionSteps.length > 0 && (
                          <section className="p-6 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3.5">
                            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                              Easy Ideas to Shine Even More
                            </h3>
                            <ol className="space-y-3 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                              {suggestionSteps.map((step, idx) => (
                                <li
                                  key={idx}
                                  className="flex items-start gap-3 border-l-2 border-[#0F5C4D]/40 dark:border-teal-500/40 pl-3.5"
                                >
                                  <span className="font-mono text-xs font-semibold text-[#0F5C4D] dark:text-teal-400 pt-0.5 shrink-0">
                                    {idx + 1}.
                                  </span>
                                  <span>{step}</span>
                                </li>
                              ))}
                            </ol>
                          </section>
                        )}

                        {/* 4. Backend Category Scores (visible to Mentors / Admins only) */}
                        {!isStudentViewer && (
                          <section className="space-y-3">
                            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                              Holistic Category Scores
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                              {[
                                {
                                  label: 'Essay',
                                  score: essayEval.overallEssayScore,
                                  status: prevEssayId && typeof delta === 'number'
                                    ? delta > 0
                                      ? `+${delta}`
                                      : delta === 0
                                      ? 'Steady'
                                      : String(delta)
                                    : 'First Essay',
                                },
                                ...[
                                  { label: 'Academic', cat: currentAi.structuredAnalysis.academicDevelopment },
                                  { label: 'Thinking', cat: currentAi.structuredAnalysis.intellectualDevelopment },
                                  { label: 'Communication', cat: currentAi.structuredAnalysis.communicationAndSocial },
                                  { label: 'Habits', cat: currentAi.structuredAnalysis.personalDevelopment },
                                  { label: 'Reading', cat: currentAi.structuredAnalysis.readingAndKnowledge },
                                ].map(({ label, cat }) => ({
                                  label,
                                  score: cat.scoreOutOf10,
                                  status: cat.verdict,
                                })),
                              ].map((item) => (
                                <div
                                  key={item.label}
                                  className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1"
                                >
                                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
                                  <p className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                    {item.score}/10
                                  </p>
                                  <p className="text-[11px] text-[#0F5C4D] dark:text-teal-400 truncate">
                                    {item.status}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </section>
                        )}
                      </>
                    );
                  })()}
                </>
              )}
            </div>
          )}

          {activeTab === 'mentor' && (
            <div className="space-y-6">
              {!currentMentor ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No published human mentor feedback is available for this MTE yet.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Once your assigned Guruji Education Foundation mentor completes and publishes their review, it will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-[#B4690E] dark:text-amber-400">
                        Independent Human Mentor Evaluation · Version {currentMentor.version}
                      </p>
                      <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        Reviewed by {currentMentor.mentorName}
                      </h3>
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      Overall Rating: {currentMentor.ratings.overall}/10
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {[
                      ['Academic', currentMentor.ratings.academic],
                      ['Intellectual', currentMentor.ratings.intellectual],
                      ['Communication', currentMentor.ratings.communication],
                      ['Habits', currentMentor.ratings.personalHabits],
                      ['Reading', currentMentor.ratings.reading],
                      ['Essay', currentMentor.ratings.essay],
                    ].map(([label, score]) => (
                      <div key={String(label)} className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                        <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                        <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                          {score}/10
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    <div>
                      <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Mentor Observations</h4>
                      <p className="whitespace-pre-line">{currentMentor.observations}</p>
                    </div>
                    {currentMentor.strengths && (
                      <div>
                        <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Strengths Identified</h4>
                        <p className="whitespace-pre-line">{currentMentor.strengths}</p>
                      </div>
                    )}
                    {currentMentor.improvementAreas && (
                      <div>
                        <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Areas to Strengthen</h4>
                        <p className="whitespace-pre-line">{currentMentor.improvementAreas}</p>
                      </div>
                    )}
                    {currentMentor.practicalActions && (
                      <div>
                        <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Recommended Practical Actions</h4>
                        <p className="whitespace-pre-line">{currentMentor.practicalActions}</p>
                      </div>
                    )}
                    {currentMentor.concludingMessage && (
                      <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
                        <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Concluding Message</h4>
                        <p className="whitespace-pre-line">{currentMentor.concludingMessage}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'mte' && (
            <div className="space-y-6 text-sm text-slate-700 dark:text-slate-300">
              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">1. Academic Progress / Vacation Plan</h4>
                {submission.academicProgress.subjects.map((s, i) => (
                  <p key={i}>
                    <strong>{s.subjectName || 'Subject'}:</strong> {s.selfAssessment}/10 — {s.justification}
                  </p>
                ))}
                <p><strong>Real Life Project:</strong> {submission.academicProgress.realLifeProjectTitle} — {submission.academicProgress.realLifeProjectProgress}</p>
                <p><strong>Extra English:</strong> {submission.academicProgress.extraEnglishActivities} {submission.academicProgress.extraEnglishReflection}</p>
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">2. Co and Extra Curricular Progress-Plan</h4>
                {submission.coCurricular.activities.map((a, i) => (
                  <p key={i}><strong>{a.activityName}</strong> ({a.category}): {a.participationAndProgress}</p>
                ))}
                <p>{submission.coCurricular.overallPlan}</p>
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">3. Financial Requirement for next 3 months</h4>
                <p>Earlier receipts / vouchers submitted date: {submission.financialRequirements.earlierReceiptsSubmittedDate || 'Not applicable'}</p>
                {submission.financialRequirements.hasRequirement ? (
                  submission.financialRequirements.entries.map((e, i) => (
                    <p key={i}>{e.monthWindow}: {e.purpose} — INR {e.amountInr} ({e.notes})</p>
                  ))
                ) : (
                  <p>No financial requirement requested for the next 3 months.</p>
                )}
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">4. Difficulties (Social, Family, etc.)</h4>
                {submission.difficulties.hasDifficultiesToShare ? (
                  <>
                    <p><strong>Social / Family:</strong> {submission.difficulties.socialOrFamilyDifficulties || 'None noted'}</p>
                    <p><strong>Academic / Other:</strong> {submission.difficulties.academicOrOtherDifficulties || 'None noted'}</p>
                    <p><strong>Support Requested:</strong> {submission.difficulties.supportRequired || 'None noted'}</p>
                  </>
                ) : (
                  <p>No personal difficulties reported this cycle.</p>
                )}
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">5. Results of the exams</h4>
                {submission.examResults.noExamsThisMonth ? (
                  <p>No examinations taken during this reporting period.</p>
                ) : (
                  submission.examResults.exams.map((ex, i) => (
                    <p key={i}><strong>{ex.examName}</strong> ({ex.examCategory}, {ex.examDate}): {ex.marksOrGrade} / {ex.maxMarksOrScale} — {ex.reflection}</p>
                  ))
                )}
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">6. Reading Books / Watching Videos</h4>
                {[...submission.readingRecords.ladderItems, ...submission.readingRecords.otherItems].map((r, i) => (
                  <p key={i}>
                    <strong>{r.title}</strong> ({r.mediaType} · {r.isLadder ? 'Ladder' : 'Other'} · {r.ladderStatus}): {r.reviewSummary}
                  </p>
                ))}
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">7. Exercise, eat and sleep habits</h4>
                <p><strong>Exercise ({submission.habits.exerciseDaysPerWeek} days/wk):</strong> {submission.habits.exerciseRoutine}</p>
                <p><strong>Sleep ({submission.habits.averageSleepHours} hrs/night):</strong> {submission.habits.sleepSchedule}</p>
                <p><strong>Eat:</strong> {submission.habits.eatHabits}</p>
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">8. New friends or acquaintances made and what you learnt from them</h4>
                {submission.socialLearning.connections.map((c, i) => (
                  <p key={i}><strong>{c.personNameOrInitials}</strong> ({c.context}): {c.whatYouLearnt}</p>
                ))}
              </section>

              <section className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  9. Essay: {submission.essay.topic} ({submission.essay.wordCount} words)
                </h4>
                <p className="text-xs text-slate-500">Referenced Books/Videos: {submission.essay.booksReferenced}</p>
                <p className="whitespace-pre-line leading-7">{submission.essay.content}</p>
              </section>

              <section className="space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">10. Action Plan for the coming month</h4>
                {submission.actionPlan.comingMonthGoals.map((g, i) => (
                  <p key={i}>
                    <strong>{g.goalTitle}</strong> ({g.category}, status: {g.status.replace('_', ' ')}, target {g.targetDate}): {g.measurableStep}
                  </p>
                ))}
              </section>
            </div>
          )}

          {activeTab === 'qa' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Mentor–Scholar Q&amp;A Thread ({submission.monthLabel})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ask follow-up questions or clarify feedback directly inside this month&apos;s MTE record.
                </p>
              </div>

              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <div className="p-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-center text-xs text-slate-500 dark:text-slate-400">
                    No messages on this MTE yet. Start a discussion below.
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-4 rounded-lg border space-y-1 ${
                        m.authorId === currentUser?.uid
                          ? 'border-[#0F5C4D]/30 bg-teal-50/40 dark:bg-teal-950/20 dark:border-teal-800'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {m.authorName}
                        </span>
                        <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                          {m.authorRole.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                        {m.message}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {currentUser && (
                <form onSubmit={handleSendMessage} className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {msgError && <p className="text-xs text-red-600 dark:text-red-400">{msgError}</p>}
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <textarea
                      rows={2}
                      value={msgText}
                      onChange={(e) => setMsgText(e.target.value)}
                      placeholder="Write a question or follow-up note about this month's MTE..."
                      className="flex-1 px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={sendingMsg}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer self-end sm:self-stretch"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingMsg ? 'Sending...' : 'Send Note'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
