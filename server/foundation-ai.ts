import type {
  CategoryAssessment,
  ComparisonVerdict,
  NarrativeReportSections,
  StructuredAiAnalysis,
} from '../src/types/mte.ts';
import { cycleSortTimestamp, generateUniqueEssayId } from '../src/lib/mte-utils.ts';
import {
  analyzeEssayWithNlp,
  analyzeHumanContextNlp,
  buildFilledSectionSuggestions,
  compareCurrentEssayWithAllPrevious,
  firstNameOf,
  humanJoin,
  pluralize,
  snippetText as snippet,
  understandFullMteMessage,
} from './nlp-engine.ts';

export interface FoundationAiInput {
  model: 'guruji-mentor-v1' | 'guruji-mentor-deep';
  studentProfile: {
    fullName: string;
    institution: string;
    courseOrGrade: string;
    academicYear: string;
  };
  currentSubmission: Record<string, unknown>;
  historicalSubmissions: Array<Record<string, unknown>>;
  previousReports: Array<Record<string, unknown>>;
  previousMentorFeedback: Array<Record<string, unknown>>;
  regenerationReason?: string;
}

interface SubjectItem {
  subjectName: string;
  selfAssessment: number;
  justification: string;
}

interface ReadingItem {
  title: string;
  mediaType: string;
  ladderStatus: string;
  reviewSummary: string;
}

interface ExamItem {
  examName: string;
  examCategory: string;
  marksOrGrade: string;
  maxMarksOrScale: string;
  reflection: string;
}

interface SocialItem {
  personNameOrInitials: string;
  context: string;
  whatYouLearnt: string;
}

interface GoalReviewItem {
  previousGoal: string;
  completionStatus: string;
  reflection: string;
}

interface ComingGoalItem {
  goalTitle: string;
  category: string;
  measurableStep: string;
  targetDate: string;
}

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

function asStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function asNum(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function asArr<T = Record<string, unknown>>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function clampScore(val: number): number {
  return Math.round(Math.max(1, Math.min(10, val)) * 10) / 10;
}

function getComparisonVerdict(
  hasHistory: boolean,
  currentScore: number,
  prevScore: number | null
): ComparisonVerdict {
  if (!hasHistory || prevScore === null) {
    return 'Insufficient historical evidence';
  }
  const delta = currentScore - prevScore;
  if (delta >= 0.4) return 'Improved';
  if (delta <= -0.5) return 'Needs attention';
  return 'Maintained';
}

export function generateBuiltInMteReport(input: FoundationAiInput): {
  structuredAnalysis: StructuredAiAnalysis;
  narrativeReport: NarrativeReportSections;
  modelUsed: string;
} {
  const { studentProfile, currentSubmission, historicalSubmissions, previousReports, previousMentorFeedback } =
    input;
  const studentName = studentProfile.fullName || 'Scholar';
  const firstName = firstNameOf(studentName);
  const deepMode = input.model === 'guruji-mentor-deep';

  const sub = asObj(currentSubmission);
  const monthLabel = asStr(sub.monthLabel, 'Current Cycle');
  const academicYear = asStr(sub.academicYear, studentProfile.academicYear);

  // Extract all 10 student sections
  const sec1 = asObj(sub.academicProgress);
  const subjects = asArr<SubjectItem>(sec1.subjects).map((s) => ({
    subjectName: asStr(s.subjectName, 'Subject'),
    selfAssessment: asNum(s.selfAssessment, 6),
    justification: asStr(s.justification, ''),
  }));
  const vacationNotes = asStr(sec1.vacationOrStudyPlanNotes);
  const projectTitle = asStr(sec1.realLifeProjectTitle, 'Practical Learning Project');
  const projectProgress = asStr(sec1.realLifeProjectProgress);
  const extraEnglish = asStr(sec1.extraEnglishActivities);
  const extraEnglishRef = asStr(sec1.extraEnglishReflection);

  const sec2 = asObj(sub.coCurricular);
  const activities = asArr<Record<string, unknown>>(sec2.activities)
    .map((a) => ({
      activityName: asStr(a.activityName),
      category: asStr(a.category, 'Co-Curricular'),
      participationAndProgress: asStr(a.participationAndProgress),
    }))
    .filter((a) => a.activityName || a.participationAndProgress);
  const coOverallPlan = asStr(sec2.overallPlan);

  const sec3 = asObj(sub.financialRequirements);
  const hasFinancialReq = Boolean(sec3.hasRequirement);
  const financialEntries = asArr<Record<string, unknown>>(sec3.entries).filter(
    (e) => asStr(e.purpose) || asNum(e.amountInr) > 0
  );
  const receiptsDate = asStr(sec3.earlierReceiptsSubmittedDate);

  const sec4 = asObj(sub.difficulties);
  const hasDifficulties = Boolean(sec4.hasDifficultiesToShare);
  const socialDiff = asStr(sec4.socialOrFamilyDifficulties);
  const academicDiff = asStr(sec4.academicOrOtherDifficulties);
  const supportReq = asStr(sec4.supportRequired);

  const sec5 = asObj(sub.examResults);
  const noExams = Boolean(sec5.noExamsThisMonth);
  const exams = asArr<ExamItem>(sec5.exams).filter((e) => asStr(e.examName));

  const sec6 = asObj(sub.readingRecords);
  const ladderItems = asArr<ReadingItem>(sec6.ladderItems).filter((r) => asStr(r.title));
  const otherItems = asArr<ReadingItem>(sec6.otherItems).filter((r) => asStr(r.title));
  const allReading = [...ladderItems, ...otherItems];
  const completedReading = allReading.filter((r) => r.ladderStatus === 'Completed');
  const inProgressReading = allReading.filter((r) => r.ladderStatus === 'In Progress');

  const sec7 = asObj(sub.habits);
  const exerciseRoutine = asStr(sec7.exerciseRoutine, 'Not detailed');
  const exerciseDays = asNum(sec7.exerciseDaysPerWeek, 0);
  const sleepSchedule = asStr(sec7.sleepSchedule, 'Not detailed');
  const sleepHours = asNum(sec7.averageSleepHours, 7);
  const eatHabits = asStr(sec7.eatHabits, 'Not detailed');
  const habitReflection = asStr(sec7.overallHabitReflection);

  const sec8 = asObj(sub.socialLearning);
  const connections = asArr<SocialItem>(sec8.connections).filter(
    (c) => asStr(c.personNameOrInitials) || asStr(c.whatYouLearnt)
  );

  const sec9 = asObj(sub.essay);
  const essayTopic = asStr(sec9.topic, 'Monthly Essay');
  const booksReferenced = asStr(sec9.booksReferenced);
  const essayContent = asStr(sec9.content);
  const currentSubmissionId = asStr(sub.id);
  const currentStudentId = asStr(sub.studentId);
  const currentMonth = asNum(sub.month, 1);
  const currentEssayId = generateUniqueEssayId({
    submissionId: currentSubmissionId,
    studentId: currentStudentId,
    academicYear,
    month: currentMonth,
    existingEssayId: asStr(sec9.essayId),
  });

  const sec10 = asObj(sub.actionPlan);
  const prevGoals = asArr<GoalReviewItem>(sec10.previousMonthGoalsReview).filter((g) =>
    asStr(g.previousGoal)
  );
  const comingGoals = asArr<ComingGoalItem>(sec10.comingMonthGoals).filter((g) =>
    asStr(g.goalTitle)
  );

  // Run Full High-Depth NLP Essay & Human Context Engines
  const essayAnalysis = analyzeEssayWithNlp({
    topic: essayTopic,
    booksReferenced,
    content: essayContent,
    readingTitles: allReading.map((r) => r.title),
    deepMode,
    studentFirstName: firstName,
  });

  const essayReasoningCount =
    essayAnalysis.causalMatches.length +
    essayAnalysis.contrastMatches.length +
    essayAnalysis.exampleMatches.length;

  const humanContext = analyzeHumanContextNlp({
    textSamples: [
      ...subjects.map((s) => s.justification),
      projectProgress,
      extraEnglish,
      extraEnglishRef,
      coOverallPlan,
      socialDiff,
      academicDiff,
      supportReq,
      habitReflection,
      ...allReading.map((r) => r.reviewSummary),
      ...connections.map((c) => c.whatYouLearnt),
      ...prevGoals.map((g) => g.reflection),
      essayContent,
    ],
    essayText: essayContent,
    projectText: `${projectTitle} ${projectProgress} ${subjects.map((s) => `${s.subjectName} ${s.justification}`).join(' ')}`,
    readingText: `${booksReferenced} ${allReading.map((r) => `${r.title} ${r.reviewSummary}`).join(' ')}`,
  });

  const { improvementAreas, specificRecommendations } = buildFilledSectionSuggestions({
    studentFirstName: firstName,
    subjects,
    projectTitle,
    projectProgress,
    extraEnglish,
    extraEnglishReflection: extraEnglishRef,
    activities,
    coOverallPlan,
    hasDifficulties,
    difficultiesText: [socialDiff, academicDiff, supportReq].filter(Boolean).join(' '),
    exams,
    allReading,
    exerciseRoutine,
    exerciseDays,
    sleepSchedule,
    sleepHours,
    eatHabits,
    habitReflection,
    connections,
    prevGoals,
    comingGoals,
    essayTopic,
    booksReferenced,
    essayDiag: essayAnalysis,
  });

  // Compute Section-Grounded Scores (0-10)
  const avgSubjectSelf =
    subjects.length > 0
      ? subjects.reduce((acc, s) => acc + s.selfAssessment, 0) / subjects.length
      : 6;
  const avgJustificationDepth =
    subjects.length > 0
      ? subjects.reduce((acc, s) => acc + (s.justification.length >= 30 ? 1 : 0.4), 0) / subjects.length
      : 0.5;
  const academicScore = clampScore(
    avgSubjectSelf * 0.62 +
      avgJustificationDepth * 1.4 +
      (projectProgress.length >= 20 ? 1.1 : 0.4) +
      (extraEnglish.length >= 12 ? 0.9 : 0.3) +
      (exams.length > 0 ? 0.4 : 0.2)
  );

  const intellectualScore = clampScore(
    essayAnalysis.scores.criticalReasoning * 0.45 +
      essayAnalysis.scores.depthOfThought * 0.35 +
      (projectProgress.length >= 25 ? 1.2 : 0.6) +
      (allReading.some((r) => asStr(r.reviewSummary).length >= 25) ? 0.9 : 0.3)
  );

  const communicationScore = clampScore(
    essayAnalysis.scores.clarity * 0.42 +
      (extraEnglish.length >= 15 ? 1.8 : 0.9) +
      Math.min(1.6, connections.length * 0.65) +
      Math.min(1.4, activities.length * 0.6 + (coOverallPlan.length >= 20 ? 0.5 : 0.2))
  );

  const sleepQualityBonus = sleepHours >= 6.5 && sleepHours <= 8.5 ? 2.2 : sleepHours >= 5.5 ? 1.4 : 0.7;
  const exerciseBonus = Math.min(2.4, exerciseDays * 0.42);
  const completedGoalsCount = prevGoals.filter((g) => g.completionStatus === 'Completed').length;
  const partialGoalsCount = prevGoals.filter((g) => g.completionStatus === 'Partially Completed').length;
  const goalFollowThroughRatio =
    prevGoals.length > 0 ? (completedGoalsCount + partialGoalsCount * 0.5) / prevGoals.length : 0.75;

  const personalScore = clampScore(
    3.5 +
      sleepQualityBonus +
      exerciseBonus +
      goalFollowThroughRatio * 1.5 +
      (comingGoals.every((g) => g.measurableStep.length >= 10) && comingGoals.length > 0 ? 0.7 : 0.3)
  );

  const readingSummaryQuality =
    allReading.length > 0
      ? allReading.reduce((acc, r) => acc + (asStr(r.reviewSummary).length >= 25 ? 1 : 0.4), 0) /
        allReading.length
      : 0.3;
  const readingScore = clampScore(
    4.2 +
      Math.min(2.2, completedReading.length * 1.1 + inProgressReading.length * 0.6) +
      readingSummaryQuality * 1.8 +
      (essayAnalysis.hasBookReferenceInEssay ? 1.2 : 0.3)
  );

  // Sort historical submissions chronologically (most recent prior submission first) and compare essays by Unique Essay ID
  const sortedHistory = [...historicalSubmissions]
    .map((h) => asObj(h))
    .filter((h) => {
      const hid = asStr(h.id);
      const hMonthLabel = asStr(h.monthLabel);
      if (currentSubmissionId && hid && hid === currentSubmissionId && (!hMonthLabel || hMonthLabel === monthLabel)) {
        return false;
      }
      const hStatus = asStr(h.status);
      // Note: ignore draft unless explicitly passed without status
      if (hStatus === 'draft' && hMonthLabel === monthLabel) return false;
      return true;
    })
    .sort((a, b) => {
      const bTs = cycleSortTimestamp(asStr(b.academicYear, academicYear), asNum(b.month, 1));
      const aTs = cycleSortTimestamp(asStr(a.academicYear, academicYear), asNum(a.month, 1));
      return bTs - aTs;
    });

  const hasHistory = sortedHistory.length > 0;
  const prevSub =
    sortedHistory.find((h) => asStr(asObj(h.essay).content).length > 0) ||
    (hasHistory ? sortedHistory[0] : null);
  const prevReport = previousReports.length > 0 ? asObj(previousReports[0]) : null;
  const prevStructured = prevReport ? asObj(prevReport.structuredAnalysis) : null;

  const prevMetricScore = (key: string): number | null => {
    if (!prevStructured) return null;
    const cat = asObj(prevStructured[key]);
    const val = cat.scoreOutOf10;
    return typeof val === 'number' ? val : null;
  };

  const prevSec9 = prevSub ? asObj(prevSub.essay) : null;
  const prevEssayTopic = prevSec9 ? asStr(prevSec9.topic, 'Previous Essay') : null;
  const prevEssayContent = prevSec9 ? asStr(prevSec9.content) : '';
  const prevEssayMonthLabel = prevSub ? asStr(prevSub.monthLabel, 'Previous Month') : null;
  const previousEssayId = prevSub
    ? generateUniqueEssayId({
        submissionId: asStr(prevSub.id),
        studentId: asStr(prevSub.studentId, currentStudentId),
        academicYear: asStr(prevSub.academicYear, academicYear),
        month: asNum(prevSub.month, Math.max(1, currentMonth - 1)),
        existingEssayId: asStr(prevSec9?.essayId),
      })
    : null;

  const prevEssayNlp = prevSub
    ? analyzeEssayWithNlp({
        topic: prevEssayTopic || 'Previous Essay',
        booksReferenced: asStr(prevSec9?.booksReferenced),
        content: prevEssayContent,
        readingTitles: [],
        deepMode: false,
      })
    : null;

  const storedPrevEssayScore = prevStructured
    ? asNum(asObj(prevStructured.essayEvaluation).overallEssayScore, 0) || null
    : null;
  const prevEssayScore = prevSub
    ? storedPrevEssayScore ?? (prevEssayContent ? prevEssayNlp?.scores.overallEssayScore ?? null : null)
    : null;
  const prevEssayWordCount = prevSub
    ? asNum(prevSec9?.wordCount, prevEssayNlp?.wordCount || 0)
    : 0;
  const scoreDeltaFromPrevious =
    prevEssayScore !== null
      ? Number((essayAnalysis.scores.overallEssayScore - prevEssayScore).toFixed(1))
      : null;

  const understoodMteMessage = understandFullMteMessage({
    studentFirstName: firstName,
    monthLabel,
    essayTopic,
    essayContent,
    booksReferenced,
    subjects,
    projectTitle,
    projectProgress,
    difficultiesText: [socialDiff, academicDiff, supportReq].filter(Boolean).join(' '),
    habitReflection,
    comingGoalTitle: comingGoals[0]?.goalTitle,
  });

  const essayComparisonHighlights: string[] = [];
  if (prevSub && previousEssayId) {
    if (prevEssayNlp) {
      if (essayAnalysis.scores.clarity - prevEssayNlp.scores.clarity >= 0.4) {
        essayComparisonHighlights.push('clearer writing');
      }
      if (essayAnalysis.scores.logicalStructure - prevEssayNlp.scores.logicalStructure >= 0.4) {
        essayComparisonHighlights.push('better paragraph structure');
      }
      if (essayAnalysis.scores.depthOfThought - prevEssayNlp.scores.depthOfThought >= 0.4) {
        essayComparisonHighlights.push('deeper personal reflection');
      }
      if (essayAnalysis.hasBookReferenceInEssay && !prevEssayNlp.hasBookReferenceInEssay) {
        essayComparisonHighlights.push('new book/video connection inside the essay');
      }
    }
    if (essayAnalysis.wordCount > prevEssayWordCount + 20) {
      essayComparisonHighlights.push(`more detail (${prevEssayWordCount} to ${essayAnalysis.wordCount} words)`);
    }
  }

  const comparisonSummary =
    prevSub && previousEssayId
      ? `Current Essay (${currentEssayId}, ${monthLabel}) scored ${essayAnalysis.scores.overallEssayScore}/10 vs Previous Essay (${previousEssayId}, ${prevEssayMonthLabel}) at ${prevEssayScore ?? '—'}/10${
          scoreDeltaFromPrevious !== null
            ? ` (${scoreDeltaFromPrevious > 0 ? `+${scoreDeltaFromPrevious}` : scoreDeltaFromPrevious})`
            : ''
        }. ${
          essayComparisonHighlights.length > 0
            ? `Improvements: ${humanJoin(essayComparisonHighlights)}.`
            : scoreDeltaFromPrevious !== null && scoreDeltaFromPrevious < 0
            ? 'Your previous essay had slightly fuller detail — add 1 clear example and closing step next time.'
            : 'Steady essay quality compared with your previous submission.'
        }`
      : `First essay recorded (${currentEssayId}) on "${essayTopic}" (${essayAnalysis.wordCount} words, ${essayAnalysis.scores.overallEssayScore}/10).`;

  // Compare current essay against ALL previous submitted essays (chronologically oldest -> newest)
  const priorEssayHistoryOldestFirst = [...sortedHistory]
    .reverse()
    .filter((h) => asStr(asObj(h.essay).content).length > 0)
    .slice(-12)
    .map((h) => {
      const hEssay = asObj(h.essay);
      const hTopic = asStr(hEssay.topic, 'Previous Essay');
      const hContent = asStr(hEssay.content);
      const hBooks = asStr(hEssay.booksReferenced);
      const hDiag = analyzeEssayWithNlp({
        topic: hTopic,
        booksReferenced: hBooks,
        content: hContent,
        readingTitles: [],
        deepMode: false,
      });
      const hWordCount = asNum(hEssay.wordCount, hDiag.wordCount);
      return {
        monthLabel: asStr(h.monthLabel, 'Earlier Month'),
        topic: hTopic,
        score: hDiag.scores.overallEssayScore,
        wordCount: hWordCount,
        diag: hDiag,
      };
    });

  const multiEssayComparison = compareCurrentEssayWithAllPrevious({
    studentFirstName: firstName,
    currentMonthLabel: monthLabel,
    currentTopic: essayTopic,
    currentDiag: essayAnalysis,
    priorEssaysOldestFirst: priorEssayHistoryOldestFirst,
  });

  const prevReadingCompleted = prevSub
    ? [
        ...asArr<ReadingItem>(asObj(prevSub.readingRecords).ladderItems),
        ...asArr<ReadingItem>(asObj(prevSub.readingRecords).otherItems),
      ].filter((r) => r.ladderStatus === 'Completed').length
    : 0;
  const prevExerciseDays = prevSub ? asNum(asObj(prevSub.habits).exerciseDaysPerWeek, 0) : 0;

  const bestSubject =
    subjects.length > 0
      ? [...subjects].sort((a, b) => b.selfAssessment - a.selfAssessment)[0]
      : null;
  const weakestSubject =
    subjects.length > 0
      ? [...subjects].sort((a, b) => a.selfAssessment - b.selfAssessment)[0]
      : null;

  const academicAssessment: CategoryAssessment = {
    category: 'Academic Development',
    scoreOutOf10: academicScore,
    verdict: getComparisonVerdict(hasHistory, academicScore, prevMetricScore('academicDevelopment')),
    summary: `${firstName} reflected across ${pluralize(
      subjects.length,
      'subject'
    )} (averaging ${avgSubjectSelf.toFixed(1)}/10), showing strongest confidence in ${
      bestSubject ? `${bestSubject.subjectName} (${bestSubject.selfAssessment}/10)` : 'core coursework'
    }${
      weakestSubject && weakestSubject.subjectName !== bestSubject?.subjectName
        ? `, while ${weakestSubject.subjectName} (${weakestSubject.selfAssessment}/10) deserves extra practice`
        : ''
    }. Hands-on progress on "${projectTitle}" and Extra English practice keep classroom learning practical.`,
    evidenceFromCurrentMte: `Subjects: ${subjects
      .map((s) => `${s.subjectName} (${s.selfAssessment}/10)`)
      .join(', ')}. Project: "${projectTitle}" — ${snippet(projectProgress || 'in progress', 100)}. Extra English: ${snippet(extraEnglish, 80)}.`,
    historicalComparisonNote: hasHistory
      ? `Compared with ${asStr(prevSub?.monthLabel, 'your previous MTE')}, when Academic Development was ${
          prevMetricScore('academicDevelopment') ?? 'recorded'
        }/10.`
      : 'Baseline month — insufficient historical evidence for multi-month academic comparison yet.',
  };

  const intellectualAssessment: CategoryAssessment = {
    category: 'Intellectual & Thinking Development',
    scoreOutOf10: intellectualScore,
    verdict: getComparisonVerdict(
      hasHistory,
      intellectualScore,
      prevMetricScore('intellectualDevelopment')
    ),
    summary: `Thoughtful curiosity shines through your ${pluralize(
      essayAnalysis.wordCount,
      'word'
    )} essay on "${essayTopic}" and practical inquiry on "${projectTitle}"${
      humanContext.essayToProjectOverlap >= 0.15
        ? '—with ideas from your project naturally carrying into your writing'
        : ''
    }.`,
    evidenceFromCurrentMte: `Essay critical reasoning ${essayAnalysis.scores.criticalReasoning}/10 (${pluralize(
      essayReasoningCount,
      'reasoning bridge'
    )}); project reflection: "${snippet(projectProgress, 90)}".`,
    historicalComparisonNote: hasHistory
      ? `Previous Intellectual score (${asStr(prevSub?.monthLabel, 'prior cycle')}): ${
          prevMetricScore('intellectualDevelopment') ?? 'recorded'
        }/10; essay length shifted from ${pluralize(prevEssayWordCount, 'word')} to ${pluralize(
          essayAnalysis.wordCount,
          'word'
        )}.`
      : 'Baseline month — insufficient historical evidence for longitudinal intellectual comparison yet.',
  };

  const communicationAssessment: CategoryAssessment = {
    category: 'Communication & Social Development',
    scoreOutOf10: communicationScore,
    verdict: getComparisonVerdict(
      hasHistory,
      communicationScore,
      prevMetricScore('communicationAndSocial')
    ),
    summary: `You stayed active beyond textbooks through ${pluralize(
      activities.length,
      'co-curricular activity',
      'co-curricular activities'
    )}, Extra English practice, and ${pluralize(
      connections.length,
      'meaningful peer connection'
    )}.`,
    evidenceFromCurrentMte: `Co-curricular plan: "${snippet(coOverallPlan, 90)}". Peer learning: ${
      connections.map((c) => `${c.personNameOrInitials} (${snippet(c.whatYouLearnt, 45)})`).join('; ') ||
      'recorded'
    }.`,
    historicalComparisonNote: hasHistory
      ? `Previous Communication & Social score: ${
          prevMetricScore('communicationAndSocial') ?? 'recorded'
        }/10.`
      : 'Baseline month — insufficient historical evidence for communication trend comparison yet.',
  };

  const personalAssessment: CategoryAssessment = {
    category: 'Personal Habits & Self-Discipline',
    scoreOutOf10: personalScore,
    verdict: getComparisonVerdict(hasHistory, personalScore, prevMetricScore('personalDevelopment')),
    summary: `You exercised ${pluralize(
      exerciseDays,
      'day'
    )} a week and averaged ${sleepHours} hours of sleep a night alongside ${pluralize(
      comingGoals.length,
      'goal'
    )} for next month.`,
    evidenceFromCurrentMte: `Exercise: ${snippet(exerciseRoutine, 60)} (${pluralize(
      exerciseDays,
      'day'
    )}/wk); Sleep: ${sleepHours}h (${snippet(sleepSchedule, 50)}); Meals: ${snippet(eatHabits, 50)}.`,
    historicalComparisonNote: hasHistory
      ? `Exercise shifted from ${pluralize(prevExerciseDays, 'day')}/week in ${asStr(
          prevSub?.monthLabel,
          'the prior month'
        )} to ${pluralize(exerciseDays, 'day')}/week this month.`
      : 'Baseline month — insufficient historical evidence for habit trajectory comparison yet.',
  };

  const readingAssessment: CategoryAssessment = {
    category: 'Reading & Knowledge Development',
    scoreOutOf10: readingScore,
    verdict: getComparisonVerdict(hasHistory, readingScore, prevMetricScore('readingAndKnowledge')),
    summary: `You explored ${pluralize(allReading.length, 'book or video title')} (${completedReading.length} completed, ${inProgressReading.length} in progress)${
      allReading.length > 0 ? `, including "${allReading[0].title}"` : ''
    }.`,
    evidenceFromCurrentMte:
      allReading.length > 0
        ? allReading
            .slice(0, 4)
            .map((r) => `${r.title} (${r.ladderStatus})`)
            .join(', ')
        : 'No books or videos logged yet in Section 6.',
    historicalComparisonNote: hasHistory
      ? `Completed reading moved from ${prevReadingCompleted} to ${completedReading.length}.`
      : 'Baseline month — insufficient historical evidence for reading ladder progression yet.',
  };

  // Uncompleted / Partially Completed Previous Goals
  const uncompletedGoalsList = prevGoals
    .filter((g) => g.completionStatus !== 'Completed')
    .map(
      (g) =>
        `${g.previousGoal} (${g.completionStatus})${g.reflection ? ` — ${snippet(g.reflection, 80)}` : ''}`
    );

  // Build Specific Strengths
  const strengths: string[] = [];
  if (bestSubject) {
    strengths.push(
      `Strong momentum in ${bestSubject.subjectName} (${bestSubject.selfAssessment}/10): ${snippet(
        bestSubject.justification,
        90
      )}`
    );
  }
  if (projectTitle) {
    strengths.push(
      `Practical execution on Real-Life Project "${projectTitle}": ${snippet(projectProgress, 90)}`
    );
  }
  if (essayAnalysis.wordCount >= 120) {
    strengths.push(
      `Thoughtful ${essayAnalysis.wordCount}-word essay on "${essayTopic}" scoring ${essayAnalysis.scores.overallEssayScore}/10 with clear personal voice.`
    );
  }
  if (completedReading.length > 0 || inProgressReading.length > 0) {
    strengths.push(
      `Active reading/learning habit (${completedReading.length} completed, ${inProgressReading.length} in progress), anchored by "${
        (completedReading[0] || inProgressReading[0]).title
      }".`
    );
  }
  if (connections.length > 0) {
    strengths.push(
      `Reflective peer learning from ${connections[0].personNameOrInitials}: "${snippet(
        connections[0].whatYouLearnt,
        80
      )}".`
    );
  }
  if (strengths.length === 0) {
    strengths.push('Completed your Monthly Thinking Exercise reflection consistently in your own words.');
  }

  const nextMonthActionPlan: string[] = comingGoals.length > 0
    ? comingGoals.map(
        (g, idx) =>
          `${idx + 1}. ${g.goalTitle} [${g.category}] — ${g.measurableStep}${
            g.targetDate ? ` (Target: ${g.targetDate})` : ''
          }`
      )
    : [`1. Apply your essay suggestion: ${improvementAreas[0].practicalAction}`];

  const previousMentorSummary =
    previousMentorFeedback.length > 0
      ? `Prior mentor guidance (${asStr(asObj(previousMentorFeedback[0]).monthLabel, 'previous cycle')}): "${snippet(
          asStr(asObj(previousMentorFeedback[0]).observations),
          120
        )}".`
      : '';

  const themeSummaryText =
    humanContext.themes.length > 0
      ? ` Across your writing, you kept returning to ${humanJoin(humanContext.themes.slice(0, 3))}.`
      : '';

  const overallSummary = `${understoodMteMessage} ${comparisonSummary}`;

  const finalEncouragingMessage = `${firstName}, thank you for sharing honestly in your ${monthLabel} MTE. Focus on one small weekly step toward your next goal.`;

  const structuredAnalysis: StructuredAiAnalysis = {
    academicDevelopment: academicAssessment,
    intellectualDevelopment: intellectualAssessment,
    communicationAndSocial: communicationAssessment,
    personalDevelopment: personalAssessment,
    readingAndKnowledge: readingAssessment,
    essayEvaluation: {
      ...essayAnalysis.scores,
      essayId: currentEssayId,
      previousEssayId,
      previousEssayTopic: prevEssayTopic,
      previousEssayMonthLabel: prevEssayMonthLabel,
      previousEssayScore: prevEssayScore,
      previousEssayWordCount: prevSub ? prevEssayWordCount : null,
      scoreDeltaFromPrevious,
      comparisonSummary,
      understoodMteMessage,
      totalEssaysCount: priorEssayHistoryOldestFirst.length + 1,
      essaySuperpower: multiEssayComparison.essaySuperpower,
      bestMomentQuote: multiEssayComparison.bestMomentQuote,
      howDifferentFromAllPrevious: multiEssayComparison.howDifferentFromAllPrevious,
      essayJourneyTimeline: multiEssayComparison.essayJourneyTimeline,
    },
    overallSummary,
    strengths,
    improvementAreas,
    uncompletedPreviousGoals: uncompletedGoalsList,
    specificRecommendations,
    nextMonthActionPlan,
    finalEncouragingMessage,
  };

  // Build concise, clear Narrative Report grounded in understood student intent & essay comparison
  const narrativeReport: NarrativeReportSections = {
    studentAndPeriodDetails: `${studentName} · ${studentProfile.institution} · ${monthLabel} (${academicYear}) · Essay ID: ${currentEssayId}${
      previousEssayId ? ` (Compared with ${previousEssayId})` : ''
    }`,

    overallGrowthReflection: `${understoodMteMessage}${
      hasFinancialReq || hasDifficulties
        ? ' Note: Financial and difficulty details shared in Sections 3 & 4 have zero scoring impact and are kept strictly private.'
        : ''
    }`,

    academicDevelopment: `In Section 1, you rated yourself across ${pluralize(
      subjects.length,
      'subject'
    )}: ${subjects
      .map((s) => `${s.subjectName} (${s.selfAssessment}/10 — "${snippet(s.justification, 70)}")`)
      .join('; ')}. ${
      bestSubject
        ? `You clearly feel most confident in ${bestSubject.subjectName}, while ${
            weakestSubject && weakestSubject.subjectName !== bestSubject.subjectName
              ? `${weakestSubject.subjectName} (${weakestSubject.selfAssessment}/10) simply needs patient, problem-by-problem practice next month.`
              : 'keeping steady weekly revision will protect this strong momentum.'
          }`
        : ''
    } Outside textbooks, working on "${projectTitle}" (${snippet(
      projectProgress || 'in progress',
      110
    )}) and your Extra English routine ("${snippet(
      extraEnglish,
      90
    )}"${extraEnglishRef ? ` — ${snippet(extraEnglishRef, 70)}` : ''}) shows real initiative.${
      vacationNotes ? ` Your study notes ("${snippet(vacationNotes, 90)}") give you a clear plan.` : ''
    }${
      !noExams && exams.length > 0
        ? ` In Section 5 exams, you recorded ${exams
            .map((e) => `${e.examName} (${e.marksOrGrade}/${e.maxMarksOrScale})`)
            .join(', ')}.`
        : ' You noted no formal exams this cycle.'
    }`,

    intellectualAndThinkingDevelopment: `Your thinking feels sharpest when you turn abstract study into action—both inside "${projectTitle}" and through the ${pluralize(
      essayReasoningCount,
      'reasoning bridge'
    )} in your essay on "${essayTopic}". ${
      humanContext.essayToProjectOverlap >= 0.15
        ? `What makes your reflection especially cohesive is how the practical lessons from "${projectTitle}" echo naturally in the way you write.`
        : ''
    } ${
      allReading.some((r) => asStr(r.reviewSummary).length >= 20)
        ? `Your book notes (${allReading
            .filter((r) => r.reviewSummary)
            .slice(0, 2)
            .map((r) => `"${r.title}": ${snippet(r.reviewSummary, 70)}`)
            .join('; ')}) show you are absorbing real ideas rather than rushing to finish pages.`
        : 'Writing just 2 or 3 honest sentences about *why* a book or video moved you in Section 6 will sharpen your thinking even more.'
    }`,

    coCurricularAndSocialDevelopment: `Beyond coursework, you logged ${pluralize(
      activities.length,
      'co-curricular activity',
      'co-curricular activities'
    )}${
      activities.length > 0
        ? ` (${activities.map((a) => `${a.activityName} in ${a.category}`).join(', ')})`
        : ''
    } alongside your broader plan: "${snippet(
      coOverallPlan,
      110
    )}". And in Section 8, noticing what you learned from people around you (${
      connections.length > 0
        ? connections
            .map((c) => `${c.personNameOrInitials} (${c.context || 'shared learning'}): "${snippet(c.whatYouLearnt, 75)}"`)
            .join('; ')
        : 'recorded this month'
    }) reminds us how much wisdom comes from staying open to peers.`,

    readingAndKnowledgeDevelopment: `In Section 6, you tracked ${pluralize(
      ladderItems.length,
      'Ladder item'
    )} and ${pluralize(
      otherItems.length,
      'other book or video'
    )} (${completedReading.length} completed, ${inProgressReading.length} still reading). ${
      allReading.length > 0
        ? `Your list includes ${allReading
            .slice(0, 4)
            .map((r) => `"${r.title}" (${r.ladderStatus})`)
            .join(', ')}. ${essayAnalysis.scores.bookLearningIntegration}`
        : 'Choosing even one Ladder book or thoughtful talk next month and jotting down three takeaways will enrich both your mindset and your essay.'
    }`,

    personalHabitsAndSelfDiscipline: `Looking at your daily rhythm in Section 7, you exercised ${pluralize(
      exerciseDays,
      'day'
    )} a week ("${snippet(
      exerciseRoutine,
      70
    )}"), slept around ${sleepHours} hours a night ("${snippet(
      sleepSchedule,
      70
    )}"), and described your meals as "${snippet(eatHabits, 75)}". ${
      habitReflection ? `You honestly reflected: "${snippet(habitReflection, 90)}". ` : ''
    }${
      exerciseDays >= 4 && sleepHours >= 6.5 && sleepHours <= 8.5
        ? 'Keeping both movement and sleep steady is quietly protecting your focus and mood.'
        : 'Be gentle with yourself—even moving toward 4 active days a week and a steady 7–8 hour sleep window will lift your daytime energy noticeably.'
    }`,

    monthlyEssayEvaluation: `Essay ID ${currentEssayId} ("${essayTopic}") scored ${essayAnalysis.scores.overallEssayScore}/10. ${essayAnalysis.scores.detailedEvaluation} ${essayAnalysis.scores.bookLearningIntegration}`,

    comparisonWithPreviousMte: prevSub && previousEssayId
      ? `${comparisonSummary} Academic: ${academicScore}/10 (${academicAssessment.verdict}), Habits: ${exerciseDays} days/week (was ${prevExerciseDays}).`
      : comparisonSummary,

    strengthsIdentified: strengths.map((s, i) => `${i + 1}. ${s}`).join(' '),

    areasWhereYouCanImprove: improvementAreas
      .map(
        (a) =>
          `${a.areaTitle}: Right now, ${a.whatStudentIsDoing} Where to focus next: ${a.whatNeedsImprovement} (${a.whyItMatters}) ${a.howToImprove} Practical step: ${a.practicalAction} How you will know it worked: ${a.howSuccessMeasured}`
      )
      .join(' | '),

    uncompletedPreviousGoals:
      uncompletedGoalsList.length > 0
        ? `Looking back at last month's Section 10 commitments, ${pluralize(
            uncompletedGoalsList.length,
            'goal'
          )} stayed partial or unfinished: ${uncompletedGoalsList.join(
            '; '
          )}. Don't drop the most important one—shrink it into smaller weekly steps you can genuinely finish.`
        : prevGoals.length > 0
        ? `You reviewed all ${pluralize(
            prevGoals.length,
            'previous goal'
          )} and saw them through—that kind of follow-through builds real self-trust.`
        : 'No earlier goals were carried into this baseline month; the goals you just set in Section 10 will guide next month’s check-in.',

    personalizedRecommendations: specificRecommendations.map((r, i) => `${i + 1}. ${r}`).join(' '),

    nextMonthsGrowthMission: `Your concrete mission for next month (${monthLabel} -> Next Cycle): ${nextMonthActionPlan.join(
      ' · '
    )}`,

    finalMessageFromAiMentor: finalEncouragingMessage,
  };

  return {
    structuredAnalysis,
    narrativeReport,
    modelUsed: input.model,
  };
}
