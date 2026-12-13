import { z } from 'zod';
import { generateBuiltInMteReport } from './foundation-ai.ts';
import type { NarrativeReportSections, StructuredAiAnalysis } from '../src/types/mte.ts';

const verdictEnum = z.enum([
  'Improved',
  'Maintained',
  'Needs attention',
  'Insufficient historical evidence',
]);

const categoryAssessmentSchema = z.object({
  category: z.string().min(1),
  scoreOutOf10: z.number().min(0).max(10),
  verdict: verdictEnum,
  summary: z.string().min(1),
  evidenceFromCurrentMte: z.string().min(1),
  historicalComparisonNote: z.string().min(1),
});

const improvementAreaSchema = z.object({
  areaTitle: z.string().min(1),
  whatStudentIsDoing: z.string().min(1),
  whatNeedsImprovement: z.string().min(1),
  whyItMatters: z.string().min(1),
  howToImprove: z.string().min(1),
  practicalAction: z.string().min(1),
  howSuccessMeasured: z.string().min(1),
});

const aiResultZodSchema = z.object({
  structuredAnalysis: z.object({
    academicDevelopment: categoryAssessmentSchema,
    intellectualDevelopment: categoryAssessmentSchema,
    communicationAndSocial: categoryAssessmentSchema,
    personalDevelopment: categoryAssessmentSchema,
    readingAndKnowledge: categoryAssessmentSchema,
    essayEvaluation: z.object({
      essayId: z.string().optional(),
      previousEssayId: z.string().nullable().optional(),
      previousEssayTopic: z.string().nullable().optional(),
      previousEssayMonthLabel: z.string().nullable().optional(),
      previousEssayScore: z.number().nullable().optional(),
      previousEssayWordCount: z.number().nullable().optional(),
      scoreDeltaFromPrevious: z.number().nullable().optional(),
      comparisonSummary: z.string().optional(),
      understoodMteMessage: z.string().optional(),
      totalEssaysCount: z.number().int().min(1).optional(),
      essaySuperpower: z.string().optional(),
      bestMomentQuote: z.string().optional(),
      howDifferentFromAllPrevious: z.array(z.string()).optional(),
      essayJourneyTimeline: z
        .array(
          z.object({
            monthLabel: z.string(),
            topic: z.string(),
            score: z.number(),
            wordCount: z.number(),
            isCurrent: z.boolean().optional(),
          })
        )
        .optional(),
      topicRelevance: z.number().min(0).max(10),
      clarity: z.number().min(0).max(10),
      logicalStructure: z.number().min(0).max(10),
      depthOfThought: z.number().min(0).max(10),
      criticalReasoning: z.number().min(0).max(10),
      realLifeConnections: z.number().min(0).max(10),
      conclusionQuality: z.number().min(0).max(10),
      overallEssayScore: z.number().min(0).max(10),
      detailedEvaluation: z.string().min(1),
      bookLearningIntegration: z.string().min(1),
    }),
    overallSummary: z.string().min(1),
    strengths: z.array(z.string().min(1)).min(1),
    improvementAreas: z.array(improvementAreaSchema).min(1),
    uncompletedPreviousGoals: z.array(z.string()),
    specificRecommendations: z.array(z.string().min(1)).min(1),
    nextMonthActionPlan: z.array(z.string().min(1)).min(1),
    finalEncouragingMessage: z.string().min(1),
  }),
  narrativeReport: z.object({
    studentAndPeriodDetails: z.string().min(1),
    overallGrowthReflection: z.string().min(1),
    academicDevelopment: z.string().min(1),
    intellectualAndThinkingDevelopment: z.string().min(1),
    coCurricularAndSocialDevelopment: z.string().min(1),
    readingAndKnowledgeDevelopment: z.string().min(1),
    personalHabitsAndSelfDiscipline: z.string().min(1),
    monthlyEssayEvaluation: z.string().min(1),
    comparisonWithPreviousMte: z.string().min(1),
    strengthsIdentified: z.string().min(1),
    areasWhereYouCanImprove: z.string().min(1),
    uncompletedPreviousGoals: z.string().min(1),
    personalizedRecommendations: z.string().min(1),
    nextMonthsGrowthMission: z.string().min(1),
    finalMessageFromAiMentor: z.string().min(1),
  }),
});

export interface AiAnalysisPayload {
  model:
    | 'guruji-mentor-v1'
    | 'guruji-mentor-deep'
    | 'gemini-4-hydrogen'
    | 'gemini-3.1-flash-lite';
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

export async function runMteAiAnalysis(payload: AiAnalysisPayload): Promise<{
  structuredAnalysis: StructuredAiAnalysis;
  narrativeReport: NarrativeReportSections;
  modelUsed: string;
}> {
  const builtInModel: 'guruji-mentor-v1' | 'guruji-mentor-deep' =
    payload.model === 'guruji-mentor-deep' ? 'guruji-mentor-deep' : 'guruji-mentor-v1';

  const generated = generateBuiltInMteReport({
    model: builtInModel,
    studentProfile: payload.studentProfile,
    currentSubmission: payload.currentSubmission,
    historicalSubmissions: payload.historicalSubmissions,
    previousReports: payload.previousReports,
    previousMentorFeedback: payload.previousMentorFeedback,
    regenerationReason: payload.regenerationReason,
  });

  const validated = aiResultZodSchema.parse({
    structuredAnalysis: generated.structuredAnalysis,
    narrativeReport: generated.narrativeReport,
  });

  return {
    structuredAnalysis: validated.structuredAnalysis as StructuredAiAnalysis,
    narrativeReport: validated.narrativeReport as NarrativeReportSections,
    modelUsed: builtInModel,
  };
}
