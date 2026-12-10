import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase.ts';
import { runMteAiAnalysis } from '../../server/ai-engine.ts';
import type {
  AiFeedbackReport,
  AppNotification,
  AuditLog,
  FoundationSettings,
  GrowthMetric,
  MentorFeedback,
  MentorInvite,
  MentorProfile,
  MentoringSession,
  MteCycle,
  MteMessage,
  MteSubmission,
  PrivateDocument,
  RoleRequest,
  StudentProfile,
  SupportStatusSummary,
  UserAccount,
  UserRole,
} from '../types/mte.ts';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function cleanFirestoreData<T extends Record<string, unknown>>(obj: T): T {
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      copy[k] = v;
    }
  }
  return copy as T;
}

// =============================================================================
// Auth & Account Bootstrap
// =============================================================================

export async function getUserAccount(uid: string): Promise<UserAccount | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserAccount) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function checkMentorInvite(email: string): Promise<MentorInvite | null> {
  const normalized = email.trim().toLowerCase();
  const path = `mentor_invites/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'mentor_invites', normalized));
    return snap.exists() ? (snap.data() as MentorInvite) : null;
  } catch {
    return null;
  }
}

export async function ensureBootstrapAdminRecords(uid: string, email: string, fullName: string): Promise<UserAccount> {
  const userRef = doc(db, 'users', uid);
  const adminRef = doc(db, 'admins', uid);
  const settingsRef = doc(db, 'foundation_settings', 'global');

  try {
    const existingUser = await getDoc(userRef);
    if (!existingUser.exists()) {
      const account: UserAccount = {
        uid,
        email,
        fullName: fullName || 'Foundation Administrator',
        role: 'admin',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, account);
    }

    const existingAdmin = await getDoc(adminRef);
    if (!existingAdmin.exists()) {
      await setDoc(adminRef, {
        uid,
        email,
        grantedBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    const existingSettings = await getDoc(settingsRef);
    if (!existingSettings.exists()) {
      await setDoc(settingsRef, {
        organizationName: 'Guruji Education Foundation',
        aiProvider: 'guruji-builtin',
        aiModel: 'guruji-mentor-v1',
        currentAcademicYear: '2026-2027',
        allowSelfRegistration: true,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const refreshed = await getDoc(userRef);
    return refreshed.data() as UserAccount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export function generatePermanentStudentCode(uid: string, academicYear: string): string {
  const yearMatch = academicYear.match(/\d{2,4}/);
  const yearPart = yearMatch ? yearMatch[0].slice(-2) : '26';
  const uidCode = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'SCHOLR';
  return `GEF-${yearPart}-${uidCode}`;
}

export async function saveAccountCredentialHash(params: {
  uid: string;
  email: string;
  passwordHash: string;
}): Promise<void> {
  const credPath = `account_credentials/${params.uid}`;
  try {
    const ref = doc(db, 'account_credentials', params.uid);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: params.uid,
        email: params.email,
        passwordHash: params.passwordHash,
        hashAlgorithm: 'bcrypt',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        passwordHash: params.passwordHash,
        hashAlgorithm: 'bcrypt',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, credPath);
  }
}

export async function getAccountCredentialHash(
  uid: string
): Promise<{ passwordHash: string; hashAlgorithm: string } | null> {
  try {
    const snap = await getDoc(doc(db, 'account_credentials', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as { passwordHash?: string; hashAlgorithm?: string };
    if (!data.passwordHash) return null;
    return {
      passwordHash: data.passwordHash,
      hashAlgorithm: data.hashAlgorithm || 'bcrypt',
    };
  } catch {
    return null;
  }
}

export async function registerStudentAccount(params: {
  uid: string;
  email: string;
  fullName: string;
  enrollmentCode?: string;
  institution: string;
  courseOrGrade?: string;
  academicYear?: string;
  city?: string;
  guardianContact?: string;
}): Promise<{ account: UserAccount; studentProfile: StudentProfile }> {
  const userPath = `users/${params.uid}`;
  const studentPath = `student_profiles/${params.uid}`;
  const resolvedCourse = (params.courseOrGrade || '').trim() || 'Scholar';
  const resolvedYear = (params.academicYear || '').trim() || '2026-2027';
  const resolvedCode =
    (params.enrollmentCode || '').trim() || generatePermanentStudentCode(params.uid, resolvedYear);
  try {
    const accountData: UserAccount = {
      uid: params.uid,
      email: params.email,
      fullName: params.fullName,
      role: 'student',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const profileData: StudentProfile = {
      uid: params.uid,
      studentId: params.uid,
      fullName: params.fullName,
      enrollmentCode: resolvedCode,
      institution: params.institution,
      courseOrGrade: resolvedCourse,
      academicYear: resolvedYear,
      city: params.city || '',
      guardianContact: params.guardianContact || '',
      assignedMentorId: '',
      assignedMentorName: '',
      xpPoints: 0,
      currentStreak: 0,
      badges: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const existingUser = await getDoc(doc(db, 'users', params.uid));
    if (!existingUser.exists()) {
      await setDoc(doc(db, 'users', params.uid), accountData);
    } else if (
      isBootstrapAdminEmail(params.email) &&
      existingUser.data().role !== 'student'
    ) {
      await updateDoc(doc(db, 'users', params.uid), {
        role: 'student',
        fullName: params.fullName,
        updatedAt: serverTimestamp(),
      });
    }

    const existingProfile = await getDoc(doc(db, 'student_profiles', params.uid));
    let createdNewProfile = false;
    if (!existingProfile.exists()) {
      await setDoc(doc(db, 'student_profiles', params.uid), profileData);
      createdNewProfile = true;
    }

    if (createdNewProfile) {
      await writeAuditLog({
        actorId: params.uid,
        actorEmail: params.email,
        actorRole: 'student',
        action: 'STUDENT_REGISTERED',
        targetType: 'student_profile',
        targetId: params.uid,
        details: `Registered student profile (${resolvedCode}) at ${params.institution}`,
      });
    }

    const refreshedUser = await getDoc(doc(db, 'users', params.uid));
    const refreshedProfile = await getDoc(doc(db, 'student_profiles', params.uid));
    return {
      account: (refreshedUser.data() as UserAccount) || accountData,
      studentProfile: (refreshedProfile.data() as StudentProfile) || profileData,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${userPath} / ${studentPath}`);
  }
}

export async function registerMentorAccount(params: {
  uid: string;
  email: string;
  fullName: string;
  expertise: string;
  organizationUnit?: string;
  bio?: string;
  maxStudents: number;
  intendedRole: 'mentor' | 'foundation_member' | 'admin';
}): Promise<{ account: UserAccount; mentorProfile: MentorProfile }> {
  const userPath = `users/${params.uid}`;
  try {
    const existingUser = await getDoc(doc(db, 'users', params.uid));
    if (!existingUser.exists()) {
      const accountData: UserAccount = {
        uid: params.uid,
        email: params.email,
        fullName: params.fullName,
        role: params.intendedRole,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', params.uid), accountData);
    } else if (
      isBootstrapAdminEmail(params.email) &&
      existingUser.data().role !== params.intendedRole
    ) {
      await updateDoc(doc(db, 'users', params.uid), {
        role: params.intendedRole,
        fullName: params.fullName,
        updatedAt: serverTimestamp(),
      });
    }

    const mentorData: MentorProfile = {
      uid: params.uid,
      fullName: params.fullName,
      expertise: params.expertise,
      organizationUnit: params.organizationUnit || 'Guruji Education Foundation',
      bio: params.bio || '',
      maxStudents: params.maxStudents,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const existingMentor = await getDoc(doc(db, 'mentor_profiles', params.uid));
    if (!existingMentor.exists()) {
      await setDoc(doc(db, 'mentor_profiles', params.uid), mentorData);
    } else {
      await updateDoc(doc(db, 'mentor_profiles', params.uid), {
        fullName: params.fullName,
        expertise: params.expertise,
        organizationUnit: params.organizationUnit || 'Guruji Education Foundation',
        bio: params.bio || '',
        maxStudents: params.maxStudents,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorId: params.uid,
      actorEmail: params.email,
      actorRole: params.intendedRole,
      action: 'MENTOR_REGISTERED',
      targetType: 'mentor_profile',
      targetId: params.uid,
      details: `Registered authorized ${params.intendedRole} profile (${params.expertise})`,
    });

    const userSnap = await getDoc(doc(db, 'users', params.uid));
    return { account: userSnap.data() as UserAccount, mentorProfile: mentorData };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, userPath);
  }
}

export async function submitRoleAccessRequest(params: {
  uid: string;
  email: string;
  fullName: string;
  requestedRole: 'mentor' | 'foundation_member';
  justification: string;
}): Promise<void> {
  const path = `role_requests/${params.uid}`;
  try {
    await setDoc(doc(db, 'role_requests', params.uid), {
      uid: params.uid,
      email: params.email,
      fullName: params.fullName,
      requestedRole: params.requestedRole,
      justification: params.justification,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function getMyRoleRequest(uid: string): Promise<RoleRequest | null> {
  try {
    const snap = await getDoc(doc(db, 'role_requests', uid));
    return snap.exists() ? (snap.data() as RoleRequest) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `role_requests/${uid}`);
  }
}

// =============================================================================
// Profiles
// =============================================================================

export async function getStudentProfile(studentId: string): Promise<StudentProfile | null> {
  const path = `student_profiles/${studentId}`;
  try {
    const snap = await getDoc(doc(db, 'student_profiles', studentId));
    return snap.exists() ? (snap.data() as StudentProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateStudentProfile(
  studentId: string,
  updates: Partial<Pick<StudentProfile, 'fullName' | 'enrollmentCode' | 'institution' | 'courseOrGrade' | 'academicYear' | 'city' | 'guardianContact' | 'xpPoints' | 'currentStreak' | 'badges'>>
): Promise<void> {
  const path = `student_profiles/${studentId}`;
  try {
    await updateDoc(doc(db, 'student_profiles', studentId), {
      ...cleanFirestoreData(updates),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function getMentorProfile(mentorId: string): Promise<MentorProfile | null> {
  const path = `mentor_profiles/${mentorId}`;
  try {
    const snap = await getDoc(doc(db, 'mentor_profiles', mentorId));
    return snap.exists() ? (snap.data() as MentorProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function upsertMentorProfile(profile: MentorProfile): Promise<void> {
  const path = `mentor_profiles/${profile.uid}`;
  try {
    const existing = await getDoc(doc(db, 'mentor_profiles', profile.uid));
    if (existing.exists()) {
      await updateDoc(doc(db, 'mentor_profiles', profile.uid), {
        fullName: profile.fullName,
        expertise: profile.expertise,
        organizationUnit: profile.organizationUnit || '',
        bio: profile.bio || '',
        maxStudents: profile.maxStudents,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'mentor_profiles', profile.uid), {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =============================================================================
// Cycles & Settings
// =============================================================================

export async function getFoundationSettings(): Promise<FoundationSettings> {
  const path = 'foundation_settings/global';
  try {
    const snap = await getDoc(doc(db, 'foundation_settings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as FoundationSettings;
      const normalizedModel =
        data.aiModel === 'guruji-mentor-deep' ? 'guruji-mentor-deep' : 'guruji-mentor-v1';
      return {
        ...data,
        aiProvider: 'guruji-builtin',
        aiModel: normalizedModel,
      };
    }
  } catch {
    // Fallback if uninitialized before first admin sign-in
  }
  return {
    organizationName: 'Guruji Education Foundation',
    aiProvider: 'guruji-builtin',
    aiModel: 'guruji-mentor-v1',
    currentAcademicYear: '2026-2027',
    allowSelfRegistration: true,
    updatedBy: 'system',
  };
}

export async function saveFoundationSettings(settings: Omit<FoundationSettings, 'updatedAt'>): Promise<void> {
  const path = 'foundation_settings/global';
  try {
    await setDoc(doc(db, 'foundation_settings', 'global'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listPublishedCycles(): Promise<MteCycle[]> {
  const path = 'mte_cycles';
  try {
    const q = query(collection(db, 'mte_cycles'), where('status', '==', 'published'));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MteCycle)
      .sort((a, b) => (b.academicYear + b.month).localeCompare(a.academicYear + a.month));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllCyclesAdmin(): Promise<MteCycle[]> {
  const path = 'mte_cycles';
  try {
    const snap = await getDocs(collection(db, 'mte_cycles'));
    return snap.docs
      .map((d) => d.data() as MteCycle)
      .sort((a, b) => b.academicYear.localeCompare(a.academicYear) || b.month - a.month);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createOrUpdateCycle(cycle: Omit<MteCycle, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `mte_cycles/${cycle.id}`;
  try {
    const cleanCycle = cleanFirestoreData({
      ...cycle,
      instructions: cycle.instructions ?? '',
    });
    const existing = await getDoc(doc(db, 'mte_cycles', cycle.id));
    if (existing.exists()) {
      await updateDoc(doc(db, 'mte_cycles', cycle.id), {
        ...cleanCycle,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'mte_cycles', cycle.id), {
        ...cleanCycle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =============================================================================
// MTE Submissions (Permanent Monthly History & Drafts)
// =============================================================================

export async function listStudentMteSubmissions(studentId: string): Promise<MteSubmission[]> {
  const path = 'mte_submissions';
  try {
    const q = query(collection(db, 'mte_submissions'), where('studentId', '==', studentId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MteSubmission)
      .sort((a, b) => b.academicYear.localeCompare(a.academicYear) || b.month - a.month);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listMentorMteSubmissions(mentorId: string): Promise<MteSubmission[]> {
  const path = 'mte_submissions';
  try {
    const q = query(collection(db, 'mte_submissions'), where('assignedMentorId', '==', mentorId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MteSubmission)
      .sort((a, b) => b.academicYear.localeCompare(a.academicYear) || b.month - a.month);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllMteSubmissionsAdmin(): Promise<MteSubmission[]> {
  const path = 'mte_submissions';
  try {
    const snap = await getDocs(collection(db, 'mte_submissions'));
    return snap.docs
      .map((d) => d.data() as MteSubmission)
      .sort((a, b) => b.academicYear.localeCompare(a.academicYear) || b.month - a.month);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveMteDraftOrSubmission(
  submission: Omit<MteSubmission, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const path = `mte_submissions/${submission.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'mte_submissions', submission.id), {
        ...cleanFirestoreData(submission),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'mte_submissions', submission.id), {
        academicProgress: submission.academicProgress,
        coCurricular: submission.coCurricular,
        financialRequirements: submission.financialRequirements,
        difficulties: submission.difficulties,
        examResults: submission.examResults,
        readingRecords: submission.readingRecords,
        habits: submission.habits,
        socialLearning: submission.socialLearning,
        essay: submission.essay,
        actionPlan: submission.actionPlan,
        completedSections: submission.completedSections,
        xpEarned: submission.xpEarned,
        status: submission.status,
        submittedAt: submission.submittedAt || '',
        aiJobStatus: submission.aiJobStatus,
        aiJobError: submission.aiJobError || '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateMteAiJobState(params: {
  submissionId: string;
  status: MteSubmission['status'];
  aiJobStatus: MteSubmission['aiJobStatus'];
  aiJobError?: string;
}): Promise<void> {
  const path = `mte_submissions/${params.submissionId}`;
  try {
    await updateDoc(doc(db, 'mte_submissions', params.submissionId), {
      status: params.status,
      aiJobStatus: params.aiJobStatus,
      aiJobError: params.aiJobError || '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =============================================================================
// AI Feedback Reports & Growth Metrics
// =============================================================================

export async function listStudentAiReports(studentId: string): Promise<AiFeedbackReport[]> {
  const path = 'ai_feedback_reports';
  try {
    const q = query(collection(db, 'ai_feedback_reports'), where('studentId', '==', studentId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AiFeedbackReport)
      .sort((a, b) => b.version - a.version);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listMentorAiReports(mentorId: string): Promise<AiFeedbackReport[]> {
  const path = 'ai_feedback_reports';
  try {
    const q = query(collection(db, 'ai_feedback_reports'), where('assignedMentorId', '==', mentorId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AiFeedbackReport)
      .sort((a, b) => b.version - a.version);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllAiReportsAdmin(): Promise<AiFeedbackReport[]> {
  const path = 'ai_feedback_reports';
  try {
    const snap = await getDocs(collection(db, 'ai_feedback_reports'));
    return snap.docs.map((d) => d.data() as AiFeedbackReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAiFeedbackReportAndMetric(params: {
  report: Omit<AiFeedbackReport, 'createdAt'>;
  metric: Omit<GrowthMetric, 'createdAt'>;
}): Promise<void> {
  const reportPath = `ai_feedback_reports/${params.report.id}`;
  try {
    await setDoc(doc(db, 'ai_feedback_reports', params.report.id), {
      ...cleanFirestoreData(params.report),
      createdAt: serverTimestamp(),
    });

    const metricRef = doc(db, 'growth_metrics', params.metric.id);
    const existingMetricSnap = await getDocs(
      query(
        collection(db, 'growth_metrics'),
        where('studentId', '==', params.metric.studentId),
        where('submissionId', '==', params.metric.submissionId),
        limit(1)
      )
    );
    if (!existingMetricSnap.empty) {
      await updateDoc(existingMetricSnap.docs[0].ref, {
        academicScore: params.metric.academicScore,
        intellectualScore: params.metric.intellectualScore,
        communicationScore: params.metric.communicationScore,
        personalScore: params.metric.personalScore,
        readingScore: params.metric.readingScore,
        essayScore: params.metric.essayScore,
        booksCompleted: params.metric.booksCompleted,
        actionPlanCompletionRate: params.metric.actionPlanCompletionRate,
        wordCount: params.metric.wordCount,
      });
    } else {
      await setDoc(metricRef, {
        ...cleanFirestoreData(params.metric),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, reportPath);
  }
}

export async function listStudentGrowthMetrics(studentId: string): Promise<GrowthMetric[]> {
  const path = 'growth_metrics';
  try {
    const q = query(collection(db, 'growth_metrics'), where('studentId', '==', studentId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as GrowthMetric)
      .sort((a, b) => a.academicYear.localeCompare(b.academicYear) || a.month - b.month);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listMentorGrowthMetrics(mentorId: string): Promise<GrowthMetric[]> {
  const path = 'growth_metrics';
  try {
    const q = query(collection(db, 'growth_metrics'), where('assignedMentorId', '==', mentorId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as GrowthMetric)
      .sort((a, b) => a.academicYear.localeCompare(b.academicYear) || a.month - b.month);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllGrowthMetricsAdmin(): Promise<GrowthMetric[]> {
  const path = 'growth_metrics';
  try {
    const snap = await getDocs(collection(db, 'growth_metrics'));
    return snap.docs.map((d) => d.data() as GrowthMetric);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// =============================================================================
// Mentor Feedback (Versioned & Independent Human Evaluation)
// =============================================================================

export async function listPublishedMentorFeedbackForStudent(studentId: string): Promise<MentorFeedback[]> {
  const path = 'mentor_feedback';
  try {
    const q = query(
      collection(db, 'mentor_feedback'),
      where('studentId', '==', studentId),
      where('published', '==', true)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MentorFeedback)
      .sort((a, b) => b.version - a.version);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listMentorAuthoredFeedback(mentorId: string): Promise<MentorFeedback[]> {
  const path = 'mentor_feedback';
  try {
    const q = query(collection(db, 'mentor_feedback'), where('mentorId', '==', mentorId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MentorFeedback)
      .sort((a, b) => b.version - a.version);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllMentorFeedbackAdmin(): Promise<MentorFeedback[]> {
  const path = 'mentor_feedback';
  try {
    const snap = await getDocs(collection(db, 'mentor_feedback'));
    return snap.docs.map((d) => d.data() as MentorFeedback);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveMentorFeedbackVersion(params: {
  feedback: Omit<MentorFeedback, 'createdAt' | 'updatedAt'>;
  submissionId: string;
}): Promise<void> {
  const path = `mentor_feedback/${params.feedback.id}`;
  try {
    await setDoc(doc(db, 'mentor_feedback', params.feedback.id), {
      ...cleanFirestoreData(params.feedback),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.feedback.published) {
      await updateDoc(doc(db, 'mte_submissions', params.submissionId), {
        status: 'mentor_reviewed',
        mentorCommentsSummary: {
          latestFeedbackId: params.feedback.id,
          mentorName: params.feedback.mentorName,
          overallRating: params.feedback.ratings.overall,
          concludingMessage: params.feedback.concludingMessage || params.feedback.observations,
          publishedAt: params.feedback.publishedAt || new Date().toISOString(),
        },
        updatedAt: serverTimestamp(),
      });

      const metricSnap = await getDocs(
        query(
          collection(db, 'growth_metrics'),
          where('assignedMentorId', '==', params.feedback.mentorId),
          where('submissionId', '==', params.submissionId),
          limit(1)
        )
      ).catch(() => null);
      if (metricSnap && !metricSnap.empty) {
        await updateDoc(metricSnap.docs[0].ref, {
          mentorOverallScore: params.feedback.ratings.overall,
        });
      }

      await createNotification({
        recipientId: params.feedback.studentId,
        senderId: params.feedback.mentorId,
        type: 'mentor_feedback_published',
        title: `Mentor Feedback Published (${params.feedback.monthLabel})`,
        message: `${params.feedback.mentorName} has published human mentor feedback on your ${params.feedback.monthLabel} MTE.`,
        relatedSubmissionId: params.submissionId,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =============================================================================
// Mentor Roster & Admin Operations
// =============================================================================

export async function listAssignedStudentsForMentor(mentorId: string): Promise<StudentProfile[]> {
  const path = 'student_profiles';
  try {
    const q = query(collection(db, 'student_profiles'), where('assignedMentorId', '==', mentorId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudentProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllUsersAdmin(): Promise<UserAccount[]> {
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs.map((d) => d.data() as UserAccount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function listAllStudentProfilesAdmin(): Promise<StudentProfile[]> {
  try {
    const snap = await getDocs(collection(db, 'student_profiles'));
    return snap.docs.map((d) => d.data() as StudentProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'student_profiles');
  }
}

export async function listAllMentorProfilesAdmin(): Promise<MentorProfile[]> {
  try {
    const snap = await getDocs(collection(db, 'mentor_profiles'));
    return snap.docs.map((d) => d.data() as MentorProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mentor_profiles');
  }
}

export async function listMentorInvitesAdmin(): Promise<MentorInvite[]> {
  try {
    const snap = await getDocs(collection(db, 'mentor_invites'));
    return snap.docs.map((d) => d.data() as MentorInvite);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mentor_invites');
  }
}

export async function createMentorInvite(params: {
  email: string;
  intendedRole: 'mentor' | 'foundation_member' | 'admin';
  invitedBy: string;
}): Promise<void> {
  const normalized = params.email.trim().toLowerCase();
  const path = `mentor_invites/${normalized}`;
  try {
    await setDoc(doc(db, 'mentor_invites', normalized), {
      email: normalized,
      intendedRole: params.intendedRole,
      invitedBy: params.invitedBy,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listRoleRequestsAdmin(): Promise<RoleRequest[]> {
  try {
    const snap = await getDocs(collection(db, 'role_requests'));
    return snap.docs.map((d) => d.data() as RoleRequest);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'role_requests');
  }
}

export async function resolveRoleRequestAdmin(params: {
  request: RoleRequest;
  decision: 'approved' | 'rejected';
  adminUid: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'role_requests', params.request.uid), {
      status: params.decision,
      updatedAt: serverTimestamp(),
    });

    if (params.decision === 'approved') {
      await updateDoc(doc(db, 'users', params.request.uid), {
        role: params.request.requestedRole,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'mentor_invites', params.request.email.toLowerCase()), {
        email: params.request.email.toLowerCase(),
        intendedRole: params.request.requestedRole,
        invitedBy: params.adminUid,
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'mentor_profiles', params.request.uid), {
        uid: params.request.uid,
        fullName: params.request.fullName,
        expertise: 'Academic & Personal Mentorship',
        organizationUnit: 'Guruji Education Foundation',
        bio: params.request.justification,
        maxStudents: 15,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `role_requests/${params.request.uid}`);
  }
}

export async function updateUserRoleOrStatusAdmin(params: {
  uid: string;
  role: UserRole;
  status: UserAccount['status'];
  email: string;
  fullName: string;
  adminUid: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', params.uid), {
      role: params.role,
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    if (params.role === 'admin') {
      await setDoc(doc(db, 'admins', params.uid), {
        uid: params.uid,
        email: params.email,
        grantedBy: params.adminUid,
        createdAt: serverTimestamp(),
      });
    }
    if (params.role === 'mentor' || params.role === 'foundation_member') {
      const mentorSnap = await getDoc(doc(db, 'mentor_profiles', params.uid));
      if (!mentorSnap.exists()) {
        await setDoc(doc(db, 'mentor_profiles', params.uid), {
          uid: params.uid,
          fullName: params.fullName,
          expertise: 'Foundation Mentorship',
          organizationUnit: 'Guruji Education Foundation',
          bio: '',
          maxStudents: 15,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function assignMentorToStudentAdmin(params: {
  studentId: string;
  mentorId: string;
  mentorName: string;
  adminUid: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'student_profiles', params.studentId), {
      assignedMentorId: params.mentorId,
      assignedMentorName: params.mentorName,
      updatedAt: serverTimestamp(),
    });

    // Propagate assignedMentorId to existing submissions, AI reports, metrics, and documents for this student
    const subSnap = await getDocs(query(collection(db, 'mte_submissions'), where('studentId', '==', params.studentId)));
    subSnap.forEach((d) => {
      batch.update(d.ref, { assignedMentorId: params.mentorId, updatedAt: serverTimestamp() });
    });

    const repSnap = await getDocs(query(collection(db, 'ai_feedback_reports'), where('studentId', '==', params.studentId)));
    repSnap.forEach((d) => {
      batch.update(d.ref, { assignedMentorId: params.mentorId });
    });

    const metSnap = await getDocs(query(collection(db, 'growth_metrics'), where('studentId', '==', params.studentId)));
    metSnap.forEach((d) => {
      batch.update(d.ref, { assignedMentorId: params.mentorId });
    });

    const docSnap = await getDocs(query(collection(db, 'private_documents'), where('studentId', '==', params.studentId)));
    docSnap.forEach((d) => {
      batch.update(d.ref, { assignedMentorId: params.mentorId });
    });

    const msgSnap = await getDocs(query(collection(db, 'mte_messages'), where('studentId', '==', params.studentId)));
    msgSnap.forEach((d) => {
      batch.update(d.ref, { assignedMentorId: params.mentorId });
    });

    await batch.commit();

    if (params.mentorId) {
      await createNotification({
        recipientId: params.studentId,
        senderId: params.adminUid,
        type: 'mentor_assigned',
        title: 'Mentor Assigned',
        message: `${params.mentorName} has been assigned as your Guruji Education Foundation mentor.`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `student_profiles/${params.studentId}`);
  }
}

// =============================================================================
// Private Documents
// =============================================================================

export async function listDocumentsForStudent(studentId: string): Promise<PrivateDocument[]> {
  try {
    const q = query(collection(db, 'private_documents'), where('studentId', '==', studentId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PrivateDocument);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'private_documents');
  }
}

export async function uploadPrivateDocument(params: {
  ownerId: string;
  studentId: string;
  assignedMentorId?: string;
  submissionId?: string;
  storagePath: string;
  fileName: string;
  mimeType: PrivateDocument['mimeType'];
  sizeBytes: number;
  dataBase64: string;
}): Promise<PrivateDocument> {
  const id = makeId('doc');
  const path = `private_documents/${id}`;
  try {
    const docPayload: PrivateDocument = {
      id,
      ownerId: params.ownerId,
      studentId: params.studentId,
      assignedMentorId: params.assignedMentorId || '',
      submissionId: params.submissionId || '',
      storagePath: params.storagePath,
      fileName: params.fileName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      dataBase64: params.dataBase64,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'private_documents', id), docPayload);
    return docPayload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deletePrivateDocument(docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'private_documents', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `private_documents/${docId}`);
  }
}

// =============================================================================
// Notifications & Audit Logs
// =============================================================================

export async function createNotification(params: {
  recipientId: string;
  senderId: string;
  type: AppNotification['type'];
  title: string;
  message: string;
  relatedSubmissionId?: string;
}): Promise<void> {
  if (!params.recipientId) return;
  const id = makeId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      recipientId: params.recipientId,
      senderId: params.senderId,
      type: params.type,
      title: params.title,
      message: params.message,
      relatedSubmissionId: params.relatedSubmissionId || '',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function listMyNotifications(uid: string): Promise<AppNotification[]> {
  try {
    const q = query(collection(db, 'notifications'), where('recipientId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AppNotification).reverse();
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function writeAuditLog(params: {
  actorId: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  const id = makeId('audit');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      actorId: params.actorId,
      actorEmail: params.actorEmail.slice(0, 256),
      actorRole: params.actorRole,
      action: params.action.slice(0, 80),
      targetType: params.targetType.slice(0, 60),
      targetId: params.targetId.slice(0, 128),
      details: params.details.slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking secondary audit write if permissions are transitioning
  }
}

export async function listAuditLogsAdmin(): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audit_logs');
  }
}

// =============================================================================
// Server AI Workflow Client Helper (with polling + retry safety)
// =============================================================================

export async function runAiAnalysisWorkflow(params: {
  submission: MteSubmission;
  studentProfile: StudentProfile;
  historicalSubmissions: MteSubmission[];
  previousReports: AiFeedbackReport[];
  previousMentorFeedback: MentorFeedback[];
  aiModel: FoundationSettings['aiModel'];
  nextVersion: number;
  regenerationReason?: string;
}): Promise<AiFeedbackReport> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to run AI analysis.');
  const token = await user.getIdToken();

  await updateMteAiJobState({
    submissionId: params.submission.id,
    status: 'ai_processing',
    aiJobStatus: 'processing',
    aiJobError: '',
  });

  try {
    const requestPayload = {
      submissionId: params.submission.id,
      model: params.aiModel,
      studentProfile: {
        fullName: (params.studentProfile.fullName || 'Scholar').slice(0, 120),
        institution: (params.studentProfile.institution || 'Institution').slice(0, 160),
        courseOrGrade: (params.studentProfile.courseOrGrade || 'Scholar').slice(0, 120),
        academicYear: (params.studentProfile.academicYear || '2026-2027').slice(0, 20),
      },
      currentSubmission: params.submission as unknown as Record<string, unknown>,
      historicalSubmissions: (params.historicalSubmissions as unknown as Array<Record<string, unknown>>).slice(0, 24),
      previousReports: params.previousReports.slice(0, 24).map((r) => ({
        monthLabel: r.monthLabel,
        version: r.version,
        overallSummary: r.structuredAnalysis.overallSummary,
        improvementAreas: r.structuredAnalysis.improvementAreas,
        nextMonthActionPlan: r.structuredAnalysis.nextMonthActionPlan,
      })),
      previousMentorFeedback: params.previousMentorFeedback.slice(0, 24).map((f) => ({
        monthLabel: f.monthLabel,
        ratings: f.ratings,
        observations: f.observations,
        practicalActions: f.practicalActions,
      })),
      regenerationReason: params.regenerationReason ? params.regenerationReason.slice(0, 300) : undefined,
    };

    let jobResult: {
      structuredAnalysis: AiFeedbackReport['structuredAnalysis'];
      narrativeReport: AiFeedbackReport['narrativeReport'];
      modelUsed: string;
    } | null = null;

    const runLocalBuiltInNlp = () =>
      runMteAiAnalysis({
        model: requestPayload.model,
        studentProfile: requestPayload.studentProfile,
        currentSubmission: requestPayload.currentSubmission,
        historicalSubmissions: requestPayload.historicalSubmissions,
        previousReports: requestPayload.previousReports,
        previousMentorFeedback: requestPayload.previousMentorFeedback,
        regenerationReason: requestPayload.regenerationReason,
      });

    const isHardAuthOrQuotaRejection = (status: number) =>
      status === 401 || status === 403 || status === 429;

    const parseJsonSafely = async (res: Response): Promise<Record<string, unknown> | null> => {
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) {
        return null;
      }
      return (await res.json().catch(() => null)) as Record<string, unknown> | null;
    };

    let backendUnavailable = false;
    try {
      const directRes = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(requestPayload),
      });

      if (isHardAuthOrQuotaRejection(directRes.status)) {
        const errData = (await parseJsonSafely(directRes)) || {};
        throw new Error(String(errData.error || `AI analysis rejected (${directRes.status})`));
      }

      if (directRes.ok) {
        const directData = (await parseJsonSafely(directRes)) as {
          status?: string;
          result?: typeof jobResult;
        } | null;
        if (directData?.result) {
          jobResult = directData.result;
        } else {
          // Non-JSON SPA HTML response on static preview -> use built-in NLP directly
          backendUnavailable = true;
        }
      } else {
        // Fallback to /api/ai/jobs if /api/ai/analyze is missing or returned a transient error
        const startRes = await fetch('/api/ai/jobs', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(requestPayload),
        });

        if (isHardAuthOrQuotaRejection(startRes.status)) {
          const errData = (await parseJsonSafely(startRes)) || {};
          throw new Error(String(errData.error || `AI job initiation failed (${startRes.status})`));
        }

        if (!startRes.ok) {
          backendUnavailable = true;
        } else {
          const startData = (await parseJsonSafely(startRes)) as { jobId?: string } | null;
          if (!startData?.jobId) {
            backendUnavailable = true;
          } else {
            for (let i = 0; i < 40; i++) {
              await new Promise((r) => setTimeout(r, 1200));
              const pollToken = await user.getIdToken();
              const pollRes = await fetch(`/api/ai/jobs/${startData.jobId}`, {
                headers: { Authorization: `Bearer ${pollToken}` },
              });
              if (isHardAuthOrQuotaRejection(pollRes.status)) {
                const errData = (await parseJsonSafely(pollRes)) || {};
                throw new Error(String(errData.error || 'Not authorized to read AI analysis job'));
              }
              if (!pollRes.ok) {
                backendUnavailable = true;
                break;
              }
              const pollData = (await parseJsonSafely(pollRes)) as {
                status?: string;
                result?: typeof jobResult;
                error?: string;
              } | null;
              if (!pollData) {
                backendUnavailable = true;
                break;
              }
              if (pollData.status === 'completed' && pollData.result) {
                jobResult = pollData.result;
                break;
              }
              if (pollData.status === 'failed') {
                backendUnavailable = true;
                break;
              }
            }
            if (!jobResult) {
              backendUnavailable = true;
            }
          }
        }
      }
    } catch (networkErr) {
      const msg = networkErr instanceof Error ? networkErr.message : '';
      if (/rejected|authorized|rate limit/i.test(msg)) {
        throw networkErr;
      }
      // Network/CORS/proxy/parse error -> safely fall back to built-in NLP engine
      backendUnavailable = true;
    }

    if (!jobResult && backendUnavailable) {
      jobResult = await runLocalBuiltInNlp();
    }

    if (!jobResult) {
      jobResult = await runLocalBuiltInNlp();
    }

    const reportId = makeId('airpt');
    const report: Omit<AiFeedbackReport, 'createdAt'> = {
      id: reportId,
      submissionId: params.submission.id,
      studentId: params.submission.studentId,
      assignedMentorId: params.submission.assignedMentorId || '',
      academicYear: params.submission.academicYear,
      month: params.submission.month,
      monthLabel: params.submission.monthLabel,
      version: params.nextVersion,
      provider: 'guruji-builtin',
      modelUsed: jobResult.modelUsed,
      status: 'completed',
      structuredAnalysis: jobResult.structuredAnalysis,
      narrativeReport: jobResult.narrativeReport,
    };

    const completedBooks = params.submission.readingRecords.ladderItems.filter(
      (i) => i.ladderStatus === 'Completed'
    ).length + params.submission.readingRecords.otherItems.filter((i) => i.ladderStatus === 'Completed').length;

    const prevGoals = params.submission.actionPlan.previousMonthGoalsReview || [];
    const completedGoals = prevGoals.filter((g) => g.completionStatus === 'Completed').length;
    const actionRate = prevGoals.length > 0 ? Math.round((completedGoals / prevGoals.length) * 100) : 100;

    const metric: Omit<GrowthMetric, 'createdAt'> = {
      id: `metric_${params.submission.id}`,
      studentId: params.submission.studentId,
      assignedMentorId: params.submission.assignedMentorId || '',
      submissionId: params.submission.id,
      academicYear: params.submission.academicYear,
      month: params.submission.month,
      monthLabel: params.submission.monthLabel,
      academicScore: jobResult.structuredAnalysis.academicDevelopment.scoreOutOf10,
      intellectualScore: jobResult.structuredAnalysis.intellectualDevelopment.scoreOutOf10,
      communicationScore: jobResult.structuredAnalysis.communicationAndSocial.scoreOutOf10,
      personalScore: jobResult.structuredAnalysis.personalDevelopment.scoreOutOf10,
      readingScore: jobResult.structuredAnalysis.readingAndKnowledge.scoreOutOf10,
      essayScore: jobResult.structuredAnalysis.essayEvaluation.overallEssayScore,
      booksCompleted: completedBooks,
      actionPlanCompletionRate: actionRate,
      wordCount: params.submission.essay.wordCount || 0,
    };

    await saveAiFeedbackReportAndMetric({ report, metric });
    await updateMteAiJobState({
      submissionId: params.submission.id,
      status: 'ai_completed',
      aiJobStatus: 'completed',
      aiJobError: '',
    });

    try {
      await createNotification({
        recipientId: params.submission.studentId,
        senderId: user.uid,
        type: 'ai_report_ready',
        title: `AI Growth Report Ready (${params.submission.monthLabel})`,
        message: `Your personalized AI Growth & Essay Feedback Report (v${params.nextVersion}) is ready to view.`,
        relatedSubmissionId: params.submission.id,
      });

      if (params.submission.assignedMentorId) {
        await createNotification({
          recipientId: params.submission.assignedMentorId,
          senderId: user.uid,
          type: 'mte_submitted',
          title: `Student MTE Ready for Review (${params.submission.monthLabel})`,
          message: `${params.studentProfile.fullName} submitted their ${params.submission.monthLabel} MTE and AI analysis is complete.`,
          relatedSubmissionId: params.submission.id,
        });
      }
    } catch {
      // Notifications are secondary; do not mark a saved report as failed
    }

    return report as AiFeedbackReport;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await updateMteAiJobState({
      submissionId: params.submission.id,
      status: 'ai_failed',
      aiJobStatus: 'failed',
      aiJobError: msg.slice(0, 480),
    });
    throw err;
  }
}

export async function switchBootstrapPortalRole(params: {
  uid: string;
  email: string;
  fullName: string;
  targetRole: UserRole;
}): Promise<UserAccount> {
  if (!isBootstrapAdminEmail(params.email)) {
    throw new Error('Role switching is restricted to the designated coordinator account.');
  }
  const userRef = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: params.uid,
        email: params.email,
        fullName: params.fullName || 'Foundation Scholar',
        role: params.targetRole,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        role: params.targetRole,
        updatedAt: serverTimestamp(),
      });
    }
    if (params.targetRole === 'admin') {
      await ensureBootstrapAdminRecords(params.uid, params.email, params.fullName);
    }
    const updated = await getDoc(userRef);
    return updated.data() as UserAccount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export function isBootstrapAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase());
}

// =============================================================================
// Mid-Month Action Plan Check-Ins, Support Status, Mentoring Sessions, Q&A, Reminders
// =============================================================================

export async function updateStudentActionPlanGoals(
  submissionId: string,
  actionPlan: MteSubmission['actionPlan']
): Promise<void> {
  const path = `mte_submissions/${submissionId}`;
  try {
    await updateDoc(doc(db, 'mte_submissions', submissionId), {
      actionPlan,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateSupportStatusAdmin(params: {
  submission: MteSubmission;
  supportStatus: Omit<SupportStatusSummary, 'updatedAt'>;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const path = `mte_submissions/${params.submission.id}`;
  try {
    const payload: SupportStatusSummary = {
      ...params.supportStatus,
      updatedAt: new Date().toISOString(),
    };
    await updateDoc(doc(db, 'mte_submissions', params.submission.id), {
      supportStatus: payload,
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      recipientId: params.submission.studentId,
      senderId: params.adminUid,
      type: 'support_status_updated',
      title: `Support Request Update (${params.submission.monthLabel})`,
      message: `Foundation status updated — Financial: ${payload.financialStatus.replace('_', ' ')}, Difficulties: ${payload.difficultyStatus.replace('_', ' ')}.${payload.adminNote ? ` Note: ${payload.adminNote}` : ''}`,
      relatedSubmissionId: params.submission.id,
    });

    await writeAuditLog({
      actorId: params.adminUid,
      actorEmail: params.adminEmail,
      actorRole: 'admin',
      action: 'SUPPORT_STATUS_UPDATED',
      targetType: 'mte_submission',
      targetId: params.submission.id,
      details: `Updated support status for ${params.submission.studentName} (${params.submission.monthLabel})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createMentoringSession(
  session: Omit<MentoringSession, 'id' | 'createdAt' | 'updatedAt'>
): Promise<MentoringSession> {
  const id = makeId('msess');
  const path = `mentoring_sessions/${id}`;
  try {
    const payload: MentoringSession = {
      id,
      studentId: session.studentId,
      mentorId: session.mentorId,
      mentorName: session.mentorName,
      sessionDate: session.sessionDate,
      mode: session.mode,
      summary: session.summary,
      nextFollowUpDate: session.nextFollowUpDate || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'mentoring_sessions', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listMentoringSessionsForStudent(studentId: string): Promise<MentoringSession[]> {
  try {
    const q = query(collection(db, 'mentoring_sessions'), where('studentId', '==', studentId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MentoringSession)
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mentoring_sessions');
  }
}

export async function listMentoringSessionsForMentor(mentorId: string): Promise<MentoringSession[]> {
  try {
    const q = query(collection(db, 'mentoring_sessions'), where('mentorId', '==', mentorId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MentoringSession)
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mentoring_sessions');
  }
}

export async function listAllMentoringSessionsAdmin(): Promise<MentoringSession[]> {
  try {
    const snap = await getDocs(collection(db, 'mentoring_sessions'));
    return snap.docs
      .map((d) => d.data() as MentoringSession)
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mentoring_sessions');
  }
}

export async function postMteMessage(params: {
  submission: MteSubmission;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  message: string;
}): Promise<MteMessage> {
  const id = makeId('mmsg');
  const path = `mte_messages/${id}`;
  try {
    const payload: MteMessage = {
      id,
      submissionId: params.submission.id,
      studentId: params.submission.studentId,
      assignedMentorId: params.submission.assignedMentorId || '',
      authorId: params.authorId,
      authorName: params.authorName,
      authorRole: params.authorRole,
      message: params.message.trim(),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'mte_messages', id), payload);

    const recipientId =
      params.authorId === params.submission.studentId
        ? params.submission.assignedMentorId || ''
        : params.submission.studentId;

    if (recipientId && recipientId !== params.authorId) {
      await createNotification({
        recipientId,
        senderId: params.authorId,
        type: 'mte_message',
        title: `New Question / Note (${params.submission.monthLabel})`,
        message: `${params.authorName} posted on ${params.submission.monthLabel} MTE: "${params.message.trim().slice(0, 120)}"`,
        relatedSubmissionId: params.submission.id,
      });
    }

    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listMteMessagesForStudent(studentId: string): Promise<MteMessage[]> {
  try {
    const q = query(collection(db, 'mte_messages'), where('studentId', '==', studentId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MteMessage)
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mte_messages');
  }
}

export async function listMteMessagesForMentor(mentorId: string): Promise<MteMessage[]> {
  try {
    const q = query(collection(db, 'mte_messages'), where('assignedMentorId', '==', mentorId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MteMessage)
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mte_messages');
  }
}

export async function listAllMteMessagesAdmin(): Promise<MteMessage[]> {
  try {
    const snap = await getDocs(collection(db, 'mte_messages'));
    return snap.docs
      .map((d) => d.data() as MteMessage)
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'mte_messages');
  }
}

export async function sendCycleReminderNotification(params: {
  cycle: MteCycle;
  student: StudentProfile;
  adminUid: string;
}): Promise<void> {
  await createNotification({
    recipientId: params.student.uid,
    senderId: params.adminUid,
    type: 'cycle_reminder',
    title: `MTE Reminder: ${params.cycle.monthLabel}`,
    message: `Friendly reminder from Guruji Education Foundation: your ${params.cycle.monthLabel} Monthly Thinking Exercise is due on ${params.cycle.dueDate}.`,
  });
}
