import { describe, expect, it } from 'vitest';
import {
  aiAnalysisRequestSchema,
  mentorFeedbackSchema,
  mentoringSessionSchema,
  mteCycleSchema,
  mteMessageSchema,
  mteSubmissionValidationSchema,
  studentPasswordLoginSchema,
  studentPasswordRegisterSchema,
  studentQuickEntrySchema,
  studentRegistrationSchema,
  supportStatusUpdateSchema,
} from '../src/lib/validation.ts';
import {
  buildCyclePreset,
  buildGrowthComparisonData,
  buildLiveEssaySuggestions,
  cleanStudentComparisonLine,
  countWords,
  createEmptyMteDraft,
  cycleSortTimestamp,
  evaluateCompletedSections,
  evaluateEssayReadiness,
  extractPlainSuggestionSteps,
  filterStudentFacingPoints,
  formatSubmissionStatus,
  generateUniqueEssayId,
  getLiveCyclePreset,
  MTE_MISSIONS,
  splitIntoNumberedPoints,
} from '../src/lib/mte-utils.ts';

describe('Guruji Education Foundation — MTE & Validation Tests', () => {
  it('defines all 11 official Monthly Thinking Exercise sections', () => {
    expect(MTE_MISSIONS).toHaveLength(11);
    expect(MTE_MISSIONS.map((m) => m.sectionNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('never rewards XP for disclosing financial needs (Section 3) or personal difficulties (Section 4)', () => {
    const sec3 = MTE_MISSIONS.find((m) => m.sectionNumber === 3);
    const sec4 = MTE_MISSIONS.find((m) => m.sectionNumber === 4);
    expect(sec3?.xpValue).toBe(0);
    expect(sec4?.xpValue).toBe(0);

    const draft = createEmptyMteDraft({
      id: 'mte_stu1_cycle1',
      studentId: 'stu1',
      studentName: 'Aarav Kulkarni',
      cycleId: 'cycle1',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });

    // Fill only Section 3 & Section 4
    draft.financialRequirements.hasRequirement = true;
    draft.financialRequirements.entries[0].purpose = 'Hostel fee';
    draft.financialRequirements.entries[0].amountInr = 12000;
    draft.difficulties.hasDifficultiesToShare = true;
    draft.difficulties.socialOrFamilyDifficulties = 'Family medical expense';

    const result = evaluateCompletedSections(draft);
    expect(result.completedSections).toContain(3);
    expect(result.completedSections).toContain(4);
    expect(result.xpEarned).toBe(0);
  });

  it('awards XP only for educational reflection sections and computes word counts accurately', () => {
    const draft = createEmptyMteDraft({
      id: 'mte_stu1_cycle1',
      studentId: 'stu1',
      studentName: 'Aarav Kulkarni',
      cycleId: 'cycle1',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });

    draft.academicProgress.subjects[0] = {
      subjectName: 'Algorithms',
      selfAssessment: 8,
      justification: 'Solved graph traversal problems consistently this month.',
    };
    draft.academicProgress.realLifeProjectTitle = 'Solar Irrigation Sensor';
    draft.academicProgress.realLifeProjectProgress = 'Completed prototype circuit testing.';
    draft.academicProgress.extraEnglishActivities = 'Read 10 editorial articles and summarized them.';

    draft.essay.topic = 'Resilience Through Reading';
    draft.essay.booksReferenced = 'Wings of Fire';
    draft.essay.content =
      'Reading biographies taught me that setbacks are essential chapters of growth. When I connected these lessons to my own engineering lab experiments this month, I learned how patience turns confusion into clarity.';
    draft.essay.wordCount = countWords(draft.essay.content);
    draft.essay.writtenInOwnWords = true;

    const result = evaluateCompletedSections(draft);
    expect(result.completedSections).toContain(1);
    expect(result.completedSections).toContain(9);
    expect(result.xpEarned).toBe(100); // 40 (Sec 1) + 60 (Sec 9)
  });

  it('rejects essay submissions missing own-words confirmation or below minimum length', () => {
    const draft = createEmptyMteDraft({
      id: 'mte_stu1_cycle1',
      studentId: 'stu1',
      studentName: 'Aarav Kulkarni',
      cycleId: 'cycle1',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });

    const parsed = mteSubmissionValidationSchema.safeParse({
      academicProgress: draft.academicProgress,
      coCurricular: draft.coCurricular,
      financialRequirements: draft.financialRequirements,
      difficulties: draft.difficulties,
      examResults: draft.examResults,
      readingRecords: draft.readingRecords,
      habits: draft.habits,
      socialLearning: draft.socialLearning,
      essay: {
        topic: 'Test',
        booksReferenced: 'Book',
        content: 'Too short',
        wordCount: 2,
        writtenInOwnWords: false,
      },
      actionPlan: draft.actionPlan,
    });
    expect(parsed.success).toBe(false);
  });

  it('validates student registration, mentor feedback, cycle creation, and AI job schemas', () => {
    expect(
      studentRegistrationSchema.safeParse({
        fullName: 'Priya Sharma',
        institution: 'SGGS Institute',
        courseOrGrade: 'B.Tech CSE',
        academicYear: '2026-2027',
      }).success
    ).toBe(true);

    expect(
      mentorFeedbackSchema.safeParse({
        ratings: {
          academic: 8,
          intellectual: 8,
          communication: 7,
          personalHabits: 8,
          reading: 9,
          essay: 8,
          overall: 8,
        },
        observations: 'Consistent progress across academic subjects and essay structure.',
        published: true,
      }).success
    ).toBe(true);

    expect(
      mteCycleSchema.safeParse({
        academicYear: '2026-2027',
        month: 11,
        monthLabel: 'November 2026',
        title: 'Monthly Thinking Exercise — November 2026',
        status: 'published',
        dueDate: '2026-11-30',
      }).success
    ).toBe(true);

    expect(
      aiAnalysisRequestSchema.safeParse({
        submissionId: 'mte_stu1_cycle1',
        model: 'guruji-mentor-v1',
        studentProfile: {
          fullName: 'Priya Sharma',
          institution: 'SGGS Institute',
          courseOrGrade: 'B.Tech CSE',
          academicYear: '2026-2027',
        },
        currentSubmission: {},
      }).success
    ).toBe(true);
  });

  it('generates full-essay and 11-section personalized feedback using the built-in AI engine without external API keys', async () => {
    const { runMteAiAnalysis } = await import('../server/ai-engine.ts');
    const draft = createEmptyMteDraft({
      id: 'mte_priya_cycle11',
      studentId: 'stu_priya',
      studentName: 'Priya Sharma',
      cycleId: 'cycle_202611',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });

    draft.academicProgress.subjects = [
      {
        subjectName: 'Data Structures',
        selfAssessment: 8,
        justification: 'Implemented AVL trees and solved 25 graph traversal problems.',
      },
      {
        subjectName: 'Discrete Mathematics',
        selfAssessment: 6,
        justification: 'Need more practice on combinatorics proofs.',
      },
    ];
    draft.academicProgress.realLifeProjectTitle = 'Campus Water Quality Sensor';
    draft.academicProgress.realLifeProjectProgress =
      'Calibrated turbidity sensor and logged daily readings in Python.';
    draft.academicProgress.extraEnglishActivities = 'Read 8 editorial articles and practiced speaking.';
    draft.coCurricular.overallPlan = 'Coordinated college robotics workshop for 40 juniors.';
    draft.financialRequirements.hasRequirement = true;
    draft.financialRequirements.entries[0] = {
      monthWindow: 'Dec 2026',
      purpose: 'Semester Exam Fee',
      amountInr: 4500,
      notes: 'Official college receipt attached.',
    };
    draft.readingRecords.ladderItems = [
      {
        title: 'Wings of Fire',
        mediaType: 'Book',
        isLadder: true,
        ladderStatus: 'Completed',
        reviewSummary: 'Learned how perseverance and teamwork overcome technical setbacks.',
      },
    ];
    draft.habits.exerciseDaysPerWeek = 5;
    draft.habits.averageSleepHours = 7.5;
    draft.socialLearning.connections = [
      {
        personNameOrInitials: 'Rohan M.',
        context: 'Lab partner',
        whatYouLearnt: 'Systematic debugging steps before replacing hardware wires.',
      },
    ];
    draft.essay = {
      topic: 'Learning Resilience from Setbacks',
      booksReferenced: 'Wings of Fire',
      content:
        'Setbacks in engineering labs used to discourage me quickly. However, reading Wings of Fire showed me that failure is feedback rather than a verdict. Because our Campus Water Quality Sensor gave noisy readings at first, I tested each resistor step by step with Rohan. Therefore, I learned that patience, daily study habits, and honest reflection turn confusion into clarity. In conclusion, consistent effort matters far more than instant perfection.',
      wordCount: 70,
      writtenInOwnWords: true,
    };
    draft.actionPlan.comingMonthGoals = [
      {
        goalTitle: 'Master Combinatorics Proofs',
        category: 'Academic',
        measurableStep: 'Solve 15 discrete math problems every week',
        targetDate: '2026-12-20',
        status: 'planned',
      },
    ];

    const baselineResult = await runMteAiAnalysis({
      model: 'guruji-mentor-v1',
      studentProfile: {
        fullName: 'Priya Sharma',
        institution: 'SGGS Institute',
        courseOrGrade: 'B.Tech CSE',
        academicYear: '2026-2027',
      },
      currentSubmission: draft as unknown as Record<string, unknown>,
      historicalSubmissions: [],
      previousReports: [],
      previousMentorFeedback: [],
    });

    expect(baselineResult.modelUsed).toBe('guruji-mentor-v1');
    expect(baselineResult.structuredAnalysis.academicDevelopment.verdict).toBe(
      'Insufficient historical evidence'
    );
    expect(baselineResult.structuredAnalysis.essayEvaluation.overallEssayScore).toBeGreaterThan(5);
    expect(baselineResult.narrativeReport.monthlyEssayEvaluation).toContain('Learning Resilience from Setbacks');
    expect(baselineResult.narrativeReport.academicDevelopment).toContain('Campus Water Quality Sensor');
    expect(baselineResult.narrativeReport.overallGrowthReflection).toContain('zero scoring impact');
    expect(baselineResult.structuredAnalysis.improvementAreas.length).toBeGreaterThanOrEqual(1);

    // Also verify longitudinal mode compares against historical submissions
    const deepFollowup = await runMteAiAnalysis({
      model: 'guruji-mentor-deep',
      studentProfile: {
        fullName: 'Priya Sharma',
        institution: 'SGGS Institute',
        courseOrGrade: 'B.Tech CSE',
        academicYear: '2026-2027',
      },
      currentSubmission: draft as unknown as Record<string, unknown>,
      historicalSubmissions: [
        {
          ...draft,
          monthLabel: 'October 2026',
          essay: { ...draft.essay, wordCount: 40 },
          habits: { ...draft.habits, exerciseDaysPerWeek: 2 },
        },
      ],
      previousReports: [
        {
          monthLabel: 'October 2026',
          structuredAnalysis: {
            academicDevelopment: { scoreOutOf10: 6.2 },
            intellectualDevelopment: { scoreOutOf10: 6.0 },
            communicationAndSocial: { scoreOutOf10: 6.5 },
            personalDevelopment: { scoreOutOf10: 6.0 },
            readingAndKnowledge: { scoreOutOf10: 6.2 },
          },
        },
      ],
      previousMentorFeedback: [],
    });

    expect(deepFollowup.modelUsed).toBe('guruji-mentor-deep');
    expect(deepFollowup.structuredAnalysis.academicDevelopment.verdict).not.toBe(
      'Insufficient historical evidence'
    );
    expect(deepFollowup.narrativeReport.comparisonWithPreviousMte).toContain('October 2026');
  });

  it('formats mission-aligned submission statuses without technical AI jargon', () => {
    expect(formatSubmissionStatus('draft')).toBe('In Progress (Draft)');
    expect(formatSubmissionStatus('submitted')).toBe('Submitted for Mentorship');
    expect(formatSubmissionStatus('ai_processing')).toBe('Analyzing Holistic Growth');
    expect(formatSubmissionStatus('ai_completed')).toBe('Growth Report Ready');
    expect(formatSubmissionStatus('ai_completed')).not.toMatch(/ai completed/i);
    expect(formatSubmissionStatus('mentor_reviewed')).toBe('Mentor Reviewed');
    expect(formatSubmissionStatus('ai_failed')).toBe('Report Retry Needed');
  });

  it('evaluates Section 9 essay readiness checklist and carries over mid-month goal statuses', () => {
    const checks = evaluateEssayReadiness({
      topic: 'Learning Resilience from Setbacks',
      booksReferenced: 'Wings of Fire',
      content:
        'Reading Wings of Fire helped me reflect on patience in engineering.\n\nBecause our lab sensor failed repeatedly, I learned to document each step carefully and ask thoughtful questions before changing hardware.',
      writtenInOwnWords: true,
      readingTitles: ['Wings of Fire'],
    });
    expect(checks).toHaveLength(5);
    expect(checks.find((c) => c.id === 'topic')?.passed).toBe(true);
    expect(checks.find((c) => c.id === 'reasoning')?.passed).toBe(true);
    expect(checks.find((c) => c.id === 'reading')?.passed).toBe(true);
    expect(checks.find((c) => c.id === 'ownWords')?.passed).toBe(true);
    expect(checks.find((c) => c.id === 'length')?.passed).toBe(false); // < 120 words

    const nextDraft = createEmptyMteDraft({
      id: 'mte_stu1_cycle12',
      studentId: 'stu1',
      studentName: 'Priya Sharma',
      cycleId: 'cycle_202612',
      academicYear: '2026-2027',
      month: 12,
      monthLabel: 'December 2026',
      previousGoals: [
        { goalTitle: 'Master Combinatorics', status: 'completed' },
        { goalTitle: 'Practice English Reading', status: 'in_progress' },
        { goalTitle: 'Run 3x Weekly', status: 'planned' },
      ],
    });
    expect(nextDraft.actionPlan.previousMonthGoalsReview.map((g) => g.completionStatus)).toEqual([
      'Completed',
      'Partially Completed',
      'Not Completed',
    ]);
  });

  it('validates mentoring sessions, MTE Q&A messages, and support status updates', () => {
    expect(
      mentoringSessionSchema.safeParse({
        studentId: 'stu_123',
        sessionDate: '2026-11-22',
        mode: 'Video Call',
        summary: 'Reviewed exam prep plan and reading habits for December.',
        nextFollowUpDate: '2026-12-05',
      }).success
    ).toBe(true);

    expect(mteMessageSchema.safeParse({ message: 'Can we review my Section 10 action steps?' }).success).toBe(true);
    expect(mteMessageSchema.safeParse({ message: 'x' }).success).toBe(false);

    expect(
      supportStatusUpdateSchema.safeParse({
        financialStatus: 'approved',
        difficultyStatus: 'addressed',
        adminNote: 'Hostel stipend approved for December.',
      }).success
    ).toBe(true);
  });

  it('recognizes natural human language via built-in NLP and always puts Essay-based suggestions first at the top', async () => {
    const { analyzeEssayWithNlp, analyzeHumanContextNlp } = await import('../server/nlp-engine.ts');
    const { runMteAiAnalysis } = await import('../server/ai-engine.ts');

    const nlpDiag = analyzeEssayWithNlp({
      topic: 'Overcoming Exam Stress with Consistency',
      booksReferenced: 'Atomic Habits',
      content:
        "I didn't think small routines mattered when I felt overwhelmed by backlog and exam pressure.\n\nHowever, I learnt from reading Atomic Habits that consistent 25-minute blocks work better than waiting for motivation. For example, last week I revised discrete math daily and noticed real clarity.",
      readingTitles: ['Atomic Habits'],
      deepMode: true,
    });

    expect(nlpDiag.matchedTopicStems.length).toBeGreaterThanOrEqual(2);
    expect(nlpDiag.hasBookReferenceInEssay).toBe(true);
    expect(nlpDiag.causalMatches.length + nlpDiag.contrastMatches.length + nlpDiag.exampleMatches.length).toBeGreaterThanOrEqual(2);

    const ctx = analyzeHumanContextNlp({
      textSamples: [
        'Honestly I felt anxious before my viva and distracted by mobile phone at night, but I am not afraid anymore and plan to practice daily.',
      ],
      essayText:
        "I didn't think small routines mattered when I felt overwhelmed by exam pressure. However, I learnt from Atomic Habits that consistent blocks work.",
      projectText: 'Consistent daily revision tracker app',
      readingText: 'Atomic Habits consistent routines',
    });
    expect(ctx.themes.length).toBeGreaterThanOrEqual(1);
    expect(ctx.humanCareAreas.length).toBeGreaterThanOrEqual(1);
    expect(ctx.essayToReadingOverlap).toBeGreaterThan(0);

    const draft = createEmptyMteDraft({
      id: 'mte_essay_first',
      studentId: 'stu_nlp',
      studentName: 'Aarav Kulkarni',
      cycleId: 'cycle_202611',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });
    draft.academicProgress.subjects = [
      { subjectName: 'Physics', selfAssessment: 5, justification: 'Struggled with electromagnetism derivations.' },
    ];
    draft.academicProgress.realLifeProjectTitle = 'Solar Dryer';
    draft.academicProgress.realLifeProjectProgress = 'Tested airflow and logged temperatures.';
    draft.academicProgress.extraEnglishActivities = 'Read daily news articles.';
    draft.essay = {
      topic: 'Patience in Engineering',
      booksReferenced: 'Wings of Fire',
      content:
        "I used to feel impatient whenever an experiment failed. Because I read Wings of Fire, I realized setbacks teach patience and discipline in the lab.",
      wordCount: 25,
      writtenInOwnWords: true,
    };

    const result = await runMteAiAnalysis({
      model: 'guruji-mentor-v1',
      studentProfile: {
        fullName: 'Aarav Kulkarni',
        institution: 'SGGS Institute',
        courseOrGrade: 'B.Tech',
        academicYear: '2026-2027',
      },
      currentSubmission: draft as unknown as Record<string, unknown>,
      historicalSubmissions: [],
      previousReports: [],
      previousMentorFeedback: [],
    });

    // Essay-based improvement & recommendation MUST always be first at index 0 in natural human language
    expect(result.structuredAnalysis.improvementAreas[0].areaTitle.toLowerCase()).toContain('essay');
    expect(result.structuredAnalysis.specificRecommendations[0].toLowerCase()).toContain('essay');
    expect(result.narrativeReport.personalizedRecommendations).toMatch(/^1\.\s+For your essay/i);
    expect(result.narrativeReport.overallGrowthReflection).toContain('Aarav');
  });

  it('provides real-time Section 9 essay suggestions and detects advanced NLP style diagnostics', async () => {
    const { analyzeHumanText } = await import('../server/nlp-engine.ts');

    const shortDraft = buildLiveEssaySuggestions({
      topic: 'Discipline in Engineering',
      booksReferenced: 'Deep Work',
      content: 'Discipline matters in college every day.',
      writtenInOwnWords: false,
      readingTitles: ['Deep Work'],
    });
    expect(shortDraft.headline).toContain('opening hook');
    expect(shortDraft.primarySuggestion).toContain('Discipline in Engineering');

    const missingBookDraft = buildLiveEssaySuggestions({
      topic: 'Discipline in Engineering',
      booksReferenced: 'Deep Work',
      content:
        'Staying focused during semester projects feels challenging when notifications interrupt every fifteen minutes after evening labs and dinner. Many evenings passed while I checked messages instead of solving differential equations or testing hardware prototypes at my study table.\n\nTherefore, I started keeping my mobile phone outside my hostel desk for forty minutes each evening after dinner. For example, yesterday I finished two circuit diagrams and three lab calculations without checking messages once. Even though I felt restless during the first ten minutes, keeping a written checklist beside my notebook kept my attention steady until midnight and helped me finish every assignment calmly.\n\nMoving forward, I want to guard this forty-minute quiet window every weekday so my semester revision becomes calmer, steadier, and far more reliable before final examinations begin. Building daily discipline in small hostel steps gives me confidence when difficult technical subjects arrive next semester.',
      writtenInOwnWords: true,
      readingTitles: ['Deep Work'],
    });
    expect(missingBookDraft.headline).toContain('reading');
    expect(missingBookDraft.primarySuggestion).toContain('Deep Work');

    const longSentenceDraft = buildLiveEssaySuggestions({
      topic: 'Discipline in Engineering',
      booksReferenced: 'Deep Work',
      content:
        'Reading Deep Work changed how I plan my evening revision schedule after college lectures. Earlier this semester, I sat at my desk for long hours without tracking what actually got finished across my engineering subjects, weekly problem sets, and laboratory preparation tasks.\n\nBecause I used to switch constantly between mobile notifications, extra browser tabs, and lab notebooks every few minutes, I noticed that even two hours of sitting at my hostel table produced very little real understanding, which frustrated me badly before viva sessions and made me doubt my entire preparation plan.\n\nHowever, once I applied scheduled focus blocks from Deep Work for thirty minutes at a time, my clarity improved quickly across mathematics and circuits. Going forward, I plan to keep single-task study blocks every evening before dinner so technical topics stay fresh, my confidence keeps growing steadily, and semester examinations feel calm, structured, and genuinely manageable.',
      writtenInOwnWords: true,
      readingTitles: ['Deep Work'],
    });
    expect(longSentenceDraft.headline.toLowerCase()).toContain('short');

    const styleDiag = analyzeHumanText(
      'Earlier this month, I watched a lot of videos and did very good work on things like that.\n\nBecause the lab report was written by our team after testing three moisture sensors across wet and dry soil trays, however, I noticed how checking every single wire carefully prevented measurement errors during the live demonstration for our mentors.',
      'Careful Engineering'
    );
    expect(styleDiag.vagueFillersFound).toContain('a lot of');
    expect(styleDiag.vagueFillersFound).toContain('very good');
    expect(styleDiag.passiveCueCount).toBeGreaterThanOrEqual(1);
    expect(styleDiag.readabilityGrade).toBeGreaterThanOrEqual(4);
    expect(styleDiag.readabilityGrade).toBeLessThanOrEqual(16);
    expect(styleDiag.hasDevelopedMiddleBody).toBe(true);
    expect(shortDraft.secondarySuggestion).toContain('Strategy:');
    expect(missingBookDraft.secondarySuggestion).toContain('Strategy:');
    expect(longSentenceDraft.secondarySuggestion).toContain('Strategy:');
  });

  it('generates ONLY essay-based suggestions with clear improvement strategies and excludes all non-essay section suggestions', async () => {
    const { buildFilledSectionSuggestions, analyzeEssayWithNlp } = await import('../server/nlp-engine.ts');

    const essayTopic = 'Focus Over Distractions';
    const booksReferenced = 'Deep Work';
    const essayContent =
      'Staying focused in hostel rooms is hard when mobile reels pull attention away every evening.\n\nBecause I read Deep Work, I started keeping my phone outside my desk for thirty minutes after dinner. Yesterday I finished two circuit numericals without rushing.';

    const essayDiag = analyzeEssayWithNlp({
      topic: essayTopic,
      booksReferenced,
      content: essayContent,
      readingTitles: ['Deep Work'],
      deepMode: true,
    });

    const out = buildFilledSectionSuggestions({
      studentFirstName: 'Rohan',
      subjects: [
        {
          subjectName: 'Control Systems',
          selfAssessment: 5,
          justification: 'Confused by Nyquist plot derivations and need step-by-step clarity.',
        },
      ],
      projectTitle: 'Rainwater Alert Node',
      projectProgress: 'Tested ultrasonic sensor and logged tank levels.',
      extraEnglish: 'Spoke 5 minutes daily with hostel roommate',
      extraEnglishReflection: 'Felt hesitant at first when speaking quickly.',
      activities: [
        {
          activityName: 'NSS Clean Campus Drive',
          category: 'Social Service',
          participationAndProgress: 'Organized Saturday morning team of 12 students.',
        },
      ],
      coOverallPlan: 'Balance NSS coordination with weekend revision.',
      hasDifficulties: true,
      difficultiesText: 'Feeling stressed about exam syllabus backlog after fever.',
      exams: [
        {
          examName: 'Mid-Sem Control Systems',
          marksOrGrade: '14',
          maxMarksOrScale: '30',
          reflection: 'Lost marks due to time pressure and silly calculation errors.',
        },
      ],
      allReading: [
        {
          title: 'Deep Work',
          mediaType: 'Book',
          ladderStatus: 'Reading',
          reviewSummary: 'Learned to protect distraction-free evening study blocks.',
        },
      ],
      exerciseRoutine: 'Morning skipping and stretch',
      exerciseDays: 2,
      sleepSchedule: '1 AM to 6:30 AM',
      sleepHours: 5.5,
      eatHabits: 'Skipped breakfast twice',
      habitReflection: 'Felt tired in morning lectures.',
      connections: [
        {
          personNameOrInitials: 'Sneha P.',
          context: 'Senior mentor',
          whatYouLearnt: 'How to break long lab debugging into small steps.',
        },
      ],
      prevGoals: [{ previousGoal: 'Revise weekly notes', completionStatus: 'Partially Completed', reflection: 'Missed Sundays' }],
      comingGoals: [{ goalTitle: 'Finish Nyquist problems', category: 'Academic', measurableStep: 'Solve 5 nightly' }],
      essayTopic,
      booksReferenced,
      essayDiag,
    });

    // ONLY essay-based suggestions are returned — zero non-essay suggestions
    expect(out.improvementAreas).toHaveLength(1);
    expect(out.specificRecommendations).toHaveLength(1);
    expect(out.improvementAreas[0].areaTitle.toLowerCase()).toContain('essay');
    expect(out.specificRecommendations[0].toLowerCase()).toContain('for your essay');
    expect(out.improvementAreas[0].howToImprove).toContain('Strategy:');
    expect(out.improvementAreas[0].howToImprove).toContain('(1)');
    expect(out.improvementAreas[0].howToImprove).toContain('(2)');
  });

  it('compares every growth dimension against the previous month and classifies increasing, decreasing, and steady trends', () => {
    const empty = buildGrowthComparisonData([]);
    expect(empty.dimensions).toHaveLength(0);
    expect(empty.previousMetric).toBeNull();

    const octMetric = {
      id: 'gm_1',
      studentId: 'stu_1',
      submissionId: 'sub_oct',
      academicYear: '2026-2027',
      month: 10,
      monthLabel: 'October 2026',
      academicScore: 7.0,
      intellectualScore: 6.5,
      communicationScore: 7.2,
      personalScore: 8.0,
      readingScore: 6.0,
      essayScore: 7.4,
      mentorOverallScore: 7.5,
      booksCompleted: 1,
      actionPlanCompletionRate: 70,
      wordCount: 180,
    };

    const baselineOnly = buildGrowthComparisonData([octMetric]);
    expect(baselineOnly.previousMetric).toBeNull();
    expect(baselineOnly.dimensions.every((d) => d.direction === 'baseline' && d.delta === null)).toBe(true);

    const novMetric = {
      id: 'gm_2',
      studentId: 'stu_1',
      submissionId: 'sub_nov',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
      academicScore: 8.2, // +1.2 increasing
      intellectualScore: 6.5, // 0.0 steady
      communicationScore: 6.8, // -0.4 decreasing
      personalScore: 7.5, // -0.5 decreasing
      readingScore: 7.5, // +1.5 increasing
      essayScore: 8.7, // +1.3 increasing
      mentorOverallScore: 8.5, // +1.0 increasing
      booksCompleted: 2,
      actionPlanCompletionRate: 85,
      wordCount: 250,
    };

    // Pass unsorted order to ensure chronological comparison still compares Oct -> Nov
    const compared = buildGrowthComparisonData([novMetric, octMetric]);
    expect(compared.previousMetric?.submissionId).toBe('sub_oct');
    expect(compared.currentMetric?.submissionId).toBe('sub_nov');
    expect(compared.increasingCount).toBe(4); // Essay, Academic, Reading, Mentor Rating
    expect(compared.decreasingCount).toBe(2); // Communication, Habits
    expect(compared.steadyCount).toBe(1); // Intellectual

    const byKey = Object.fromEntries(compared.dimensions.map((d) => [d.key, d]));
    expect(byKey.essayScore.delta).toBe(1.3);
    expect(byKey.essayScore.direction).toBe('increasing');
    expect(byKey.communicationScore.delta).toBe(-0.4);
    expect(byKey.communicationScore.direction).toBe('decreasing');
    expect(byKey.intellectualScore.delta).toBe(0);
    expect(byKey.intellectualScore.direction).toBe('steady');
    expect(compared.trendRows).toHaveLength(2);
    expect(compared.trendRows[1].deltas.personalScore?.direction).toBe('decreasing');
  });

  it('validates the 3-field Student Name, College Name, and Email Address quick registration schema', () => {
    const validNonGoogle = studentQuickEntrySchema.safeParse({
      fullName: '  Ananya Kulkarni ',
      institution: ' SGGS Institute of Engineering & Technology ',
      email: 'Ananya@College.EDU.in',
    });
    expect(validNonGoogle.success).toBe(true);
    if (validNonGoogle.success) {
      expect(validNonGoogle.data.fullName).toBe('Ananya Kulkarni');
      expect(validNonGoogle.data.institution).toBe('SGGS Institute of Engineering & Technology');
      expect(validNonGoogle.data.email).toBe('ananya@college.edu.in');
    }

    expect(
      studentQuickEntrySchema.safeParse({
        fullName: '',
        institution: 'SGGS Institute',
        email: 'ananya@college.edu.in',
      }).success
    ).toBe(false);

    expect(
      studentQuickEntrySchema.safeParse({
        fullName: 'Ananya Kulkarni',
        institution: 'A',
        email: 'ananya@college.edu.in',
      }).success
    ).toBe(false);

    expect(
      studentQuickEntrySchema.safeParse({
        fullName: 'Ananya Kulkarni',
        institution: 'SGGS Institute',
        email: 'not-an-email',
      }).success
    ).toBe(false);
  });

  it('validates student first-time password registration and returning email+password login schemas', () => {
    const registerOk = studentPasswordRegisterSchema.safeParse({
      fullName: '  Rohan Patil ',
      institution: ' COEP Technological University ',
      email: 'Rohan@College.ac.in',
      password: 'strongPassword123',
    });
    expect(registerOk.success).toBe(true);
    if (registerOk.success) {
      expect(registerOk.data.fullName).toBe('Rohan Patil');
      expect(registerOk.data.email).toBe('rohan@college.ac.in');
    }

    expect(
      studentPasswordRegisterSchema.safeParse({
        fullName: 'Rohan Patil',
        institution: 'COEP',
        email: 'rohan@college.ac.in',
        password: '12345', // < 6 chars
      }).success
    ).toBe(false);

    const loginOk = studentPasswordLoginSchema.safeParse({
      email: 'Rohan@College.ac.in',
      password: 'strongPassword123',
    });
    expect(loginOk.success).toBe(true);
    if (loginOk.success) {
      expect(loginOk.data.email).toBe('rohan@college.ac.in');
    }

    expect(
      studentPasswordLoginSchema.safeParse({
        email: 'rohan@college.ac.in',
        password: '',
      }).success
    ).toBe(false);
  });

  it('generates deterministic permanent Student IDs linked to each student UID', async () => {
    const { generatePermanentStudentCode } = await import('../src/lib/firestore-service.ts');
    const codeA1 = generatePermanentStudentCode('abc123XYZ789', '2026-2027');
    const codeA2 = generatePermanentStudentCode('abc123XYZ789', '2026-2027');
    const codeB = generatePermanentStudentCode('def456UVW012', '2026-2027');

    expect(codeA1).toBe('GEF-26-ABC123');
    expect(codeA1).toBe(codeA2);
    expect(codeB).not.toBe(codeA1);
    expect(codeB).toMatch(/^GEF-\d{2}-[A-Z0-9]{6}$/);
  });

  it('tolerates student typos, informal shorthand, and missing spaces after punctuation in NLP and Growth Reports', async () => {
    const { analyzeEssayWithNlp } = await import('../server/nlp-engine.ts');
    const { runMteAiAnalysis } = await import('../server/ai-engine.ts');

    const messyEssay =
      'At first I felt low confidance before exmas.Becoz I didnt plan my shedule,my writting suffered and I felt stressed.Howver after reading Atomc Habts,I started studing 30 mins daily.Therefor my knowlege and improvment grew steadily.';

    const diag = analyzeEssayWithNlp({
      topic: 'Building Confidence Through Writing',
      booksReferenced: 'Atomic Habits',
      content: messyEssay,
      readingTitles: ['Atomic Habits'],
      deepMode: true,
    });

    expect(diag.sentenceCount).toBeGreaterThanOrEqual(3);
    expect(diag.causalMatches.length).toBeGreaterThanOrEqual(2);
    expect(diag.contrastMatches.length).toBeGreaterThanOrEqual(1);
    expect(diag.hasBookReferenceInEssay).toBe(true);
    expect(diag.matchedTopicStems.length).toBeGreaterThanOrEqual(2);

    const draft = createEmptyMteDraft({
      id: 'mte_messy_input',
      studentId: 'stu_messy',
      studentName: 'Prathmesh Ghodke',
      cycleId: 'cycle_202611',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });
    draft.academicProgress.subjects = [
      {
        subjectName: 'Engineering Maths',
        selfAssessment: 7,
        justification: 'Practiced calculus daily.Need more speed in series.',
      },
    ];
    draft.academicProgress.realLifeProjectTitle = 'Smart Campus App';
    draft.academicProgress.realLifeProjectProgress = 'Fixed bugs becoz login failed earlier.';
    draft.academicProgress.extraEnglishActivities = 'Writting short notes daily.';
    draft.essay = {
      topic: 'Building Confidence Through Writing',
      booksReferenced: 'Atomic Habits',
      content: messyEssay,
      wordCount: countWords(messyEssay),
      writtenInOwnWords: true,
    };

    const report = await runMteAiAnalysis({
      model: 'guruji-mentor-v1',
      studentProfile: {
        fullName: 'Prathmesh Ghodke',
        institution: 'SGGS Nanded',
        courseOrGrade: 'B.Tech',
        academicYear: '2026-2027',
      },
      currentSubmission: draft as unknown as Record<string, unknown>,
      historicalSubmissions: [],
      previousReports: [],
      previousMentorFeedback: [],
    });

    expect(report.structuredAnalysis.essayEvaluation.overallEssayScore).toBeGreaterThan(0);
    expect(report.structuredAnalysis.improvementAreas[0].areaTitle.toLowerCase()).toContain('essay');
    expect(report.narrativeReport.monthlyEssayEvaluation).toContain('Building Confidence Through Writing');
  });

  it('builds live calendar month presets and sorts cycles chronologically across December-January academic year boundary', () => {
    const decPreset = getLiveCyclePreset(new Date(2026, 11, 10)); // Dec 10, 2026
    expect(decPreset.month).toBe(12);
    expect(decPreset.academicYear).toBe('2026-2027');
    expect(decPreset.monthLabel).toBe('December 2026');
    expect(decPreset.dueDate).toBe('2026-12-31');
    expect(decPreset.id).toBe('cycle_20262027_m12');

    const janPreset = buildCyclePreset({ month: 1, academicYear: '2026-2027' });
    expect(janPreset.monthLabel).toBe('January 2027');
    expect(janPreset.dueDate).toBe('2027-01-31');

    // Verify Jan 2027 (month 1 of 2026-2027) sorts AFTER Dec 2026 (month 12 of 2026-2027)
    expect(cycleSortTimestamp('2026-2027', 1)).toBeGreaterThan(cycleSortTimestamp('2026-2027', 12));
    expect(cycleSortTimestamp('2026-2027', 12)).toBeGreaterThan(cycleSortTimestamp('2026-2027', 11));
  });

  it('assigns deterministic Unique Essay IDs, understands student intent, and compares current essay with previous essay', async () => {
    const { runMteAiAnalysis } = await import('../server/ai-engine.ts');

    const novId = generateUniqueEssayId({
      submissionId: 'mte_stuA_cycle11',
      studentId: 'stuA',
      academicYear: '2026-2027',
      month: 11,
    });
    const decId = generateUniqueEssayId({
      submissionId: 'mte_stuA_cycle12',
      studentId: 'stuA',
      academicYear: '2026-2027',
      month: 12,
    });
    const otherStudentDecId = generateUniqueEssayId({
      submissionId: 'mte_stuB_cycle12',
      studentId: 'stuB',
      academicYear: '2026-2027',
      month: 12,
    });

    expect(novId).toMatch(/^ESSAY-202611-[A-Z0-9]{6}$/);
    expect(decId).toMatch(/^ESSAY-202612-[A-Z0-9]{6}$/);
    expect(decId).not.toBe(novId);
    expect(decId).not.toBe(otherStudentDecId);
    expect(
      generateUniqueEssayId({
        submissionId: 'mte_stuA_cycle12',
        studentId: 'stuA',
        academicYear: '2026-2027',
        month: 12,
      })
    ).toBe(decId);

    const prevSub = createEmptyMteDraft({
      id: 'mte_stuA_cycle11',
      studentId: 'stuA',
      studentName: 'Prathmesh Ghodke',
      cycleId: 'cycle_20262027_m11',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });
    prevSub.status = 'ai_completed';
    prevSub.essay = {
      essayId: novId,
      topic: 'Handling Study Distractions',
      booksReferenced: 'Atomic Habits',
      content: 'Mobile distractions disturbed my study schedule this month.',
      wordCount: 9,
      writtenInOwnWords: true,
    };

    const currSub = createEmptyMteDraft({
      id: 'mte_stuA_cycle12',
      studentId: 'stuA',
      studentName: 'Prathmesh Ghodke',
      cycleId: 'cycle_20262027_m12',
      academicYear: '2026-2027',
      month: 12,
      monthLabel: 'December 2026',
    });
    currSub.status = 'submitted';
    currSub.academicProgress.subjects = [
      {
        subjectName: 'Algorithms',
        selfAssessment: 7,
        justification: 'Practiced recursion problems daily and felt more confident.',
      },
    ];
    currSub.academicProgress.realLifeProjectTitle = 'Campus Attendance Tracker';
    currSub.academicProgress.realLifeProjectProgress = 'Built login and daily attendance screen.';
    currSub.essay = {
      essayId: decId,
      topic: 'How Focus Improved My Exam Preparation',
      booksReferenced: 'Atomic Habits',
      content:
        'Last month mobile scrolling broke my focus during evening study.\n\nBecause I read Atomic Habits, I started keeping my phone outside my room for forty minutes every night. For example, this week I solved fifteen algorithm problems calmly without checking messages.\n\nHowever, physics derivations still need slower revision. Going forward, I will protect this quiet forty-minute block daily so exam preparation stays steady.',
      wordCount: 62,
      writtenInOwnWords: true,
    };

    const report = await runMteAiAnalysis({
      model: 'guruji-mentor-v1',
      studentProfile: {
        fullName: 'Prathmesh Ghodke',
        institution: 'SGGS Nanded',
        courseOrGrade: 'B.Tech',
        academicYear: '2026-2027',
      },
      currentSubmission: currSub as unknown as Record<string, unknown>,
      historicalSubmissions: [prevSub as unknown as Record<string, unknown>],
      previousReports: [],
      previousMentorFeedback: [],
    });

    const evalDetail = report.structuredAnalysis.essayEvaluation;
    expect(evalDetail.essayId).toBe(decId);
    expect(evalDetail.previousEssayId).toBe(novId);
    expect(evalDetail.previousEssayMonthLabel).toBe('November 2026');
    expect(evalDetail.comparisonSummary).toContain(decId);
    expect(evalDetail.comparisonSummary).toContain(novId);
    expect(typeof evalDetail.scoreDeltaFromPrevious).toBe('number');
    expect(evalDetail.understoodMteMessage).toContain('Prathmesh');
    expect(evalDetail.understoodMteMessage).toContain('Algorithms');
    expect(report.narrativeReport.overallGrowthReflection).toContain('Prathmesh');
  });

  it('produces straight, easy-to-understand NLP suggestions with zero markdown or mid-word truncation', async () => {
    const { runMteAiAnalysis } = await import('../server/ai-engine.ts');

    const draft = createEmptyMteDraft({
      id: 'mte_plain_nlp_test',
      studentId: 'stu_plain',
      studentName: 'Prathmesh Ghodke',
      cycleId: 'cycle_20262027_m11',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });
    draft.status = 'submitted';
    draft.readingRecords.ladderItems = [
      {
        title: 'Shyamchi Aai',
        mediaType: 'Book',
        isLadder: true,
        ladderStatus: 'Completed',
        reviewSummary: 'Taught perseverance and simple values.',
      },
    ];
    draft.essay = {
      topic: 'My Journey',
      booksReferenced: 'Shyamchi Aai',
      content:
        'Growing up in a small village taught me patience and hard work. However, I believe that difficulties are not reasons to stop moving forward in life or give up on studies.\n\nWhen I read Shyamchi Aai, I learned how small acts of discipline build courage every day. For example, this month I followed my morning timetable even when exams felt tiring.\n\n**My journey has just begun, and my best chapters are yet to be written.**',
      wordCount: 73,
      writtenInOwnWords: true,
    };

    const report = await runMteAiAnalysis({
      model: 'guruji-mentor-v1',
      studentProfile: {
        fullName: 'Prathmesh Ghodke',
        institution: 'SGGS Nanded',
        courseOrGrade: 'B.Tech',
        academicYear: '2026-2027',
      },
      currentSubmission: draft as unknown as Record<string, unknown>,
      historicalSubmissions: [],
      previousReports: [],
      previousMentorFeedback: [],
    });

    const evalDetail = report.structuredAnalysis.essayEvaluation;
    const essayArea = report.structuredAnalysis.improvementAreas[0];

    expect(evalDetail.detailedEvaluation).not.toContain('**');
    expect(evalDetail.understoodMteMessage).not.toContain('**');
    expect(evalDetail.detailedEvaluation).not.toContain('mov…');
    expect(essayArea.howToImprove).not.toContain('Goal check:');
    expect(essayArea.howToImprove).not.toContain('>= 8.5');

    const steps = extractPlainSuggestionSteps(essayArea.howToImprove);
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps[0]).not.toMatch(/^Strategy/i);
    expect(steps.join(' ')).not.toContain('**');
    expect(steps.join(' ')).toContain('My Journey');
    expect(steps.join(' ')).toContain('Shyamchi Aai');
    expect(evalDetail.comparisonSummary).not.toContain('automatically');

    const evalPoints = splitIntoNumberedPoints(evalDetail.detailedEvaluation);
    expect(evalPoints.length).toBeGreaterThanOrEqual(3);
    expect(evalPoints[0]).not.toMatch(/^1\.\s/);

    const understoodPoints = splitIntoNumberedPoints(evalDetail.understoodMteMessage);
    expect(understoodPoints.length).toBeGreaterThanOrEqual(2);

    const filtered = filterStudentFacingPoints([
      'You focused on My Journey.',
      'First essay recorded (ESSAY-202611-1UURL2) on "My Journey" (603 words, 9/10).',
      'No earlier essay yet. This essay sets your baseline.',
      'Note: Financial and difficulty details shared in Sections 3 & 4 have zero scoring impact.',
      'Your next MTE essay will be compared against this Essay ID automatically.',
      'Current Essay (ESSAY-202612-XYZ999, December 2026) scored 8.5/10 vs Previous Essay (ESSAY-202611-ABC111, November 2026) at 7.5/10.',
    ]);
    expect(filtered).toEqual([
      'You focused on My Journey.',
      'Current Essay (December 2026) scored 8.5/10 vs Previous Essay (November 2026) at 7.5/10.',
    ]);
    expect(
      cleanStudentComparisonLine(
        'Current Essay (ESSAY-202612-XYZ999, December 2026) vs Previous Essay (ESSAY-202611-ABC111, November 2026).'
      )
    ).toBe('Current Essay (December 2026) vs Previous Essay (November 2026).');
    expect(evalDetail.essaySuperpower).toBeTruthy();
    expect(evalDetail.bestMomentQuote).toBeTruthy();
    expect(evalDetail.totalEssaysCount).toBe(1);
    expect(evalDetail.howDifferentFromAllPrevious?.length).toBeGreaterThanOrEqual(2);
  });

  it('compares a student essay against ALL previous essays and celebrates growth across months', async () => {
    const { runMteAiAnalysis } = await import('../server/ai-engine.ts');

    const essayOct = createEmptyMteDraft({
      id: 'mte_oct_2026',
      studentId: 'stu_multi',
      studentName: 'Prathmesh Ghodke',
      cycleId: 'cycle_20262027_m10',
      academicYear: '2026-2027',
      month: 10,
      monthLabel: 'October 2026',
    });
    essayOct.status = 'submitted';
    essayOct.essay = {
      essayId: generateUniqueEssayId({
        submissionId: essayOct.id,
        studentId: 'stu_multi',
        academicYear: '2026-2027',
        month: 10,
      }),
      topic: 'Village Memories',
      booksReferenced: '',
      content: 'I lived in a quiet village and helped my parents before school every morning.',
      wordCount: 15,
      writtenInOwnWords: true,
    };

    const essayNov = createEmptyMteDraft({
      id: 'mte_nov_2026',
      studentId: 'stu_multi',
      studentName: 'Prathmesh Ghodke',
      cycleId: 'cycle_20262027_m11',
      academicYear: '2026-2027',
      month: 11,
      monthLabel: 'November 2026',
    });
    essayNov.status = 'submitted';
    essayNov.essay = {
      essayId: generateUniqueEssayId({
        submissionId: essayNov.id,
        studentId: 'stu_multi',
        academicYear: '2026-2027',
        month: 11,
      }),
      topic: 'Daily Study Habits',
      booksReferenced: 'Atomic Habits',
      content:
        'Following a regular study table routine helped me solve math homework faster.\n\nBecause I stopped checking messages, my evening revision felt much calmer.',
      wordCount: 25,
      writtenInOwnWords: true,
    };

    const essayDec = createEmptyMteDraft({
      id: 'mte_dec_2026',
      studentId: 'stu_multi',
      studentName: 'Prathmesh Ghodke',
      cycleId: 'cycle_20262027_m12',
      academicYear: '2026-2027',
      month: 12,
      monthLabel: 'December 2026',
    });
    essayDec.status = 'submitted';
    essayDec.readingRecords.ladderItems = [
      {
        title: 'The 7 Habits of Highly Effective People',
        mediaType: 'Book',
        isLadder: true,
        ladderStatus: 'Completed',
        reviewSummary: 'Learned to focus on long-term character rather than marks alone.',
      },
    ];
    essayDec.essay = {
      essayId: generateUniqueEssayId({
        submissionId: essayDec.id,
        studentId: 'stu_multi',
        academicYear: '2026-2027',
        month: 12,
      }),
      topic: 'Importance of Education',
      booksReferenced: 'The 7 Habits of Highly Effective People',
      content:
        'Education opens doors to confidence and service, not just textbooks or classroom marks. However, education should not focus only on marks and degrees.\n\nWhen I read The 7 Habits of Highly Effective People, I realized true education shapes how we listen, plan, and help others in our community. For example, this month I helped two junior hostel friends organize their science lab notes without waiting to be asked.\n\nAt first I worried extra mentoring would reduce my revision time, yet I noticed explaining concepts made my own understanding sharper. Going forward, I want to keep learning with curiosity and share knowledge generously.',
      wordCount: 103,
      writtenInOwnWords: true,
    };

    const report = await runMteAiAnalysis({
      model: 'guruji-mentor-v1',
      studentProfile: {
        fullName: 'Prathmesh Ghodke',
        institution: 'SGGS Nanded',
        courseOrGrade: 'B.Tech',
        academicYear: '2026-2027',
      },
      currentSubmission: essayDec as unknown as Record<string, unknown>,
      historicalSubmissions: [
        essayNov as unknown as Record<string, unknown>,
        essayOct as unknown as Record<string, unknown>,
      ],
      previousReports: [],
      previousMentorFeedback: [],
    });

    const evalDetail = report.structuredAnalysis.essayEvaluation;
    expect(evalDetail.totalEssaysCount).toBe(3);
    expect(evalDetail.essayJourneyTimeline).toHaveLength(3);
    expect(evalDetail.essayJourneyTimeline?.[0].monthLabel).toBe('October 2026');
    expect(evalDetail.essayJourneyTimeline?.[2].monthLabel).toBe('December 2026');
    expect(evalDetail.essayJourneyTimeline?.[2].isCurrent).toBe(true);
    expect(evalDetail.essaySuperpower).toBeTruthy();
    expect(evalDetail.bestMomentQuote).toContain('education');

    const diffText = (evalDetail.howDifferentFromAllPrevious || []).join(' ');
    expect(diffText).toContain('3');
    expect(diffText).toContain('Importance of Education');
    expect(diffText).toContain('Village Memories');
    expect(diffText).not.toContain('ESSAY-');
  });
});




