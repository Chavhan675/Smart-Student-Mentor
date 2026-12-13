import type { GrowthMetric, MteSubmission } from '../types/mte.ts';

export interface MissionDefinition {
  sectionNumber: number;
  key: keyof Pick<
    MteSubmission,
    | 'academicProgress'
    | 'coCurricular'
    | 'financialRequirements'
    | 'difficulties'
    | 'examResults'
    | 'readingRecords'
    | 'habits'
    | 'socialLearning'
    | 'essay'
    | 'actionPlan'
  > | 'mentorComments';
  officialTitle: string;
  shortTitle: string;
  xpValue: number; // Strictly 0 for Sections 3 & 4 so difficulties/financial disclosures are never incentivized
  description: string;
}

export const MTE_MISSIONS: MissionDefinition[] = [
  {
    sectionNumber: 1,
    key: 'academicProgress',
    officialTitle: '1. Academic Progress / Vacation Plan',
    shortTitle: 'Academic Progress',
    xpValue: 40,
    description: 'Subjects, self-assessment, justification, Real Life Project, and Extra English progress.',
  },
  {
    sectionNumber: 2,
    key: 'coCurricular',
    officialTitle: '2. Co and Extra Curricular Progress-Plan',
    shortTitle: 'Co-Curricular',
    xpValue: 25,
    description: 'Activities, participation, and progress beyond classroom coursework.',
  },
  {
    sectionNumber: 3,
    key: 'financialRequirements',
    officialTitle: '3. Financial Requirement for next 3 months',
    shortTitle: 'Financial Plan',
    xpValue: 0,
    description: 'Three upcoming financial requirement entries and earlier receipts/vouchers submission date.',
  },
  {
    sectionNumber: 4,
    key: 'difficulties',
    officialTitle: '4. Difficulties (Social, Family, etc.)',
    shortTitle: 'Reflections & Support',
    xpValue: 0,
    description: 'Optional private reflections on social, family, or academic challenges and foundation support needs.',
  },
  {
    sectionNumber: 5,
    key: 'examResults',
    officialTitle: '5. Results of the exams',
    shortTitle: 'Exam Results',
    xpValue: 25,
    description: 'Regular college/university and other examination results and reflections.',
  },
  {
    sectionNumber: 6,
    key: 'readingRecords',
    officialTitle: '6. Reading Books / Watching Videos',
    shortTitle: 'Reading & Media',
    xpValue: 35,
    description: 'Ladder books/videos, other books/videos, ladder status, and personal reviews.',
  },
  {
    sectionNumber: 7,
    key: 'habits',
    officialTitle: '7. Exercise, eat and sleep habits',
    shortTitle: 'Daily Habits',
    xpValue: 25,
    description: 'Honest reflection on physical exercise, sleep consistency, and eating habits.',
  },
  {
    sectionNumber: 8,
    key: 'socialLearning',
    officialTitle: '8. New friends or acquaintances made and what you learnt from them',
    shortTitle: 'Peer Learning',
    xpValue: 25,
    description: 'Meaningful new connections made this month and insights gained from them.',
  },
  {
    sectionNumber: 9,
    key: 'essay',
    officialTitle: '9. Essay on a topic of your choice including learning from the books read',
    shortTitle: 'Monthly Essay',
    xpValue: 60,
    description: 'Original essay in your own words connecting ideas from books/videos with real life.',
  },
  {
    sectionNumber: 10,
    key: 'actionPlan',
    officialTitle: '10. Action Plan for the coming month',
    shortTitle: 'Action Plan',
    xpValue: 35,
    description: 'Review previous month commitments and define concrete goals for next month.',
  },
  {
    sectionNumber: 11,
    key: 'mentorComments',
    officialTitle: '11. Comments by the mentor',
    shortTitle: 'Mentor Comments',
    xpValue: 0,
    description: 'Independent mentor evaluation and guidance published after your submission.',
  },
];

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function getAcademicYearForMonth(calendarYear: number, month: number): string {
  const startYear = month >= 6 ? calendarYear : calendarYear - 1;
  return `${startYear}-${startYear + 1}`;
}

export function getCalendarYearForAcademicMonth(academicYear: string, month: number): number {
  const match = academicYear.match(/^(\d{4})/);
  const startYear = match ? Number(match[1]) : new Date().getFullYear();
  return month >= 6 ? startYear : startYear + 1;
}

export function cycleSortTimestamp(academicYear: string, month: number, dueDate?: string): number {
  if (dueDate && /^\d{4}-\d{2}-\d{2}/.test(dueDate)) {
    const parsed = Date.parse(dueDate);
    if (Number.isFinite(parsed)) return parsed;
  }
  const calYear = getCalendarYearForAcademicMonth(academicYear, month);
  return calYear * 100 + month;
}

export function buildCyclePreset(params: {
  month: number;
  calendarYear?: number;
  academicYear?: string;
}): {
  id: string;
  academicYear: string;
  month: number;
  monthLabel: string;
  title: string;
  dueDate: string;
  instructions: string;
} {
  const safeMonth = Math.min(12, Math.max(1, Math.trunc(params.month || 1)));
  const academicYear =
    params.academicYear ||
    getAcademicYearForMonth(params.calendarYear ?? new Date().getFullYear(), safeMonth);
  const calendarYear =
    params.calendarYear ?? getCalendarYearForAcademicMonth(academicYear, safeMonth);
  const monthName = MONTH_NAMES[safeMonth - 1] || 'January';
  const lastDay = new Date(calendarYear, safeMonth, 0).getDate();
  const mm = String(safeMonth).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  const cleanYearKey = academicYear.replace(/[^a-zA-Z0-9]/g, '');

  return {
    id: `cycle_${cleanYearKey}_m${safeMonth}`,
    academicYear,
    month: safeMonth,
    monthLabel: `${monthName} ${calendarYear}`,
    title: `Monthly Thinking Exercise — ${monthName} ${calendarYear}`,
    dueDate: `${calendarYear}-${mm}-${dd}`,
    instructions: 'Complete all 10 student reflection sections thoughtfully in your own words.',
  };
}

export function getLiveCyclePreset(referenceDate = new Date()) {
  const month = referenceDate.getMonth() + 1;
  const calendarYear = referenceDate.getFullYear();
  return buildCyclePreset({ month, calendarYear });
}

export function generateUniqueEssayId(params: {
  submissionId?: string;
  studentId?: string;
  academicYear?: string;
  month?: number;
  existingEssayId?: string;
}): string {
  const existing = (params.existingEssayId || '').trim();
  if (/^ESSAY-[A-Z0-9-]+$/i.test(existing)) {
    return existing.toUpperCase();
  }
  const safeMonth = Math.min(12, Math.max(1, Math.trunc(params.month || new Date().getMonth() + 1)));
  const academicYear = (params.academicYear || getAcademicYearForMonth(new Date().getFullYear(), safeMonth)).trim();
  const calYear = getCalendarYearForAcademicMonth(academicYear, safeMonth);
  const mm = String(safeMonth).padStart(2, '0');
  const seed = `${params.submissionId || ''}|${params.studentId || ''}|${academicYear}|${safeMonth}`;

  // Dual 32-bit FNV-1a hashes to produce a deterministic 6-character alphanumeric essay identifier
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const code = ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .padEnd(6, '0')
    .slice(0, 6);

  return `ESSAY-${calYear}${mm}-${code}`;
}

export interface PreviousGoalCarryover {
  goalTitle: string;
  status?: 'planned' | 'in_progress' | 'completed';
}

export function formatSubmissionStatus(status: MteSubmission['status'] | string): string {
  switch (status) {
    case 'draft':
      return 'In Progress (Draft)';
    case 'submitted':
      return 'Submitted for Mentorship';
    case 'ai_processing':
      return 'Analyzing Holistic Growth';
    case 'ai_completed':
      return 'Growth Report Ready';
    case 'ai_failed':
      return 'Report Retry Needed';
    case 'mentor_reviewed':
      return 'Mentor Reviewed';
    default:
      return String(status).replace(/_/g, ' ');
  }
}

export function evaluateEssayReadiness(params: {
  topic: string;
  booksReferenced: string;
  content: string;
  writtenInOwnWords: boolean;
  readingTitles: string[];
}): Array<{ id: string; label: string; passed: boolean; hint: string }> {
  const spacedContent = params.content.replace(/([.!?])([A-Za-z])/g, '$1 $2');
  const words = countWords(spacedContent);
  const paragraphs = spacedContent
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean).length;
  const lower = spacedContent
    .toLowerCase()
    .replace(/\blearnt\b/g, 'learned')
    .replace(/\b(becoz|becuase|becuse|bcoz|coz)\b/g, 'because')
    .replace(/\bhowver\b/g, 'however')
    .replace(/\btherefor\b/g, 'therefore');
  const hasReasoning =
    /\b(because|since|due to|therefore|however|although|though|despite|instead|for example|for instance|such as|learned|realized|understood|noticed|taught me|conclusion|going forward)\b/i.test(
      lower
    );
  const refTokens = `${params.booksReferenced} ${params.readingTitles.join(' ')}`
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length >= 4);
  const connectsReading =
    refTokens.some((t) => lower.includes(t) || (t.length >= 6 && lower.includes(t.slice(0, -2)))) ||
    /\b(book|author|chapter|video|lecture|story|biography|read|reading)\b/i.test(lower);

  return [
    {
      id: 'topic',
      label: 'Clear topic & book/video list entered',
      passed: params.topic.trim().length >= 3 && params.booksReferenced.trim().length >= 2,
      hint: 'Enter your essay topic and books/videos referenced.',
    },
    {
      id: 'length',
      label: `Thoughtful depth (${words} words, ${paragraphs} paragraph${paragraphs === 1 ? '' : 's'})`,
      passed: words >= 120 && paragraphs >= 2,
      hint: 'Aim for 150+ words organized into 2–4 clear paragraphs.',
    },
    {
      id: 'reasoning',
      label: 'Includes human reasoning, examples & reflection',
      passed: hasReasoning,
      hint: 'Add natural reasoning like "because", "for example", "however", or "I realized".',
    },
    {
      id: 'reading',
      label: 'Connects Section 6 book or video learnings inside essay',
      passed: connectsReading,
      hint: 'Mention at least one idea from a book or video you explored this month.',
    },
    {
      id: 'ownWords',
      label: 'Confirmed written in your own words',
      passed: params.writtenInOwnWords,
      hint: 'Check the own-words declaration below.',
    },
  ];
}

export function stripMarkdownTokens(text?: string): string {
  if (!text) return '';
  return text
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/(^|\s)[#*]+\s+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPlainSuggestionSteps(strategyText?: string): string[] {
  if (!strategyText) return [];
  const cleaned = stripMarkdownTokens(strategyText)
    .replace(/^Strategy(?:\s+to\s+improve)?:\s*/i, '')
    .trim();
  if (!cleaned) return [];
  const matches = cleaned
    .split(/\(\d+\)\s*|(?:^|\s)\d+\.\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return matches.length > 0 ? matches : [cleaned];
}

export function splitIntoNumberedPoints(text?: string): string[] {
  if (!text) return [];
  const rawLines = text
    .split(/\r?\n+/)
    .map((line) => stripMarkdownTokens(line))
    .filter(Boolean);

  const points: string[] = [];
  for (const line of rawLines) {
    const withoutHeader = line.replace(/^Strategy(?:\s+to\s+improve)?:\s*/i, '').trim();
    // If line contains (1) ... (2) ... or 1. ... 2. ...
    if (/\(\d+\)\s*/.test(withoutHeader) || /(?:^|\s)\d+\.\s+/.test(withoutHeader)) {
      const subItems = withoutHeader
        .split(/\(\d+\)\s*|(?:^|\s)\d+\.\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (subItems.length > 0) {
        points.push(...subItems);
        continue;
      }
    }

    // Otherwise split cleanly on sentence boundaries while keeping decimals & abbreviations intact
    const protectedText = withoutHeader
      .replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|e\.g|i\.e|etc)\./gi, '$1<DOT>')
      .replace(/(\d)\.(\d)/g, '$1<DOT>$2');
    const sentences = protectedText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.replace(/<DOT>/g, '.').trim())
      .filter(Boolean);
    points.push(...sentences);
  }

  return points.map((p) => p.replace(/^(?:\(\d+\)|\d+[.)]|[•-])\s*/, '').trim()).filter(Boolean);
}

export function cleanStudentComparisonLine(text?: string): string {
  if (!text) return '';
  return text
    .replace(/\bESSAY-[A-Z0-9-]+\s*,\s*/gi, '')
    .replace(/\s*\(\s*ESSAY-[A-Z0-9-]+\s*\)/gi, '')
    .replace(/\bESSAY-[A-Z0-9-]+\b/gi, '')
    .replace(/\(\s*,\s*/g, '(')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function filterStudentFacingPoints(points: string[]): string[] {
  const hiddenPatterns = [
    /zero scoring impact/i,
    /treated strictly with dignity/i,
    /insufficient historical evidence/i,
    /will be compared against this essay id/i,
    /first essay recorded/i,
    /sets your baseline/i,
    /no earlier essay yet/i,
    /please remember:/i,
    /thank you for putting genuine heart/i,
    /keep your natural,?\s*honest storytelling/i,
    /read your essay aloud once/i,
  ];
  return points
    .filter((p) => !hiddenPatterns.some((rx) => rx.test(p)))
    .map((p) => cleanStudentComparisonLine(p))
    .filter(Boolean);
}

export function buildLiveEssaySuggestions(params: {
  topic: string;
  booksReferenced: string;
  content: string;
  writtenInOwnWords: boolean;
  readingTitles: string[];
}): { headline: string; primarySuggestion: string; secondarySuggestion: string } {
  const spacedContent = params.content.replace(/([.!?])([A-Za-z])/g, '$1 $2');
  const words = countWords(spacedContent);
  const paragraphs = spacedContent
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const sentences = spacedContent
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const longSent = sentences.find((s) => countWords(s) > 32);
  const firstSent = sentences[0]
    ? stripMarkdownTokens(sentences[0]).slice(0, 85).replace(/\s+\S*$/, '')
    : '';
  const lastSent = sentences.length > 1
    ? stripMarkdownTokens(sentences[sentences.length - 1]).slice(0, 85).replace(/\s+\S*$/, '')
    : '';
  const lower = spacedContent.toLowerCase();
  const vagueHit = ['a lot of', 'lots of', 'very good', 'very nice', 'things like that', 'many things'].find((p) =>
    lower.includes(p)
  );
  const checks = evaluateEssayReadiness(params);
  const readingCheck = checks.find((c) => c.id === 'reading');
  const reasoningCheck = checks.find((c) => c.id === 'reasoning');
  const readingTitle = stripMarkdownTokens(params.readingTitles[0] || params.booksReferenced || 'your book or video');
  const topicLabel = stripMarkdownTokens(params.topic.trim()) || 'your chosen topic';

  if (words < 40) {
    return {
      headline: 'Start with a natural opening hook',
      primarySuggestion: `Write 2–3 lines explaining why "${topicLabel}" matters in your month.`,
      secondarySuggestion:
        `Strategy: (1) Open with why "${topicLabel}" mattered to you this month. (2) Tell 1 real moment from your week. (3) Add 1 lesson from "${readingTitle}". (4) End with 1 habit for next month.`,
    };
  }

  if (paragraphs.length < 2 || words < 140) {
    return {
      headline: 'Break your essay into 3–4 short paragraphs',
      primarySuggestion: `Split your ${words}-word draft on "${topicLabel}" into 3–4 clear paragraphs.`,
      secondarySuggestion: !readingCheck?.passed
        ? `Strategy: (1) Right after "${firstSent || topicLabel}", press Enter to start a new paragraph with 1 real incident. (2) Connect 1 lesson from "${readingTitle}" to "${topicLabel}". (3) End with 1 clear habit for next month.`
        : `Strategy: (1) Keep "${firstSent || topicLabel}" as paragraph 1. (2) Add 1 real example ("For example, this month I...") in paragraph 2. (3) End with 1 concrete habit for next month.`,
    };
  }

  if (!readingCheck?.passed) {
    return {
      headline: 'Connect your reading inside the essay',
      primarySuggestion: `Connect 1 lesson from "${readingTitle}" directly to "${topicLabel}".`,
      secondarySuggestion: `Strategy: (1) Pick 1 clear idea from "${readingTitle}". (2) Write 2 lines showing how it relates to "${topicLabel}". (3) Add 1 action you tried because of "${readingTitle}".`,
    };
  }

  if (!reasoningCheck?.passed) {
    return {
      headline: 'Explain "why" with a real example',
      primarySuggestion: `Explain why "${topicLabel}" mattered using "because" or "for example".`,
      secondarySuggestion: longSent
        ? `Strategy: (1) Right after "${firstSent}", add "because..." to explain your reason. (2) Break "${stripMarkdownTokens(longSent).slice(0, 70)}..." into two short sentences. (3) End with 1 next-month step.`
        : `Strategy: (1) Right after "${firstSent}", add 1 real "For example, this month I..." story. (2) Mention 1 honest difficulty you faced. (3) End with 1 clear lesson.`,
    };
  }

  if (longSent) {
    return {
      headline: 'Make long sentences shorter',
      primarySuggestion: `Split your longest sentence in "${topicLabel}" into two shorter lines.`,
      secondarySuggestion: !params.writtenInOwnWords
        ? `Strategy: (1) Break "${stripMarkdownTokens(longSent).slice(0, 75)}..." into two shorter sentences. (2) Link your ending ("${lastSent || topicLabel}") back to 1 next-month habit. (3) Tick the own-words box below.`
        : `Strategy: (1) Break "${stripMarkdownTokens(longSent).slice(0, 75)}..." into two shorter sentences. (2) Keep your ending ("${lastSent || topicLabel}") tied to 1 concrete action for next month.`,
    };
  }

  if (vagueHit) {
    return {
      headline: 'Use specific details from your week',
      primarySuggestion: `Replace "${vagueHit}" in "${topicLabel}" with one exact detail from your month.`,
      secondarySuggestion:
        `Strategy: (1) Swap "${vagueHit}" for 1 real incident or number from your week. (2) Check that your ending ("${lastSent || topicLabel}") states 1 next-month action.`,
    };
  }

  return {
    headline: 'Clear, thoughtful essay ready to submit',
    primarySuggestion: `Your essay on "${topicLabel}" reads clearly and connects nicely with "${readingTitle}".`,
    secondarySuggestion: !params.writtenInOwnWords
      ? `Strategy: (1) Review your ending ("${lastSent || topicLabel}") to make sure it includes 1 next-month step. (2) Tick the own-words box below to submit.`
      : `Strategy: (1) Right after "${firstSent || topicLabel}", confirm your example feels specific to this month. (2) Optionally add 1 "At first..., yet I noticed..." contrast line before "${lastSent || 'your ending'}".`,
  };
}

export function createEmptyMteDraft(params: {
  id: string;
  studentId: string;
  studentName: string;
  assignedMentorId?: string;
  cycleId: string;
  academicYear: string;
  month: number;
  monthLabel: string;
  previousGoals?: Array<string | PreviousGoalCarryover>;
}): Omit<MteSubmission, 'createdAt' | 'updatedAt'> {
  return {
    id: params.id,
    studentId: params.studentId,
    studentName: params.studentName,
    assignedMentorId: params.assignedMentorId || '',
    cycleId: params.cycleId,
    academicYear: params.academicYear,
    month: params.month,
    monthLabel: params.monthLabel,
    status: 'draft',
    completedSections: [],
    xpEarned: 0,
    aiJobStatus: 'idle',
    aiJobError: '',
    submittedAt: '',
    academicProgress: {
      subjects: [{ subjectName: '', selfAssessment: 7, justification: '' }],
      vacationOrStudyPlanNotes: '',
      realLifeProjectTitle: '',
      realLifeProjectProgress: '',
      extraEnglishActivities: '',
      extraEnglishReflection: '',
    },
    coCurricular: {
      activities: [{ activityName: '', category: 'Sports / Cultural / Club', participationAndProgress: '' }],
      overallPlan: '',
    },
    financialRequirements: {
      hasRequirement: false,
      entries: [
        { monthWindow: 'Month 1', purpose: '', amountInr: 0, notes: '' },
        { monthWindow: 'Month 2', purpose: '', amountInr: 0, notes: '' },
        { monthWindow: 'Month 3', purpose: '', amountInr: 0, notes: '' },
      ],
      earlierReceiptsSubmittedDate: '',
      voucherRemarks: '',
    },
    difficulties: {
      hasDifficultiesToShare: false,
      socialOrFamilyDifficulties: '',
      academicOrOtherDifficulties: '',
      supportRequired: '',
    },
    examResults: {
      noExamsThisMonth: false,
      exams: [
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
    readingRecords: {
      ladderItems: [{ title: '', mediaType: 'Book', isLadder: true, ladderStatus: 'In Progress', reviewSummary: '' }],
      otherItems: [{ title: '', mediaType: 'Book', isLadder: false, ladderStatus: 'Completed', reviewSummary: '' }],
    },
    habits: {
      exerciseRoutine: '',
      exerciseDaysPerWeek: 3,
      sleepSchedule: '',
      averageSleepHours: 7,
      eatHabits: '',
      overallHabitReflection: '',
    },
    socialLearning: {
      connections: [{ personNameOrInitials: '', context: '', whatYouLearnt: '' }],
    },
    essay: {
      essayId: generateUniqueEssayId({
        submissionId: params.id,
        studentId: params.studentId,
        academicYear: params.academicYear,
        month: params.month,
      }),
      topic: '',
      booksReferenced: '',
      content: '',
      wordCount: 0,
      writtenInOwnWords: false,
    },
    actionPlan: {
      previousMonthGoalsReview: (params.previousGoals || []).map((goalItem) => {
        const goalTitle = typeof goalItem === 'string' ? goalItem : goalItem.goalTitle;
        const status = typeof goalItem === 'string' ? undefined : goalItem.status;
        const completionStatus: 'Completed' | 'Partially Completed' | 'Not Completed' =
          status === 'completed'
            ? 'Completed'
            : status === 'planned'
            ? 'Not Completed'
            : 'Partially Completed';
        return {
          previousGoal: goalTitle,
          completionStatus,
          reflection: '',
        };
      }),
      comingMonthGoals: [{ goalTitle: '', category: 'Academic', measurableStep: '', targetDate: '', status: 'planned' }],
    },
  };
}

export function evaluateCompletedSections(sub: Partial<MteSubmission>): {
  completedSections: number[];
  xpEarned: number;
} {
  const completed: number[] = [];

  if (
    sub.academicProgress &&
    sub.academicProgress.subjects.some((s) => s.subjectName.trim().length > 0 && s.justification.trim().length >= 5) &&
    sub.academicProgress.realLifeProjectTitle.trim().length >= 2 &&
    sub.academicProgress.extraEnglishActivities.trim().length >= 3
  ) {
    completed.push(1);
  }

  if (
    sub.coCurricular &&
    (sub.coCurricular.overallPlan.trim().length >= 3 ||
      sub.coCurricular.activities.some((a) => a.activityName.trim().length >= 2))
  ) {
    completed.push(2);
  }

  if (
    sub.financialRequirements &&
    (!sub.financialRequirements.hasRequirement ||
      sub.financialRequirements.entries.some((e) => e.purpose.trim().length > 0) ||
      sub.financialRequirements.earlierReceiptsSubmittedDate.trim().length > 0)
  ) {
    completed.push(3);
  }

  if (
    sub.difficulties &&
    (!sub.difficulties.hasDifficultiesToShare ||
      sub.difficulties.socialOrFamilyDifficulties.trim().length > 0 ||
      sub.difficulties.academicOrOtherDifficulties.trim().length > 0 ||
      sub.difficulties.supportRequired.trim().length > 0)
  ) {
    completed.push(4);
  }

  if (
    sub.examResults &&
    (sub.examResults.noExamsThisMonth ||
      sub.examResults.exams.some((e) => e.examName.trim().length > 0 && e.marksOrGrade.trim().length > 0))
  ) {
    completed.push(5);
  }

  if (
    sub.readingRecords &&
    (sub.readingRecords.ladderItems.some((i) => i.title.trim().length > 0) ||
      sub.readingRecords.otherItems.some((i) => i.title.trim().length > 0))
  ) {
    completed.push(6);
  }

  if (
    sub.habits &&
    sub.habits.exerciseRoutine.trim().length >= 3 &&
    sub.habits.sleepSchedule.trim().length >= 3 &&
    sub.habits.eatHabits.trim().length >= 3
  ) {
    completed.push(7);
  }

  if (
    sub.socialLearning &&
    sub.socialLearning.connections.some((c) => c.personNameOrInitials.trim().length > 0 && c.whatYouLearnt.trim().length >= 5)
  ) {
    completed.push(8);
  }

  if (
    sub.essay &&
    sub.essay.topic.trim().length >= 3 &&
    sub.essay.content.trim().length >= 100 &&
    sub.essay.writtenInOwnWords
  ) {
    completed.push(9);
  }

  if (
    sub.actionPlan &&
    sub.actionPlan.comingMonthGoals.some((g) => g.goalTitle.trim().length >= 3 && g.measurableStep.trim().length >= 3)
  ) {
    completed.push(10);
  }

  if (sub.status === 'mentor_reviewed' || Boolean(sub.mentorCommentsSummary)) {
    completed.push(11);
  }

  // Strictly sum XP ONLY for non-sensitive educational missions (Sections 3 and 4 have xpValue === 0)
  let xpEarned = 0;
  for (const mission of MTE_MISSIONS) {
    if (completed.includes(mission.sectionNumber)) {
      xpEarned += mission.xpValue;
    }
  }

  return { completedSections: completed, xpEarned };
}

export type GrowthDimensionKey =
  | 'essayScore'
  | 'academicScore'
  | 'intellectualScore'
  | 'communicationScore'
  | 'readingScore'
  | 'personalScore'
  | 'mentorOverallScore';

export type GrowthDirection = 'increasing' | 'decreasing' | 'steady' | 'baseline';

export interface GrowthDimensionDefinition {
  key: GrowthDimensionKey;
  label: string;
  color: string;
}

export const GROWTH_DIMENSIONS: GrowthDimensionDefinition[] = [
  { key: 'essayScore', label: 'Essay', color: '#B4690E' },
  { key: 'academicScore', label: 'Academic', color: '#0F5C4D' },
  { key: 'intellectualScore', label: 'Intellectual', color: '#2563EB' },
  { key: 'communicationScore', label: 'Communication', color: '#0891B2' },
  { key: 'readingScore', label: 'Reading', color: '#059669' },
  { key: 'personalScore', label: 'Habits', color: '#7C3AED' },
];

export interface GrowthDimensionComparison {
  key: GrowthDimensionKey;
  label: string;
  color: string;
  currentScore: number;
  previousScore: number | null;
  delta: number | null;
  direction: GrowthDirection;
}

export interface GrowthTrendRow {
  submissionId: string;
  monthLabel: string;
  academicYear: string;
  month: number;
  essayScore: number;
  academicScore: number;
  intellectualScore: number;
  communicationScore: number;
  readingScore: number;
  personalScore: number;
  mentorOverallScore?: number;
  deltas: Partial<Record<GrowthDimensionKey, { delta: number | null; direction: GrowthDirection }>>;
}

function roundOneDecimal(value: number): number {
  const rounded = Number(value.toFixed(1));
  return rounded === 0 ? 0 : rounded;
}

function resolveDirection(current: number, previous: number | null): {
  delta: number | null;
  direction: GrowthDirection;
} {
  if (previous === null) {
    return { delta: null, direction: 'baseline' };
  }
  const delta = roundOneDecimal(current - previous);
  const direction: GrowthDirection =
    delta > 0 ? 'increasing' : delta < 0 ? 'decreasing' : 'steady';
  return { delta, direction };
}

export function buildGrowthComparisonData(
  metrics: GrowthMetric[],
  options?: { currentSubmissionId?: string; previousSubmissionId?: string }
): {
  sortedMetrics: GrowthMetric[];
  previousMetric: GrowthMetric | null;
  currentMetric: GrowthMetric | null;
  dimensions: GrowthDimensionComparison[];
  increasingCount: number;
  decreasingCount: number;
  steadyCount: number;
  trendRows: GrowthTrendRow[];
} {
  const sortedMetrics = [...metrics].sort(
    (a, b) =>
      cycleSortTimestamp(a.academicYear, a.month) -
      cycleSortTimestamp(b.academicYear, b.month)
  );

  if (sortedMetrics.length === 0) {
    return {
      sortedMetrics: [],
      previousMetric: null,
      currentMetric: null,
      dimensions: [],
      increasingCount: 0,
      decreasingCount: 0,
      steadyCount: 0,
      trendRows: [],
    };
  }

  const currentIdx = options?.currentSubmissionId
    ? sortedMetrics.findIndex((m) => m.submissionId === options.currentSubmissionId)
    : sortedMetrics.length - 1;
  const resolvedCurrentIdx = currentIdx >= 0 ? currentIdx : sortedMetrics.length - 1;
  const currentMetric = sortedMetrics[resolvedCurrentIdx];

  let previousMetric: GrowthMetric | null = null;
  if (options?.previousSubmissionId) {
    const prevIdx = sortedMetrics.findIndex((m) => m.submissionId === options.previousSubmissionId);
    if (prevIdx >= 0 && prevIdx !== resolvedCurrentIdx) {
      previousMetric = sortedMetrics[prevIdx];
    }
  }
  if (!previousMetric && resolvedCurrentIdx > 0) {
    previousMetric = sortedMetrics[resolvedCurrentIdx - 1];
  }

  const activeDefinitions: GrowthDimensionDefinition[] = [...GROWTH_DIMENSIONS];
  if (typeof currentMetric.mentorOverallScore === 'number') {
    activeDefinitions.push({
      key: 'mentorOverallScore',
      label: 'Mentor Rating',
      color: '#DB2777',
    });
  }

  const dimensions: GrowthDimensionComparison[] = activeDefinitions.map((def) => {
    const rawCur = currentMetric[def.key];
    const currentScore = roundOneDecimal(typeof rawCur === 'number' ? rawCur : 0);
    const rawPrev = previousMetric ? previousMetric[def.key] : undefined;
    const previousScore =
      previousMetric && typeof rawPrev === 'number' ? roundOneDecimal(rawPrev) : null;
    const { delta, direction } = resolveDirection(currentScore, previousScore);

    return {
      key: def.key,
      label: def.label,
      color: def.color,
      currentScore,
      previousScore,
      delta,
      direction,
    };
  });

  const increasingCount = dimensions.filter((d) => d.direction === 'increasing').length;
  const decreasingCount = dimensions.filter((d) => d.direction === 'decreasing').length;
  const steadyCount = dimensions.filter((d) => d.direction === 'steady').length;

  const trendRows: GrowthTrendRow[] = sortedMetrics.map((m, idx) => {
    const prev = idx > 0 ? sortedMetrics[idx - 1] : null;
    const deltas: Partial<Record<GrowthDimensionKey, { delta: number | null; direction: GrowthDirection }>> = {};
    for (const def of GROWTH_DIMENSIONS) {
      const curVal = roundOneDecimal(Number(m[def.key] ?? 0));
      const prevVal = prev ? roundOneDecimal(Number(prev[def.key] ?? 0)) : null;
      deltas[def.key] = resolveDirection(curVal, prevVal);
    }
    if (typeof m.mentorOverallScore === 'number') {
      const prevMentor =
        prev && typeof prev.mentorOverallScore === 'number'
          ? roundOneDecimal(prev.mentorOverallScore)
          : null;
      deltas.mentorOverallScore = resolveDirection(roundOneDecimal(m.mentorOverallScore), prevMentor);
    }

    return {
      submissionId: m.submissionId,
      monthLabel: m.monthLabel,
      academicYear: m.academicYear,
      month: m.month,
      essayScore: roundOneDecimal(m.essayScore),
      academicScore: roundOneDecimal(m.academicScore),
      intellectualScore: roundOneDecimal(m.intellectualScore),
      communicationScore: roundOneDecimal(m.communicationScore),
      readingScore: roundOneDecimal(m.readingScore),
      personalScore: roundOneDecimal(m.personalScore),
      ...(typeof m.mentorOverallScore === 'number'
        ? { mentorOverallScore: roundOneDecimal(m.mentorOverallScore) }
        : {}),
      deltas,
    };
  });

  return {
    sortedMetrics,
    previousMetric,
    currentMetric,
    dimensions,
    increasingCount,
    decreasingCount,
    steadyCount,
    trendRows,
  };
}

