import React, { useState } from 'react';
import { FileSpreadsheet, MessageSquare, Printer, RefreshCw, Send, X } from 'lucide-react';
import { exportSubmissionToExcel } from '../lib/excel-export.ts';
import { formatSubmissionStatus } from '../lib/mte-utils.ts';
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

const NARRATIVE_SECTION_LABELS: Array<{
  key: keyof AiFeedbackReport['narrativeReport'];
  title: string;
}> = [
  { key: 'studentAndPeriodDetails', title: '1. Student & Reporting-Period Details' },
  { key: 'overallGrowthReflection', title: '2. Overall Growth Reflection' },
  { key: 'monthlyEssayEvaluation', title: '3. Monthly Essay Evaluation' },
  { key: 'personalizedRecommendations', title: '4. Essay Suggestions' },
  { key: 'academicDevelopment', title: '5. Academic Development' },
  { key: 'intellectualAndThinkingDevelopment', title: '6. Intellectual & Thinking Development' },
  { key: 'coCurricularAndSocialDevelopment', title: '7. Co-curricular & Social Development' },
  { key: 'readingAndKnowledgeDevelopment', title: '8. Reading & Knowledge Development' },
  { key: 'personalHabitsAndSelfDiscipline', title: '9. Personal Habits & Self-discipline' },
  { key: 'comparisonWithPreviousMte', title: '10. Comparison With Previous MTE' },
  { key: 'strengthsIdentified', title: '11. Strengths Identified' },
  { key: 'areasWhereYouCanImprove', title: '12. Areas Where You Can Improve' },
  { key: 'uncompletedPreviousGoals', title: '13. Uncompleted Previous Goals' },
  { key: 'nextMonthsGrowthMission', title: "14. Next Month's Growth Mission" },
  { key: 'finalMessageFromAiMentor', title: '15. Final Message From Your Mentor' },
];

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
  const [regenReason, setRegenReason] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState('');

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
              Full Report &amp; Growth ({sortedAi.length})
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
              Submitted MTE (11 Sections)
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
              Mentor Q&amp;A ({messages.length})
            </button>
          </div>

          {activeTab === 'ai' && sortedAi.length > 0 && (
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
              Scholar: {submission.studentName} · Period: {submission.monthLabel} ({submission.academicYear}) · Submission ID: {submission.id}
            </p>
          </div>

          {activeTab === 'ai' && (
            <div className="space-y-8">
              {!currentAi ? (
                <div className="py-12 text-center space-y-4">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No Holistic Growth Report has been generated for this submission yet.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Status: {formatSubmissionStatus(submission.status)}{' '}
                    {submission.aiJobError ? `· ${submission.aiJobError}` : ''}
                  </p>
                  {regenError && (
                    <div className="max-w-md mx-auto p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                      {regenError}
                    </div>
                  )}
                  {canRegenerateAi && onRegenerateAi && (
                    <div>
                      <button
                        type="button"
                        disabled={regenerating}
                        onClick={async () => {
                          setRegenError('');
                          setRegenerating(true);
                          try {
                            await onRegenerateAi('Generate holistic NLP growth report');
                          } catch (err) {
                            setRegenError(err instanceof Error ? err.message : 'Generation failed');
                          } finally {
                            setRegenerating(false);
                          }
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                        {regenerating ? 'Analyzing MTE & Essay...' : 'Generate Growth Report Now'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Growth Report · Version {currentAi.version}
                    </div>
                    {canRegenerateAi && onRegenerateAi && (
                      <div className="no-print flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={regenReason}
                          onChange={(e) => setRegenReason(e.target.value)}
                          placeholder="Optional regeneration focus..."
                          className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={async () => {
                            setRegenError('');
                            setRegenerating(true);
                            try {
                              await onRegenerateAi(regenReason || 'Requested updated detailed evaluation');
                              setRegenReason('');
                            } catch (err) {
                              setRegenError(err instanceof Error ? err.message : 'Regeneration failed');
                            } finally {
                              setRegenerating(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                          {regenerating ? 'Regenerating...' : 'Regenerate New Version'}
                        </button>
                      </div>
                    )}
                  </div>

                  {regenError && (
                    <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                      {regenError}
                    </div>
                  )}

                  {/* Essay-Only Evaluation & Suggestion */}
                  <section className="p-6 md:p-8 bg-slate-50/70 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-xl space-y-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                      <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                        Essay Evaluation &amp; Suggestion
                      </h3>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                        {currentAi.structuredAnalysis.essayEvaluation.overallEssayScore} / 10
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-7">
                      {currentAi.structuredAnalysis.essayEvaluation.detailedEvaluation}
                    </p>

                    {(() => {
                      const essayArea =
                        currentAi.structuredAnalysis.improvementAreas.find((a) =>
                          a.areaTitle.toLowerCase().includes('essay')
                        ) || currentAi.structuredAnalysis.improvementAreas[0];
                      const essayRec =
                        currentAi.structuredAnalysis.specificRecommendations.find((r) =>
                          /essay/i.test(r)
                        ) || currentAi.structuredAnalysis.specificRecommendations[0];

                      return (
                        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                          <h4 className="text-sm font-semibold text-[#0F5C4D] dark:text-teal-400">
                            Essay Suggestion
                          </h4>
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
                      );
                    })()}
                  </section>

                  {/* Category Evidence & Historical Comparison Grid (Essay Rubric First) */}
                  <div className="space-y-4">
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                      Category Growth Summary
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Essay Rubric Card First */}
                      <div className="p-5 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            01. Monthly Essay
                          </h4>
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                            {currentAi.structuredAnalysis.essayEvaluation.overallEssayScore}/10
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 pt-1">
                          <span>Relevance: {currentAi.structuredAnalysis.essayEvaluation.topicRelevance}/10</span>
                          <span>Clarity: {currentAi.structuredAnalysis.essayEvaluation.clarity}/10</span>
                          <span>Structure: {currentAi.structuredAnalysis.essayEvaluation.logicalStructure}/10</span>
                          <span>Depth: {currentAi.structuredAnalysis.essayEvaluation.depthOfThought}/10</span>
                          <span>Reasoning: {currentAi.structuredAnalysis.essayEvaluation.criticalReasoning}/10</span>
                          <span>Real-Life Link: {currentAi.structuredAnalysis.essayEvaluation.realLifeConnections}/10</span>
                          <span>Conclusion: {currentAi.structuredAnalysis.essayEvaluation.conclusionQuality}/10</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                          {currentAi.structuredAnalysis.essayEvaluation.bookLearningIntegration}
                        </p>
                      </div>

                      {[
                        currentAi.structuredAnalysis.academicDevelopment,
                        currentAi.structuredAnalysis.intellectualDevelopment,
                        currentAi.structuredAnalysis.communicationAndSocial,
                        currentAi.structuredAnalysis.personalDevelopment,
                        currentAi.structuredAnalysis.readingAndKnowledge,
                      ].map((cat) => (
                        <div
                          key={cat.category}
                          className="p-5 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {cat.category}
                            </h4>
                            <span className="font-mono text-xs font-semibold tabular-nums text-[#0F5C4D] dark:text-teal-400">
                              {cat.scoreOutOf10}/10 · {cat.verdict}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {cat.summary}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <strong className="text-slate-700 dark:text-slate-200">Current Evidence:</strong>{' '}
                            {cat.evidenceFromCurrentMte}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <strong className="text-slate-700 dark:text-slate-200">Historical Context:</strong>{' '}
                            {cat.historicalComparisonNote}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Essay-Only Improvement Breakdown */}
                  <div className="space-y-4">
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                      How to Improve Your Essay
                    </h3>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                      {currentAi.structuredAnalysis.improvementAreas
                        .filter((area, idx) => idx === 0 || area.areaTitle.toLowerCase().includes('essay'))
                        .slice(0, 1)
                        .map((area, idx) => (
                        <div key={idx} className="p-5 md:p-6 space-y-3 text-sm">
                          <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                            {area.areaTitle}
                          </h4>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            <p><strong className="text-slate-800 dark:text-slate-200">What you wrote:</strong> {area.whatStudentIsDoing}</p>
                            <p><strong className="text-slate-800 dark:text-slate-200">What to focus on:</strong> {area.whatNeedsImprovement}</p>
                            <p><strong className="text-slate-800 dark:text-slate-200">Why it helps you:</strong> {area.whyItMatters}</p>
                            <p><strong className="text-slate-800 dark:text-slate-200">Strategy to improve:</strong> {area.howToImprove.replace(/^Strategy:\s*/i, '')}</p>
                            <p><strong className="text-slate-800 dark:text-slate-200">This week&apos;s step:</strong> {area.practicalAction}</p>
                            <p><strong className="text-slate-800 dark:text-slate-200">How you&apos;ll see progress:</strong> {area.howSuccessMeasured}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Full 15-Section Connected Narrative Report */}
                  <div className="space-y-6 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                      Full 15-Section Report
                    </h3>
                    <div className="space-y-6">
                      {NARRATIVE_SECTION_LABELS.map((sec) => {
                        const essayArea =
                          currentAi.structuredAnalysis.improvementAreas.find((a) =>
                            a.areaTitle.toLowerCase().includes('essay')
                          ) || currentAi.structuredAnalysis.improvementAreas[0];
                        const essayRec =
                          currentAi.structuredAnalysis.specificRecommendations.find((r) =>
                            /essay/i.test(r)
                          ) || currentAi.structuredAnalysis.specificRecommendations[0];
                        const text =
                          sec.key === 'personalizedRecommendations' && essayRec
                            ? `1. ${essayRec}`
                            : sec.key === 'areasWhereYouCanImprove' && essayArea
                            ? `${essayArea.areaTitle}: Right now, ${essayArea.whatStudentIsDoing} Where to focus next: ${essayArea.whatNeedsImprovement} (${essayArea.whyItMatters}) ${essayArea.howToImprove} Practical step: ${essayArea.practicalAction} How you will know it worked: ${essayArea.howSuccessMeasured}`
                            : currentAi.narrativeReport[sec.key];

                        return (
                          <article key={sec.key} className="space-y-1.5">
                            <h4 className="text-sm font-semibold text-[#0F5C4D] dark:text-teal-400">
                              {sec.title}
                            </h4>
                            <p className="text-sm text-slate-700 dark:text-slate-300 leading-7 whitespace-pre-line">
                              {text}
                            </p>
                          </article>
                        );
                      })}
                    </div>
                  </div>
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
