export type UserRole = 'student' | 'mentor' | 'foundation_member' | 'admin';

export interface UserAccount {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: 'active' | 'pending' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentProfile {
  uid: string;
  studentId: string;
  fullName: string;
  enrollmentCode?: string;
  institution: string;
  courseOrGrade: string;
  academicYear: string;
  city?: string;
  guardianContact?: string;
  assignedMentorId?: string;
  assignedMentorName?: string;
  xpPoints: number;
  currentStreak: number;
  badges: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MentorProfile {
  uid: string;
  fullName: string;
  expertise: string;
  organizationUnit?: string;
  bio?: string;
  maxStudents: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MentorInvite {
  email: string;
  intendedRole: 'mentor' | 'foundation_member' | 'admin';
  invitedBy: string;
  createdAt?: unknown;
}

export interface RoleRequest {
  uid: string;
  email: string;
  fullName: string;
  requestedRole: 'mentor' | 'foundation_member';
  justification: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MteCycle {
  id: string;
  academicYear: string;
  month: number;
  monthLabel: string;
  title: string;
  instructions?: string;
  status: 'draft' | 'published' | 'closed';
  dueDate: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// =============================================================================
// 11 Official Monthly Thinking Exercise (MTE) Sections
// =============================================================================

export interface SubjectProgressEntry {
  subjectName: string;
  selfAssessment: number; // 1 to 10
  justification: string;
}

export interface Section1AcademicProgress {
  subjects: SubjectProgressEntry[];
  vacationOrStudyPlanNotes: string;
  realLifeProjectTitle: string;
  realLifeProjectProgress: string;
  extraEnglishActivities: string;
  extraEnglishReflection: string;
}

export interface CoCurricularEntry {
  activityName: string;
  category: string;
  participationAndProgress: string;
}

export interface Section2CoCurricular {
  activities: CoCurricularEntry[];
  overallPlan: string;
}

export interface FinancialEntry {
  monthWindow: string;
  purpose: string;
  amountInr: number;
  notes: string;
}

export interface Section3FinancialRequirements {
  hasRequirement: boolean;
  entries: FinancialEntry[]; // 3 financial requirement entries
  earlierReceiptsSubmittedDate: string;
  voucherRemarks: string;
}

export interface Section4Difficulties {
  hasDifficultiesToShare: boolean;
  socialOrFamilyDifficulties: string;
  academicOrOtherDifficulties: string;
  supportRequired: string;
}

export interface ExamResultEntry {
  examName: string;
  examCategory: 'Regular College / University' | 'Other / Competitive';
  examDate: string;
  marksOrGrade: string;
  maxMarksOrScale: string;
  reflection: string;
}

export interface Section5ExamResults {
  noExamsThisMonth: boolean;
  exams: ExamResultEntry[];
}

export interface ReadingMediaEntry {
  title: string;
  mediaType: 'Book' | 'Video';
  isLadder: boolean;
  ladderStatus: 'Not Started' | 'In Progress' | 'Completed';
  reviewSummary: string;
}

export interface Section6ReadingRecords {
  ladderItems: ReadingMediaEntry[];
  otherItems: ReadingMediaEntry[];
}

export interface Section7Habits {
  exerciseRoutine: string;
  exerciseDaysPerWeek: number;
  sleepSchedule: string;
  averageSleepHours: number;
  eatHabits: string;
  overallHabitReflection: string;
}

export interface FriendLearningEntry {
  personNameOrInitials: string;
  context: string;
  whatYouLearnt: string;
}

export interface Section8SocialLearning {
  connections: FriendLearningEntry[];
}

export interface Section9Essay {
  essayId?: string;
  topic: string;
  booksReferenced: string;
  content: string;
  wordCount: number;
  writtenInOwnWords: boolean;
}

export interface ActionGoalEntry {
  goalTitle: string;
  category: string;
  measurableStep: string;
  targetDate: string;
  status: 'planned' | 'in_progress' | 'completed';
}

export interface PreviousGoalReviewEntry {
  previousGoal: string;
  completionStatus: 'Completed' | 'Partially Completed' | 'Not Completed';
  reflection: string;
}

export interface Section10ActionPlan {
  previousMonthGoalsReview: PreviousGoalReviewEntry[];
  comingMonthGoals: ActionGoalEntry[];
}

export interface MentorCommentsSummary {
  latestFeedbackId: string;
  mentorName: string;
  overallRating: number;
  concludingMessage: string;
  publishedAt: string;
}

export interface SupportStatusSummary {
  financialStatus: 'not_applicable' | 'submitted' | 'under_review' | 'approved' | 'disbursed';
  difficultyStatus: 'not_applicable' | 'submitted' | 'under_review' | 'addressed';
  adminNote: string;
  updatedBy: string;
  updatedAt: string;
}

export type MteSubmissionStatus =
  | 'draft'
  | 'submitted'
  | 'ai_processing'
  | 'ai_completed'
  | 'ai_failed'
  | 'mentor_reviewed';

export type AiJobStatus = 'idle' | 'queued' | 'processing' | 'completed' | 'failed';

export interface MteSubmission {
  id: string;
  studentId: string;
  studentName: string;
  assignedMentorId?: string;
  cycleId: string;
  academicYear: string;
  month: number;
  monthLabel: string;
  status: MteSubmissionStatus;
  completedSections: number[];
  xpEarned: number;
  aiJobStatus: AiJobStatus;
  aiJobError?: string;
  submittedAt?: string;
  academicProgress: Section1AcademicProgress;
  coCurricular: Section2CoCurricular;
  financialRequirements: Section3FinancialRequirements;
  difficulties: Section4Difficulties;
  examResults: Section5ExamResults;
  readingRecords: Section6ReadingRecords;
  habits: Section7Habits;
  socialLearning: Section8SocialLearning;
  essay: Section9Essay;
  actionPlan: Section10ActionPlan;
  mentorCommentsSummary?: MentorCommentsSummary;
  supportStatus?: SupportStatusSummary;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// =============================================================================
// AI Growth Analysis & Feedback Report Structures
// =============================================================================

export type ComparisonVerdict =
  | 'Improved'
  | 'Maintained'
  | 'Needs attention'
  | 'Insufficient historical evidence';

export interface CategoryAssessment {
  category: string;
  scoreOutOf10: number;
  verdict: ComparisonVerdict;
  summary: string;
  evidenceFromCurrentMte: string;
  historicalComparisonNote: string;
}

export interface ImprovementAreaDetail {
  areaTitle: string;
  whatStudentIsDoing: string;
  whatNeedsImprovement: string;
  whyItMatters: string;
  howToImprove: string;
  practicalAction: string;
  howSuccessMeasured: string;
}

export interface EssayEvaluationDetail {
  essayId?: string;
  previousEssayId?: string | null;
  previousEssayTopic?: string | null;
  previousEssayMonthLabel?: string | null;
  previousEssayScore?: number | null;
  previousEssayWordCount?: number | null;
  scoreDeltaFromPrevious?: number | null;
  comparisonSummary?: string;
  understoodMteMessage?: string;
  totalEssaysCount?: number;
  essaySuperpower?: string;
  bestMomentQuote?: string;
  howDifferentFromAllPrevious?: string[];
  essayJourneyTimeline?: Array<{
    monthLabel: string;
    topic: string;
    score: number;
    wordCount: number;
    isCurrent?: boolean;
  }>;
  topicRelevance: number;
  clarity: number;
  logicalStructure: number;
  depthOfThought: number;
  criticalReasoning: number;
  realLifeConnections: number;
  conclusionQuality: number;
  overallEssayScore: number;
  detailedEvaluation: string;
  bookLearningIntegration: string;
}

export interface StructuredAiAnalysis {
  academicDevelopment: CategoryAssessment;
  intellectualDevelopment: CategoryAssessment;
  communicationAndSocial: CategoryAssessment;
  personalDevelopment: CategoryAssessment;
  readingAndKnowledge: CategoryAssessment;
  essayEvaluation: EssayEvaluationDetail;
  overallSummary: string;
  strengths: string[];
  improvementAreas: ImprovementAreaDetail[];
  uncompletedPreviousGoals: string[];
  specificRecommendations: string[];
  nextMonthActionPlan: string[];
  finalEncouragingMessage: string;
}

export interface NarrativeReportSections {
  studentAndPeriodDetails: string;
  overallGrowthReflection: string;
  academicDevelopment: string;
  intellectualAndThinkingDevelopment: string;
  coCurricularAndSocialDevelopment: string;
  readingAndKnowledgeDevelopment: string;
  personalHabitsAndSelfDiscipline: string;
  monthlyEssayEvaluation: string;
  comparisonWithPreviousMte: string;
  strengthsIdentified: string;
  areasWhereYouCanImprove: string;
  uncompletedPreviousGoals: string;
  personalizedRecommendations: string;
  nextMonthsGrowthMission: string;
  finalMessageFromAiMentor: string;
}

export interface AiFeedbackReport {
  id: string;
  submissionId: string;
  studentId: string;
  assignedMentorId?: string;
  academicYear: string;
  month: number;
  monthLabel: string;
  version: number;
  provider: 'guruji-builtin' | 'gemini';
  modelUsed: string;
  status: 'completed' | 'failed';
  structuredAnalysis: StructuredAiAnalysis;
  narrativeReport: NarrativeReportSections;
  createdAt?: unknown;
}

export interface MentorRatings {
  academic: number;
  intellectual: number;
  communication: number;
  personalHabits: number;
  reading: number;
  essay: number;
  overall: number;
}

export interface MentorFeedback {
  id: string;
  submissionId: string;
  studentId: string;
  mentorId: string;
  mentorName: string;
  academicYear: string;
  month: number;
  monthLabel: string;
  version: number;
  published: boolean;
  reviewStatus: 'draft' | 'published';
  ratings: MentorRatings;
  observations: string;
  strengths?: string;
  improvementAreas?: string;
  practicalActions?: string;
  concludingMessage?: string;
  publishedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GrowthMetric {
  id: string;
  studentId: string;
  assignedMentorId?: string;
  submissionId: string;
  academicYear: string;
  month: number;
  monthLabel: string;
  academicScore: number;
  intellectualScore: number;
  communicationScore: number;
  personalScore: number;
  readingScore: number;
  essayScore: number;
  mentorOverallScore?: number;
  booksCompleted: number;
  actionPlanCompletionRate: number;
  wordCount: number;
  createdAt?: unknown;
}

export interface PrivateDocument {
  id: string;
  ownerId: string;
  studentId: string;
  assignedMentorId?: string;
  submissionId?: string;
  storagePath: string;
  fileName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'text/plain';
  sizeBytes: number;
  dataBase64: string;
  createdAt?: unknown;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  senderId: string;
  type:
    | 'mte_submitted'
    | 'ai_report_ready'
    | 'mentor_feedback_published'
    | 'mentor_assigned'
    | 'cycle_published'
    | 'cycle_reminder'
    | 'support_status_updated'
    | 'mte_message';
  title: string;
  message: string;
  relatedSubmissionId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface MentoringSession {
  id: string;
  studentId: string;
  mentorId: string;
  mentorName: string;
  sessionDate: string;
  mode: 'In-Person' | 'Video Call' | 'Phone Call';
  summary: string;
  nextFollowUpDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MteMessage {
  id: string;
  submissionId: string;
  studentId: string;
  assignedMentorId?: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  message: string;
  createdAt?: unknown;
}

export interface FoundationSettings {
  organizationName: string;
  aiProvider: 'guruji-builtin' | 'gemini';
  aiModel: 'guruji-mentor-v1' | 'guruji-mentor-deep' | 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
  currentAcademicYear: string;
  allowSelfRegistration: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}
