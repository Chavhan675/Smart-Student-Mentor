import { z } from 'zod';

export const safeIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid identifier format');

export const studentQuickEntrySchema = z.object({
  fullName: z.string().trim().min(2, 'Student name is required').max(120),
  institution: z.string().trim().min(2, 'College name is required').max(160),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(256),
});

export const studentPasswordRegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Student name is required').max(120),
  institution: z.string().trim().min(2, 'College name is required').max(160),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(256),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password is too long'),
});

export const studentPasswordLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(256),
  password: z.string().min(1, 'Password is required').max(128),
});

export const studentRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  enrollmentCode: z.string().trim().max(40).optional().default(''),
  institution: z.string().trim().min(2, 'College or school name is required').max(160),
  courseOrGrade: z.string().trim().min(2, 'Course or grade is required').max(120),
  academicYear: z.string().trim().min(4, 'Academic year is required').max(20),
  city: z.string().trim().max(80).optional().default(''),
  guardianContact: z.string().trim().max(40).optional().default(''),
});

export const mentorRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  expertise: z.string().trim().min(2, 'Area of expertise is required').max(160),
  organizationUnit: z.string().trim().max(120).optional().default('Guruji Education Foundation'),
  bio: z.string().trim().max(1000).optional().default(''),
  maxStudents: z.number().int().min(1).max(200).default(15),
});

export const mteCycleSchema = z.object({
  academicYear: z.string().trim().min(4).max(20),
  month: z.number().int().min(1).max(12),
  monthLabel: z.string().trim().min(3).max(40),
  title: z.string().trim().min(3).max(140),
  instructions: z.string().trim().max(2000).optional().default(''),
  status: z.enum(['draft', 'published', 'closed']),
  dueDate: z.string().trim().min(4).max(20),
});

export const mteSubmissionValidationSchema = z.object({
  academicProgress: z.object({
    subjects: z
      .array(
        z.object({
          subjectName: z.string().trim().min(1, 'Subject name is required').max(100),
          selfAssessment: z.number().min(1).max(10),
          justification: z.string().trim().min(5, 'Provide justification for self-assessment').max(800),
        })
      )
      .min(1, 'Add at least one academic subject'),
    vacationOrStudyPlanNotes: z.string().trim().max(1500),
    realLifeProjectTitle: z.string().trim().min(2, 'Real Life Project title or status is required').max(200),
    realLifeProjectProgress: z.string().trim().min(5, 'Describe your Real Life Project progress').max(1500),
    extraEnglishActivities: z.string().trim().min(3, 'Enter Extra English progress or note').max(1000),
    extraEnglishReflection: z.string().trim().max(1000),
  }),
  coCurricular: z.object({
    activities: z.array(
      z.object({
        activityName: z.string().trim().max(140),
        category: z.string().trim().max(80),
        participationAndProgress: z.string().trim().max(800),
      })
    ),
    overallPlan: z.string().trim().min(3, 'Summarize your co-curricular plan or participation').max(1200),
  }),
  financialRequirements: z.object({
    hasRequirement: z.boolean(),
    entries: z.array(
      z.object({
        monthWindow: z.string().trim().max(60),
        purpose: z.string().trim().max(200),
        amountInr: z.number().min(0).max(10000000),
        notes: z.string().trim().max(400),
      })
    ).max(3),
    earlierReceiptsSubmittedDate: z.string().trim().max(20),
    voucherRemarks: z.string().trim().max(500),
  }),
  difficulties: z.object({
    hasDifficultiesToShare: z.boolean(),
    socialOrFamilyDifficulties: z.string().trim().max(2000),
    academicOrOtherDifficulties: z.string().trim().max(2000),
    supportRequired: z.string().trim().max(1500),
  }),
  examResults: z.object({
    noExamsThisMonth: z.boolean(),
    exams: z.array(
      z.object({
        examName: z.string().trim().max(140),
        examCategory: z.enum(['Regular College / University', 'Other / Competitive']),
        examDate: z.string().trim().max(20),
        marksOrGrade: z.string().trim().max(40),
        maxMarksOrScale: z.string().trim().max(40),
        reflection: z.string().trim().max(600),
      })
    ),
  }),
  readingRecords: z.object({
    ladderItems: z.array(
      z.object({
        title: z.string().trim().max(200),
        mediaType: z.enum(['Book', 'Video']),
        isLadder: z.boolean(),
        ladderStatus: z.enum(['Not Started', 'In Progress', 'Completed']),
        reviewSummary: z.string().trim().max(1000),
      })
    ),
    otherItems: z.array(
      z.object({
        title: z.string().trim().max(200),
        mediaType: z.enum(['Book', 'Video']),
        isLadder: z.boolean(),
        ladderStatus: z.enum(['Not Started', 'In Progress', 'Completed']),
        reviewSummary: z.string().trim().max(1000),
      })
    ),
  }),
  habits: z.object({
    exerciseRoutine: z.string().trim().min(3, 'Describe your exercise routine').max(600),
    exerciseDaysPerWeek: z.number().min(0).max(7),
    sleepSchedule: z.string().trim().min(3, 'Describe your sleep habits').max(600),
    averageSleepHours: z.number().min(0).max(24),
    eatHabits: z.string().trim().min(3, 'Describe your eating habits').max(600),
    overallHabitReflection: z.string().trim().max(800),
  }),
  socialLearning: z.object({
    connections: z.array(
      z.object({
        personNameOrInitials: z.string().trim().max(100),
        context: z.string().trim().max(140),
        whatYouLearnt: z.string().trim().max(800),
      })
    ).min(1, 'Record at least one person or interaction and what you learnt'),
  }),
  essay: z.object({
    essayId: z.string().trim().max(64).optional(),
    topic: z.string().trim().min(3, 'Essay topic is required').max(200),
    booksReferenced: z.string().trim().min(2, 'Mention books/videos connected to your essay').max(500),
    content: z.string().trim().min(100, 'Essay must be at least 100 characters in your own words').max(15000),
    wordCount: z.number().min(10).max(5000),
    writtenInOwnWords: z.boolean().refine((val) => val === true, {
      message: 'Please confirm that the essay is written in your own words',
    }),
  }),
  actionPlan: z.object({
    previousMonthGoalsReview: z.array(
      z.object({
        previousGoal: z.string().trim().max(300),
        completionStatus: z.enum(['Completed', 'Partially Completed', 'Not Completed']),
        reflection: z.string().trim().max(600),
      })
    ),
    comingMonthGoals: z
      .array(
        z.object({
          goalTitle: z.string().trim().min(3, 'Goal title is required').max(200),
          category: z.string().trim().min(2).max(80),
          measurableStep: z.string().trim().min(3, 'Specify a measurable step').max(500),
          targetDate: z.string().trim().max(20),
          status: z.enum(['planned', 'in_progress', 'completed']),
        })
      )
      .min(1, 'Add at least one goal for the coming month'),
  }),
});

export const mentorFeedbackSchema = z.object({
  ratings: z.object({
    academic: z.number().int().min(1).max(10),
    intellectual: z.number().int().min(1).max(10),
    communication: z.number().int().min(1).max(10),
    personalHabits: z.number().int().min(1).max(10),
    reading: z.number().int().min(1).max(10),
    essay: z.number().int().min(1).max(10),
    overall: z.number().int().min(1).max(10),
  }),
  observations: z.string().trim().min(10, 'Mentor observations are required').max(4000),
  strengths: z.string().trim().max(2500).optional().default(''),
  improvementAreas: z.string().trim().max(2500).optional().default(''),
  practicalActions: z.string().trim().max(2500).optional().default(''),
  concludingMessage: z.string().trim().max(2000).optional().default(''),
  published: z.boolean(),
});

export const aiAnalysisRequestSchema = z.object({
  submissionId: safeIdSchema,
  model: z
    .enum(['guruji-mentor-v1', 'guruji-mentor-deep', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'])
    .default('guruji-mentor-v1'),
  studentProfile: z.object({
    fullName: z.string().max(120),
    institution: z.string().max(160),
    courseOrGrade: z.string().max(120),
    academicYear: z.string().max(20),
  }),
  currentSubmission: z.any(),
  historicalSubmissions: z.array(z.any()).max(24).default([]),
  previousReports: z.array(z.any()).max(24).default([]),
  previousMentorFeedback: z.array(z.any()).max(24).default([]),
  regenerationReason: z.string().max(300).optional(),
});

export const mentoringSessionSchema = z.object({
  studentId: safeIdSchema,
  sessionDate: z.string().trim().min(4).max(20),
  mode: z.enum(['In-Person', 'Video Call', 'Phone Call']),
  summary: z.string().trim().min(5, 'Session notes must be at least 5 characters').max(2000),
  nextFollowUpDate: z.string().trim().max(20).optional().default(''),
});

export const mteMessageSchema = z.object({
  message: z.string().trim().min(2, 'Please write a message before sending').max(1500),
});

export const supportStatusUpdateSchema = z.object({
  financialStatus: z.enum(['not_applicable', 'submitted', 'under_review', 'approved', 'disbursed']),
  difficultyStatus: z.enum(['not_applicable', 'submitted', 'under_review', 'addressed']),
  adminNote: z.string().trim().max(600).default(''),
});
