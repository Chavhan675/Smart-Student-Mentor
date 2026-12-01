import * as XLSX from 'xlsx';
import { formatSubmissionStatus } from './mte-utils.ts';
import type { AiFeedbackReport, MentorFeedback, MteSubmission } from '../types/mte.ts';

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet';
}

export function exportSubmissionToExcel(params: {
  submission: MteSubmission;
  aiReports: AiFeedbackReport[];
  mentorFeedbacks: MentorFeedback[];
}): void {
  const { submission, aiReports, mentorFeedbacks } = params;
  const latestAi = [...aiReports].sort((a, b) => b.version - a.version)[0];
  const latestMentor = [...mentorFeedbacks].sort((a, b) => b.version - a.version)[0];

  const wb = XLSX.utils.book_new();

  // Sheet 1: Overview & Holistic Scores
  const overviewRows: Array<Array<string | number>> = [
    ['Guruji Education Foundation — Official Monthly Thinking Exercise (MTE) Record'],
    ['Submission ID', submission.id],
    ['Scholar Name', submission.studentName],
    ['Period', `${submission.monthLabel} (${submission.academicYear})`],
    ['Cycle Status', formatSubmissionStatus(submission.status)],
    ['Submitted At', submission.submittedAt || 'Draft'],
    ['Completed Sections', submission.completedSections.join(', ')],
    ['XP Earned', submission.xpEarned],
    [],
    ['Holistic Scores (Out of 10)', 'Built-In Mentor Engine', 'Human Mentor Rating'],
    [
      'Academic Development',
      latestAi?.structuredAnalysis.academicDevelopment.scoreOutOf10 ?? '—',
      latestMentor?.ratings.academic ?? '—',
    ],
    [
      'Intellectual Development',
      latestAi?.structuredAnalysis.intellectualDevelopment.scoreOutOf10 ?? '—',
      latestMentor?.ratings.intellectual ?? '—',
    ],
    [
      'Communication & Social',
      latestAi?.structuredAnalysis.communicationAndSocial.scoreOutOf10 ?? '—',
      latestMentor?.ratings.communication ?? '—',
    ],
    [
      'Personal Habits & Discipline',
      latestAi?.structuredAnalysis.personalDevelopment.scoreOutOf10 ?? '—',
      latestMentor?.ratings.personalHabits ?? '—',
    ],
    [
      'Reading & Knowledge',
      latestAi?.structuredAnalysis.readingAndKnowledge.scoreOutOf10 ?? '—',
      latestMentor?.ratings.reading ?? '—',
    ],
    [
      'Monthly Essay',
      latestAi?.structuredAnalysis.essayEvaluation.overallEssayScore ?? '—',
      latestMentor?.ratings.essay ?? '—',
    ],
    ['Overall Mentor Rating', '—', latestMentor?.ratings.overall ?? '—'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(overviewRows), sanitizeSheetName('1_Overview'));

  // Sheet 2: Sections 1-2 & 5 (Academic, Co-Curricular, Exams)
  const academicRows: Array<Array<string | number>> = [
    ['Section 1: Academic Progress / Vacation Plan'],
    ['Subject Name', 'Self Assessment (1-10)', 'Justification'],
    ...submission.academicProgress.subjects.map((s) => [s.subjectName, s.selfAssessment, s.justification]),
    [],
    ['Real Life Project Title', submission.academicProgress.realLifeProjectTitle],
    ['Real Life Project Progress', submission.academicProgress.realLifeProjectProgress],
    ['Extra English Activities', submission.academicProgress.extraEnglishActivities],
    ['Extra English Reflection', submission.academicProgress.extraEnglishReflection],
    ['Vacation / Study Plan Notes', submission.academicProgress.vacationOrStudyPlanNotes],
    [],
    ['Section 2: Co & Extra Curricular Progress-Plan'],
    ['Activity Name', 'Category', 'Participation & Progress'],
    ...submission.coCurricular.activities.map((a) => [a.activityName, a.category, a.participationAndProgress]),
    ['Overall Plan', submission.coCurricular.overallPlan],
    [],
    ['Section 5: Results of the Exams'],
    ['No Exams This Month', submission.examResults.noExamsThisMonth ? 'Yes' : 'No'],
    ['Exam Name', 'Category', 'Date', 'Marks / Grade', 'Max Marks / Scale', 'Reflection'],
    ...submission.examResults.exams.map((ex) => [
      ex.examName,
      ex.examCategory,
      ex.examDate,
      ex.marksOrGrade,
      ex.maxMarksOrScale,
      ex.reflection,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(academicRows), sanitizeSheetName('2_Academic_Exams'));

  // Sheet 3: Sections 3 & 4 (Financial & Difficulties Support)
  const supportRows: Array<Array<string | number>> = [
    ['Section 3: Financial Requirement for Next 3 Months'],
    ['Has Financial Requirement', submission.financialRequirements.hasRequirement ? 'Yes' : 'No'],
    ['Earlier Receipts Submitted Date', submission.financialRequirements.earlierReceiptsSubmittedDate || 'N/A'],
    ['Voucher Remarks', submission.financialRequirements.voucherRemarks || ''],
    ['Financial Support Status', submission.supportStatus?.financialStatus || (submission.financialRequirements.hasRequirement ? 'submitted' : 'not_applicable')],
    ['Month Window', 'Purpose', 'Amount (INR)', 'Notes'],
    ...submission.financialRequirements.entries.map((e) => [e.monthWindow, e.purpose, e.amountInr, e.notes]),
    [],
    ['Section 4: Difficulties (Social, Family, Academic)'],
    ['Has Difficulties to Share', submission.difficulties.hasDifficultiesToShare ? 'Yes' : 'No'],
    ['Difficulty Support Status', submission.supportStatus?.difficultyStatus || (submission.difficulties.hasDifficultiesToShare ? 'submitted' : 'not_applicable')],
    ['Social / Family Difficulties', submission.difficulties.socialOrFamilyDifficulties || 'None'],
    ['Academic / Other Difficulties', submission.difficulties.academicOrOtherDifficulties || 'None'],
    ['Support Required', submission.difficulties.supportRequired || 'None'],
    ['Foundation Admin Support Note', submission.supportStatus?.adminNote || ''],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(supportRows), sanitizeSheetName('3_Support_Needs'));

  // Sheet 4: Sections 6-10 (Reading, Habits, Social, Essay, Action Plan)
  const growthRows: Array<Array<string | number>> = [
    ['Section 6: Reading Books / Watching Videos'],
    ['Type', 'Title', 'Media', 'Status', 'Review Summary'],
    ...submission.readingRecords.ladderItems.map((r) => ['Ladder', r.title, r.mediaType, r.ladderStatus, r.reviewSummary]),
    ...submission.readingRecords.otherItems.map((r) => ['Other', r.title, r.mediaType, r.ladderStatus, r.reviewSummary]),
    [],
    ['Section 7: Exercise, Eat & Sleep Habits'],
    ['Exercise Routine', submission.habits.exerciseRoutine, 'Days/Week', submission.habits.exerciseDaysPerWeek],
    ['Sleep Schedule', submission.habits.sleepSchedule, 'Avg Hours', submission.habits.averageSleepHours],
    ['Eat Habits', submission.habits.eatHabits],
    ['Overall Reflection', submission.habits.overallHabitReflection],
    [],
    ['Section 8: New Friends / Acquaintances & What You Learnt'],
    ['Person', 'Context', 'What You Learnt'],
    ...submission.socialLearning.connections.map((c) => [c.personNameOrInitials, c.context, c.whatYouLearnt]),
    [],
    ['Section 9: Monthly Essay'],
    ['Topic', submission.essay.topic],
    ['Books / Videos Referenced', submission.essay.booksReferenced],
    ['Word Count', submission.essay.wordCount],
    ['Written in Own Words', submission.essay.writtenInOwnWords ? 'Yes' : 'No'],
    ['Essay Content', submission.essay.content],
    [],
    ['Section 10: Action Plan'],
    ['Previous Goal', 'Completion Status', 'Reflection'],
    ...submission.actionPlan.previousMonthGoalsReview.map((p) => [p.previousGoal, p.completionStatus, p.reflection]),
    ['Coming Month Goal', 'Category', 'Measurable Step', 'Target Date', 'Progress Status'],
    ...submission.actionPlan.comingMonthGoals.map((g) => [g.goalTitle, g.category, g.measurableStep, g.targetDate, g.status]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(growthRows), sanitizeSheetName('4_Reading_Essay_Plan'));

  // Sheet 5: Section 11 & Narrative Report
  const feedbackRows: Array<Array<string | number>> = [
    ['Section 11: Human Mentor Evaluation'],
    ['Mentor Name', latestMentor?.mentorName || 'Pending'],
    ['Review Status', latestMentor?.reviewStatus || 'Pending'],
    ['Observations', latestMentor?.observations || 'Pending'],
    ['Strengths', latestMentor?.strengths || ''],
    ['Improvement Areas', latestMentor?.improvementAreas || ''],
    ['Practical Actions', latestMentor?.practicalActions || ''],
    ['Concluding Message', latestMentor?.concludingMessage || ''],
    [],
    ['Holistic Growth Narrative Report'],
    ['Overall Summary', latestAi?.structuredAnalysis.overallSummary || 'Not generated'],
    ['Academic Development', latestAi?.narrativeReport.academicDevelopment || ''],
    ['Monthly Essay Evaluation', latestAi?.narrativeReport.monthlyEssayEvaluation || ''],
    ['Comparison With Previous MTE', latestAi?.narrativeReport.comparisonWithPreviousMte || ''],
    ['Next Month Growth Mission', latestAi?.narrativeReport.nextMonthsGrowthMission || ''],
    ['Final Mentor Note', latestAi?.narrativeReport.finalMessageFromAiMentor || ''],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(feedbackRows), sanitizeSheetName('5_Feedback_Report'));

  const safeStudent = submission.studentName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeMonth = submission.monthLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `Guruji_MTE_${safeStudent}_${safeMonth}.xlsx`);
}

export function exportBatchSubmissionsToExcel(params: {
  submissions: MteSubmission[];
  aiReports: AiFeedbackReport[];
  mentorFeedbacks: MentorFeedback[];
}): void {
  const { submissions, aiReports, mentorFeedbacks } = params;
  const wb = XLSX.utils.book_new();

  const summaryRows = submissions.map((s) => {
    const ai = [...aiReports].filter((r) => r.submissionId === s.id).sort((a, b) => b.version - a.version)[0];
    const mf = [...mentorFeedbacks].filter((f) => f.submissionId === s.id && f.published).sort((a, b) => b.version - a.version)[0];
    const totalFinancialInr = s.financialRequirements.hasRequirement
      ? s.financialRequirements.entries.reduce((sum, e) => sum + (Number(e.amountInr) || 0), 0)
      : 0;
    return {
      'Submission ID': s.id,
      'Student Name': s.studentName,
      'Academic Year': s.academicYear,
      'Month': s.monthLabel,
      'Cycle Status': formatSubmissionStatus(s.status),
      'Academic Score': ai?.structuredAnalysis.academicDevelopment.scoreOutOf10 ?? '',
      'Intellectual Score': ai?.structuredAnalysis.intellectualDevelopment.scoreOutOf10 ?? '',
      'Essay Score': ai?.structuredAnalysis.essayEvaluation.overallEssayScore ?? '',
      'Essay Word Count': s.essay.wordCount || 0,
      'Mentor Overall': mf?.ratings.overall ?? '',
      'Financial Request (INR)': totalFinancialInr,
      'Financial Status': s.supportStatus?.financialStatus || (s.financialRequirements.hasRequirement ? 'submitted' : 'not_applicable'),
      'Difficulties Shared': s.difficulties.hasDifficultiesToShare ? 'Yes' : 'No',
      'Difficulty Status': s.supportStatus?.difficultyStatus || (s.difficulties.hasDifficultiesToShare ? 'submitted' : 'not_applicable'),
      'Action Goals': s.actionPlan.comingMonthGoals.map((g) => `${g.goalTitle} (${g.status})`).join('; '),
    };
  });

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), sanitizeSheetName('MTE_Batch_Summary'));

  const financialQueueRows = submissions
    .filter((s) => s.financialRequirements.hasRequirement || s.difficulties.hasDifficultiesToShare)
    .map((s) => ({
      'Student Name': s.studentName,
      'Month': s.monthLabel,
      'Financial Request (INR)': s.financialRequirements.hasRequirement
        ? s.financialRequirements.entries.reduce((sum, e) => sum + (Number(e.amountInr) || 0), 0)
        : 0,
      'Financial Details': s.financialRequirements.entries.filter((e) => e.purpose).map((e) => `${e.monthWindow}: ${e.purpose} (INR ${e.amountInr})`).join(' | '),
      'Financial Status': s.supportStatus?.financialStatus || (s.financialRequirements.hasRequirement ? 'submitted' : 'not_applicable'),
      'Difficulties Shared': s.difficulties.hasDifficultiesToShare ? 'Yes' : 'No',
      'Support Needed': s.difficulties.supportRequired || '',
      'Difficulty Status': s.supportStatus?.difficultyStatus || (s.difficulties.hasDifficultiesToShare ? 'submitted' : 'not_applicable'),
      'Admin Note': s.supportStatus?.adminNote || '',
    }));

  if (financialQueueRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(financialQueueRows), sanitizeSheetName('Support_Requests'));
  }

  XLSX.writeFile(wb, `Guruji_MTE_Official_Export_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
