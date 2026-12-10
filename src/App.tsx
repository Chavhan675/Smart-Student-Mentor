import React, { useCallback, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { X } from 'lucide-react';
import { auth } from './lib/firebase.ts';
import { getLiveCyclePreset } from './lib/mte-utils.ts';
import {
  studentPasswordLoginSchema,
  studentPasswordRegisterSchema,
} from './lib/validation.ts';
import {
  checkMentorInvite,
  createOrUpdateCycle,
  ensureBootstrapAdminRecords,
  getAccountCredentialHash,
  getFoundationSettings,
  getMentorProfile,
  getMyRoleRequest,
  getStudentProfile,
  getUserAccount,
  isBootstrapAdminEmail,
  listAllAiReportsAdmin,
  listAllCyclesAdmin,
  listAllGrowthMetricsAdmin,
  listAllMentorFeedbackAdmin,
  listAllMentorProfilesAdmin,
  listAllMentoringSessionsAdmin,
  listAllMteMessagesAdmin,
  listAllMteSubmissionsAdmin,
  listAllStudentProfilesAdmin,
  listAllUsersAdmin,
  listAssignedStudentsForMentor,
  listAuditLogsAdmin,
  listDocumentsForStudent,
  listMentorAiReports,
  listMentorAuthoredFeedback,
  listMentorGrowthMetrics,
  listMentorInvitesAdmin,
  listMentorMteSubmissions,
  listMentoringSessionsForMentor,
  listMentoringSessionsForStudent,
  listMteMessagesForMentor,
  listMteMessagesForStudent,
  listMyNotifications,
  listPublishedCycles,
  listPublishedMentorFeedbackForStudent,
  listRoleRequestsAdmin,
  listStudentAiReports,
  listStudentGrowthMetrics,
  listStudentMteSubmissions,
  markNotificationRead,
  registerMentorAccount,
  registerStudentAccount,
  saveAccountCredentialHash,
  submitRoleAccessRequest,
  switchBootstrapPortalRole,
} from './lib/firestore-service.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { TopNav, type NavItem } from './components/TopNav.tsx';
import { AuthGate, type PortalIntent } from './components/AuthGate.tsx';
import { StudentPortal } from './components/StudentPortal.tsx';
import { MentorPortal } from './components/MentorPortal.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';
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
  UserAccount,
} from './types/mte.ts';

const PENDING_STUDENT_AUTH_KEY = 'guruji_pending_student_auth';

interface PendingStudentAuth {
  fullName: string;
  institution: string;
  email: string;
}

function readPendingStudentAuth(): PendingStudentAuth | null {
  try {
    const raw = localStorage.getItem(PENDING_STUDENT_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingStudentAuth>;
    if (
      typeof parsed.fullName === 'string' &&
      typeof parsed.institution === 'string' &&
      typeof parsed.email === 'string'
    ) {
      return {
        fullName: parsed.fullName,
        institution: parsed.institution,
        email: parsed.email,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function savePendingStudentAuth(data: PendingStudentAuth): void {
  try {
    localStorage.setItem(PENDING_STUDENT_AUTH_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

function clearPendingStudentAuth(): void {
  try {
    localStorage.removeItem(PENDING_STUDENT_AUTH_KEY);
  } catch {
    // ignore storage errors
  }
}

const REGISTERED_STUDENT_FLAG_KEY = 'guruji_registered_student';

function markRegisteredStudent(): void {
  try {
    localStorage.setItem(REGISTERED_STUDENT_FLAG_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

function formatFirebaseStudentAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is disabled for this Firebase project. Enable Email/Password in Firebase Console -> Authentication -> Sign-in method, then try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please use Already Registered Student to sign in with your email and password.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email address or password. Please check your credentials and try again.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many login attempts. Please wait a moment and try again.';
  }
  return err instanceof Error ? err.message : 'Student authentication failed. Please try again.';
}

function MainApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [portalError, setPortalError] = useState('');

  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [mentorInvite, setMentorInvite] = useState<MentorInvite | null>(null);
  const [roleRequest, setRoleRequest] = useState<RoleRequest | null>(null);
  const [intendedPortal, setIntendedPortal] = useState<PortalIntent>(() => {
    try {
      const saved = sessionStorage.getItem('guruji_intended_portal');
      if (saved === 'student' || saved === 'mentor' || saved === 'admin') return saved;
    } catch {
      // ignore storage errors
    }
    return 'student';
  });

  const [activeTab, setActiveTab] = useState('dashboard');
  const [isDark, setIsDark] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [settings, setSettings] = useState<FoundationSettings>({
    organizationName: 'Guruji Education Foundation',
    aiProvider: 'guruji-builtin',
    aiModel: 'guruji-mentor-v1',
    currentAcademicYear: '2026-2027',
    allowSelfRegistration: true,
    updatedBy: 'system',
  });

  // Student Portal State
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [publishedCycles, setPublishedCycles] = useState<MteCycle[]>([]);
  const [studentSubmissions, setStudentSubmissions] = useState<MteSubmission[]>([]);
  const [studentAiReports, setStudentAiReports] = useState<AiFeedbackReport[]>([]);
  const [studentMentorFeedbacks, setStudentMentorFeedbacks] = useState<MentorFeedback[]>([]);
  const [studentGrowthMetrics, setStudentGrowthMetrics] = useState<GrowthMetric[]>([]);
  const [studentDocuments, setStudentDocuments] = useState<PrivateDocument[]>([]);
  const [studentSessions, setStudentSessions] = useState<MentoringSession[]>([]);
  const [studentMessages, setStudentMessages] = useState<MteMessage[]>([]);

  // Mentor Portal State
  const [mentorProfile, setMentorProfile] = useState<MentorProfile | null>(null);
  const [assignedStudents, setAssignedStudents] = useState<StudentProfile[]>([]);
  const [mentorSubmissions, setMentorSubmissions] = useState<MteSubmission[]>([]);
  const [mentorAiReports, setMentorAiReports] = useState<AiFeedbackReport[]>([]);
  const [mentorFeedbacks, setMentorFeedbacks] = useState<MentorFeedback[]>([]);
  const [mentorMetrics, setMentorMetrics] = useState<GrowthMetric[]>([]);
  const [mentorSessions, setMentorSessions] = useState<MentoringSession[]>([]);
  const [mentorMessages, setMentorMessages] = useState<MteMessage[]>([]);

  // Admin Portal State
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [allStudents, setAllStudents] = useState<StudentProfile[]>([]);
  const [allMentors, setAllMentors] = useState<MentorProfile[]>([]);
  const [allInvites, setAllInvites] = useState<MentorInvite[]>([]);
  const [allRoleRequests, setAllRoleRequests] = useState<RoleRequest[]>([]);
  const [allCycles, setAllCycles] = useState<MteCycle[]>([]);
  const [allSubmissions, setAllSubmissions] = useState<MteSubmission[]>([]);
  const [allAiReports, setAllAiReports] = useState<AiFeedbackReport[]>([]);
  const [allMentorFeedbacks, setAllMentorFeedbacks] = useState<MentorFeedback[]>([]);
  const [allGrowthMetrics, setAllGrowthMetrics] = useState<GrowthMetric[]>([]);
  const [allSessions, setAllSessions] = useState<MentoringSession[]>([]);
  const [allMessages, setAllMessages] = useState<MteMessage[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const loadPortalData = useCallback(async (account: UserAccount) => {
    const activeUser = auth.currentUser;
    if (!activeUser || activeUser.uid !== account.uid) {
      return;
    }

    // Ensure Auth ID token is ready before issuing Firestore queries
    await activeUser.getIdToken();
    setPortalError('');

    const [loadedSettings, notifs] = await Promise.all([
      getFoundationSettings(),
      listMyNotifications(account.uid),
    ]);
    setSettings(loadedSettings);
    setNotifications(notifs);

    if (account.role === 'student') {
      const [profile, cycles, subs, reports, mfb, metrics, docs, sessions, messages] = await Promise.all([
        getStudentProfile(account.uid),
        listPublishedCycles(),
        listStudentMteSubmissions(account.uid),
        listStudentAiReports(account.uid),
        listPublishedMentorFeedbackForStudent(account.uid),
        listStudentGrowthMetrics(account.uid),
        listDocumentsForStudent(account.uid),
        listMentoringSessionsForStudent(account.uid),
        listMteMessagesForStudent(account.uid),
      ]);
      setStudentProfile(profile);
      setPublishedCycles(cycles);
      setStudentSubmissions(subs);
      setStudentAiReports(reports);
      setStudentMentorFeedbacks(mfb);
      setStudentGrowthMetrics(metrics);
      setStudentDocuments(docs);
      setStudentSessions(sessions);
      setStudentMessages(messages);
    } else if (account.role === 'mentor') {
      const [mProfile, roster, subs, reports, mfb, metrics, sessions, messages] = await Promise.all([
        getMentorProfile(account.uid),
        listAssignedStudentsForMentor(account.uid),
        listMentorMteSubmissions(account.uid),
        listMentorAiReports(account.uid),
        listMentorAuthoredFeedback(account.uid),
        listMentorGrowthMetrics(account.uid),
        listMentoringSessionsForMentor(account.uid),
        listMteMessagesForMentor(account.uid),
      ]);
      setMentorProfile(
        mProfile || {
          uid: account.uid,
          fullName: account.fullName,
          expertise: 'Academic & Personal Mentorship',
          maxStudents: 15,
        }
      );
      setAssignedStudents(roster);
      setMentorSubmissions(subs);
      setMentorAiReports(reports);
      setMentorFeedbacks(mfb);
      setMentorMetrics(metrics);
      setMentorSessions(sessions);
      setMentorMessages(messages);
    } else if (account.role === 'admin' || account.role === 'foundation_member') {
      if (!isBootstrapAdminEmail(activeUser.email)) {
        const cycles = await listPublishedCycles();
        setAllCycles(cycles);
        setAllUsers([]);
        setAllStudents([]);
        setAllMentors([]);
        setAllInvites([]);
        setAllRoleRequests([]);
        setAllSubmissions([]);
        setAllAiReports([]);
        setAllMentorFeedbacks([]);
        setAllGrowthMetrics([]);
        setAllSessions([]);
        setAllMessages([]);
        setAuditLogs([]);
        return;
      }

      const [
        uList,
        sList,
        mList,
        invList,
        reqList,
        cycList,
        subList,
        repList,
        mfbList,
        metList,
        sessList,
        msgList,
        logs,
      ] = await Promise.all([
        listAllUsersAdmin(),
        listAllStudentProfilesAdmin(),
        listAllMentorProfilesAdmin(),
        listMentorInvitesAdmin(),
        listRoleRequestsAdmin(),
        listAllCyclesAdmin(),
        listAllMteSubmissionsAdmin(),
        listAllAiReportsAdmin(),
        listAllMentorFeedbackAdmin(),
        listAllGrowthMetricsAdmin(),
        listAllMentoringSessionsAdmin(),
        listAllMteMessagesAdmin(),
        listAuditLogsAdmin(),
      ]);

      // Ensure the live current calendar month cycle is automatically published for students
      const livePreset = getLiveCyclePreset();
      if (!cycList.some((c) => c.id === livePreset.id)) {
        const liveCycle: Omit<MteCycle, 'createdAt' | 'updatedAt'> = {
          ...livePreset,
          status: 'published',
          createdBy: account.uid,
        };
        await createOrUpdateCycle(liveCycle);
        cycList.unshift(liveCycle);
      }

      setAllUsers(uList);
      setAllStudents(sList);
      setAllMentors(mList);
      setAllInvites(invList);
      setAllRoleRequests(reqList);
      setAllCycles(cycList);
      setAllSubmissions(subList);
      setAllAiReports(repList);
      setAllMentorFeedbacks(mfbList);
      setAllGrowthMetrics(metList);
      setAllSessions(sessList);
      setAllMessages(msgList);
      setAuditLogs(logs);
    }
  }, []);

  const syncSignedInUser = useCallback(
    async (user: User | null) => {
      if (!user) {
        setUserAccount(null);
        setStudentProfile(null);
        setMentorProfile(null);
        setMentorInvite(null);
        setRoleRequest(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        await user.getIdToken();
        let explicitLogin: PortalIntent | null = null;
        let currentIntent: PortalIntent = 'student';
        try {
          const explicit = sessionStorage.getItem('guruji_explicit_login');
          if (explicit === 'student' || explicit === 'mentor' || explicit === 'admin') {
            explicitLogin = explicit;
            sessionStorage.removeItem('guruji_explicit_login');
          }
          const saved = sessionStorage.getItem('guruji_intended_portal');
          if (saved === 'student' || saved === 'mentor' || saved === 'admin') {
            currentIntent = saved;
          }
        } catch {
          // ignore
        }

        let account = await getUserAccount(user.uid);
        if (
          !account &&
          user.emailVerified &&
          isBootstrapAdminEmail(user.email) &&
          currentIntent === 'admin'
        ) {
          account = await ensureBootstrapAdminRecords(
            user.uid,
            user.email || '',
            user.displayName || 'Foundation Administrator'
          );
        }

        if (account && explicitLogin) {
          if (isBootstrapAdminEmail(user.email)) {
            if (explicitLogin === 'student' && account.role !== 'student') {
              const existingStudent = await getStudentProfile(user.uid);
              if (existingStudent) {
                account = await switchBootstrapPortalRole({
                  uid: user.uid,
                  email: user.email || '',
                  fullName: user.displayName || account.fullName,
                  targetRole: 'student',
                });
              } else {
                account = null;
              }
            } else if (explicitLogin === 'mentor' && account.role !== 'mentor' && user.emailVerified) {
              account = await switchBootstrapPortalRole({
                uid: user.uid,
                email: user.email || '',
                fullName: user.displayName || account.fullName,
                targetRole: 'mentor',
              });
            } else if (explicitLogin === 'admin' && account.role !== 'admin' && user.emailVerified) {
              const adminAcc = await ensureBootstrapAdminRecords(
                user.uid,
                user.email || '',
                user.displayName || 'Foundation Administrator'
              );
              account = await switchBootstrapPortalRole({
                uid: user.uid,
                email: user.email || '',
                fullName: user.displayName || adminAcc.fullName,
                targetRole: 'admin',
              });
            }
          } else {
            const roleMatchesPortal =
              (explicitLogin === 'student' && account.role === 'student') ||
              (explicitLogin === 'mentor' && account.role === 'mentor') ||
              (explicitLogin === 'admin' &&
                (account.role === 'admin' || account.role === 'foundation_member'));

            if (!roleMatchesPortal) {
              const expectedLabel =
                account.role === 'student'
                  ? 'Student'
                  : account.role === 'mentor'
                  ? 'Mentor'
                  : 'Admin';
              clearPendingStudentAuth();
              await signOut(auth);
              setUserAccount(null);
              setStudentProfile(null);
              setMentorProfile(null);
              setAuthError(
                `This account is registered as a ${expectedLabel}. Please sign in through the ${expectedLabel} Login.`
              );
              setAuthLoading(false);
              return;
            }
          }
        }

        const pendingStudent = readPendingStudentAuth();
        const matchesPendingStudent =
          !!pendingStudent &&
          !!user.email &&
          pendingStudent.email.toLowerCase() === user.email.toLowerCase();

        // Automatically create profile for brand-new verified students (or restore existing records untouched)
        if (!account && (currentIntent === 'student' || explicitLogin === 'student') && matchesPendingStudent && user.email) {
          const loadedSettings = await getFoundationSettings().catch(() => null);
          const created = await registerStudentAccount({
            uid: user.uid,
            email: user.email,
            fullName: pendingStudent.fullName,
            institution: pendingStudent.institution,
            courseOrGrade: 'Scholar',
            academicYear: loadedSettings?.currentAcademicYear || '2026-2027',
          });
          clearPendingStudentAuth();
          account = created.account;
        } else if (account && account.role === 'student') {
          const existingProfile = await getStudentProfile(user.uid);
          if (!existingProfile && matchesPendingStudent && user.email) {
            const loadedSettings = await getFoundationSettings().catch(() => null);
            await registerStudentAccount({
              uid: user.uid,
              email: user.email,
              fullName: pendingStudent.fullName,
              institution: pendingStudent.institution,
              courseOrGrade: 'Scholar',
              academicYear: loadedSettings?.currentAcademicYear || '2026-2027',
            });
          }
          clearPendingStudentAuth();
        }

        if (account) {
          setUserAccount(account);
          if (account.role !== 'student' && !user.emailVerified) {
            setAuthLoading(false);
            return;
          }
          setActiveTab('dashboard');
          try {
            await loadPortalData(account);
          } catch (loadErr) {
            setPortalError(
              loadErr instanceof Error ? loadErr.message : 'Unable to refresh some portal records.'
            );
          }
        } else {
          setUserAccount(null);
          if (user.email && user.emailVerified) {
            const [invite, req] = await Promise.all([
              checkMentorInvite(user.email),
              getMyRoleRequest(user.uid),
            ]);
            setMentorInvite(invite);
            setRoleRequest(req);
          }
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to verify user profile.');
      } finally {
        setAuthLoading(false);
      }
    },
    [loadPortalData]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void syncSignedInUser(user);
    });
    return () => unsub();
  }, [syncSignedInUser]);

  const handleSelectIntendedPortal = (portal: PortalIntent) => {
    setIntendedPortal(portal);
    setAuthError('');
    try {
      sessionStorage.setItem('guruji_intended_portal', portal);
    } catch {
      // ignore
    }
  };

  const hashAndPersistPasswordCredential = async (
    user: User,
    plainPassword: string
  ): Promise<void> => {
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/auth/password-hash', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: plainPassword }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        if (res.status === 404 || res.status === 405 || !contentType.toLowerCase().includes('application/json')) {
          return;
        }
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || 'Failed to secure password credentials.');
      }
      if (!contentType.toLowerCase().includes('application/json')) {
        return;
      }
      const data = (await res.json()) as { passwordHash?: string };
      if (!data.passwordHash) return;
      await saveAccountCredentialHash({
        uid: user.uid,
        email: (user.email || '').toLowerCase(),
        passwordHash: data.passwordHash,
      });
    } catch (err) {
      if (err instanceof SyntaxError) return;
      throw err;
    }
  };

  const verifyOrSyncPasswordCredential = async (
    user: User,
    plainPassword: string
  ): Promise<void> => {
    const existingCred = await getAccountCredentialHash(user.uid);
    if (!existingCred) {
      await hashAndPersistPasswordCredential(user, plainPassword);
      return;
    }
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/auth/verify-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          password: plainPassword,
          passwordHash: existingCred.passwordHash,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.toLowerCase().includes('application/json')) {
        const data = (await res.json()) as { valid?: boolean };
        if (!data.valid) {
          // Synchronize bcrypt credential hash after an out-of-band Firebase password reset
          await hashAndPersistPasswordCredential(user, plainPassword);
        }
      }
    } catch {
      // Static deployments without /api/* rely on Firebase Auth password verification
    }
  };

  const handleStudentRegisterWithPassword = async (data: {
    fullName: string;
    institution: string;
    email: string;
    password: string;
  }) => {
    setAuthError('');
    const parsed = studentPasswordRegisterSchema.safeParse(data);
    if (!parsed.success) {
      throw new Error(
        parsed.error.issues[0]?.message ||
          'Please fill in Student Full Name, College Name, Email Address, and Password.'
      );
    }

    handleSelectIntendedPortal('student');
    savePendingStudentAuth({
      fullName: parsed.data.fullName,
      institution: parsed.data.institution,
      email: parsed.data.email,
    });
    try {
      sessionStorage.setItem('guruji_explicit_login', 'student');
    } catch {
      // ignore
    }

    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        parsed.data.email,
        parsed.data.password
      );
      await updateProfile(cred.user, { displayName: parsed.data.fullName }).catch(() => undefined);
      await hashAndPersistPasswordCredential(cred.user, parsed.data.password);
      markRegisteredStudent();
    } catch (err) {
      clearPendingStudentAuth();
      try {
        sessionStorage.removeItem('guruji_explicit_login');
      } catch {
        // ignore
      }
      const msg = formatFirebaseStudentAuthError(err);
      const code = (err as { code?: string } | null)?.code;
      const wrapped = new Error(msg) as Error & { code?: string };
      wrapped.code = code;
      setAuthError(msg);
      throw wrapped;
    }
  };

  const handleStudentLoginWithPassword = async (data: {
    email: string;
    password: string;
  }) => {
    setAuthError('');
    const parsed = studentPasswordLoginSchema.safeParse(data);
    if (!parsed.success) {
      throw new Error(
        parsed.error.issues[0]?.message || 'Please enter your Email Address and Password.'
      );
    }

    handleSelectIntendedPortal('student');
    try {
      sessionStorage.setItem('guruji_explicit_login', 'student');
    } catch {
      // ignore
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, parsed.data.email, parsed.data.password);
      await verifyOrSyncPasswordCredential(cred.user, parsed.data.password);
      markRegisteredStudent();
    } catch (err) {
      try {
        sessionStorage.removeItem('guruji_explicit_login');
      } catch {
        // ignore
      }
      const msg = formatFirebaseStudentAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const handleStaffLoginWithPassword = async (
    portal: 'mentor' | 'admin',
    data: { email: string; password: string }
  ) => {
    setAuthError('');
    const parsed = studentPasswordLoginSchema.safeParse(data);
    if (!parsed.success) {
      throw new Error(
        parsed.error.issues[0]?.message || 'Please enter your Email Address and Password.'
      );
    }

    handleSelectIntendedPortal(portal);
    try {
      sessionStorage.setItem('guruji_explicit_login', portal);
    } catch {
      // ignore
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, parsed.data.email, parsed.data.password);
      await verifyOrSyncPasswordCredential(cred.user, parsed.data.password);
      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user).catch(() => undefined);
      }
    } catch (err) {
      try {
        sessionStorage.removeItem('guruji_explicit_login');
      } catch {
        // ignore
      }
      const msg = formatFirebaseStudentAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const handleStaffRegisterWithPassword = async (
    portal: 'mentor' | 'admin',
    data: { fullName: string; email: string; password: string }
  ) => {
    setAuthError('');
    const cleanName = data.fullName.trim();
    const parsed = studentPasswordLoginSchema.safeParse({
      email: data.email,
      password: data.password,
    });
    if (cleanName.length < 2) {
      throw new Error('Full name is required (at least 2 characters).');
    }
    if (!parsed.success) {
      throw new Error(
        parsed.error.issues[0]?.message || 'Please enter a valid Email Address and Password.'
      );
    }
    if (parsed.data.password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    handleSelectIntendedPortal(portal);
    try {
      sessionStorage.setItem('guruji_explicit_login', portal);
    } catch {
      // ignore
    }

    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        parsed.data.email,
        parsed.data.password
      );
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
      await hashAndPersistPasswordCredential(cred.user, parsed.data.password);
      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user).catch(() => undefined);
      }
    } catch (err) {
      try {
        sessionStorage.removeItem('guruji_explicit_login');
      } catch {
        // ignore
      }
      const msg = formatFirebaseStudentAuthError(err);
      const code = (err as { code?: string } | null)?.code;
      const wrapped = new Error(msg) as Error & { code?: string };
      wrapped.code = code;
      setAuthError(msg);
      throw wrapped;
    }
  };

  const handlePasswordReset = async (email: string) => {
    setAuthError('');
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      throw new Error('Enter your email address first to reset your password.');
    }
    try {
      await sendPasswordResetEmail(auth, trimmed);
    } catch (err) {
      const msg = formatFirebaseStudentAuthError(err);
      throw new Error(msg);
    }
  };

  const handleResendVerificationEmail = async () => {
    if (!auth.currentUser) {
      throw new Error('Please sign in first.');
    }
    await sendEmailVerification(auth.currentUser);
  };

  const handleReloadEmailVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setFirebaseUser(auth.currentUser);
    if (auth.currentUser.emailVerified) {
      await syncSignedInUser(auth.currentUser);
      return true;
    }
    return false;
  };

  const handleSignOut = async () => {
    clearPendingStudentAuth();
    await signOut(auth);
    setUserAccount(null);
    setStudentProfile(null);
    setMentorProfile(null);
    setActiveTab('dashboard');
  };

  const handleRefreshAll = async () => {
    if (!auth.currentUser || !userAccount) return;
    try {
      await loadPortalData(userAccount);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Failed to refresh portal data.');
    }
  };

  if (
    !firebaseUser ||
    !userAccount ||
    (userAccount.role === 'student' && !studentProfile) ||
    (userAccount.role !== 'student' && !firebaseUser.emailVerified)
  ) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        authLoading={authLoading}
        intendedPortal={intendedPortal}
        onSelectIntendedPortal={handleSelectIntendedPortal}
        onStudentRegisterWithPassword={handleStudentRegisterWithPassword}
        onStudentLoginWithPassword={handleStudentLoginWithPassword}
        onStaffRegisterWithPassword={handleStaffRegisterWithPassword}
        onStaffLoginWithPassword={handleStaffLoginWithPassword}
        onPasswordReset={handlePasswordReset}
        onResendVerificationEmail={handleResendVerificationEmail}
        onReloadEmailVerification={handleReloadEmailVerification}
        onSignOut={handleSignOut}
        onActivateBootstrapAdmin={async () => {
          if (!firebaseUser?.email || !isBootstrapAdminEmail(firebaseUser.email)) {
            throw new Error('Only the designated coordinator email can activate Admin.');
          }
          const adminAccount = await ensureBootstrapAdminRecords(
            firebaseUser.uid,
            firebaseUser.email,
            firebaseUser.displayName || 'Foundation Administrator'
          );
          const switched = await switchBootstrapPortalRole({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            fullName: firebaseUser.displayName || adminAccount.fullName,
            targetRole: 'admin',
          });
          setUserAccount(switched);
          setActiveTab('dashboard');
          await loadPortalData(switched);
        }}
        mentorInvite={mentorInvite}
        existingRoleRequest={roleRequest}
        authError={authError}
        onRegisterStudent={async (data) => {
          if (!firebaseUser?.email) throw new Error('Verified email address is required.');
          const { account } = await registerStudentAccount({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            fullName: data.fullName,
            institution: data.institution,
            courseOrGrade: 'Scholar',
            academicYear: settings.currentAcademicYear || '2026-2027',
          });
          handleSelectIntendedPortal('student');
          setUserAccount(account);
          await loadPortalData(account);
        }}
        onRegisterMentor={async (data) => {
          if (!firebaseUser?.email || !mentorInvite) {
            throw new Error('Authorized mentor invitation required.');
          }
          const { account } = await registerMentorAccount({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            ...data,
            intendedRole: mentorInvite.intendedRole,
          });
          handleSelectIntendedPortal('mentor');
          setUserAccount(account);
          await loadPortalData(account);
        }}
        onSubmitRoleRequest={async (data) => {
          if (!firebaseUser?.email) throw new Error('Verified email address is required.');
          await submitRoleAccessRequest({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            ...data,
          });
          const req = await getMyRoleRequest(firebaseUser.uid);
          setRoleRequest(req);
        }}
      />
    );
  }

  if (userAccount.status === 'suspended') {
    return (
      <div className="min-h-screen bg-[#F7F8F6] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-4">
          <h1 className="font-display text-xl font-semibold">Account Suspended</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Your Guruji Education Foundation portal access is currently suspended. Contact a Foundation Administrator for assistance.
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0F5C4D] rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const navItems: NavItem[] =
    userAccount.role === 'student'
      ? [
          { id: 'dashboard', label: 'Dashboard' },
          { id: 'performance', label: 'My Performance' },
          { id: 'growth', label: 'Growth & Recommendations' },
          { id: 'mentor_feedback', label: 'Mentor Feedback' },
          { id: 'history', label: 'MTE History' },
          { id: 'profile', label: 'Student Profile' },
        ]
      : userAccount.role === 'mentor'
      ? [
          { id: 'dashboard', label: 'Assigned Scholars' },
          { id: 'profile', label: 'Mentor Profile' },
        ]
      : [
          { id: 'dashboard', label: 'Overview' },
          { id: 'users', label: 'Users & Mentors' },
          { id: 'cycles', label: 'MTE Cycles' },
          { id: 'settings', label: 'Settings & Audit' },
        ];

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-[#F7F8F6] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopNav
        navItems={navItems}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadNotificationsCount={unreadCount}
        onOpenNotifications={() => setNotifOpen(true)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onSignOut={() => void handleSignOut()}
        userName={userAccount.fullName}
      />

      <main className="max-w-[1360px] mx-auto px-6 py-8">
        {portalError && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl flex items-center justify-between gap-4 text-sm text-red-700 dark:text-red-300">
            <span>{portalError}</span>
            <button
              type="button"
              onClick={() => setPortalError('')}
              className="text-xs underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        {userAccount.role === 'student' && studentProfile && (
          <StudentPortal
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            userEmail={userAccount.email}
            studentProfile={studentProfile}
            cycles={publishedCycles}
            submissions={studentSubmissions}
            aiReports={studentAiReports}
            mentorFeedbacks={studentMentorFeedbacks}
            growthMetrics={studentGrowthMetrics}
            documents={studentDocuments}
            mentoringSessions={studentSessions}
            mteMessages={studentMessages}
            settings={settings}
            onRefreshAll={handleRefreshAll}
          />
        )}

        {userAccount.role === 'mentor' && mentorProfile && (
          <MentorPortal
            activeTab={activeTab}
            mentorEmail={userAccount.email}
            mentorProfile={mentorProfile}
            assignedStudents={assignedStudents}
            submissions={mentorSubmissions}
            aiReports={mentorAiReports}
            mentorFeedbacks={mentorFeedbacks}
            growthMetrics={mentorMetrics}
            mentoringSessions={mentorSessions}
            mteMessages={mentorMessages}
            onRefreshAll={handleRefreshAll}
          />
        )}

        {(userAccount.role === 'admin' || userAccount.role === 'foundation_member') && (
          <AdminPortal
            activeTab={activeTab}
            adminUser={userAccount}
            users={allUsers}
            students={allStudents}
            mentors={allMentors}
            invites={allInvites}
            roleRequests={allRoleRequests}
            cycles={allCycles}
            submissions={allSubmissions}
            aiReports={allAiReports}
            mentorFeedbacks={allMentorFeedbacks}
            growthMetrics={allGrowthMetrics}
            mentoringSessions={allSessions}
            mteMessages={allMessages}
            auditLogs={auditLogs}
            settings={settings}
            onRefreshAll={handleRefreshAll}
          />
        )}
      </main>

      {/* Notifications Drawer */}
      {notifOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 p-6 flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-lg font-semibold">Notifications</h2>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 py-2">
              {notifications.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`py-3.5 space-y-1 ${n.read ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </p>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await markNotificationRead(n.id);
                              await handleRefreshAll();
                            } catch (err) {
                              setPortalError(
                                err instanceof Error ? err.message : 'Unable to mark notification read.'
                              );
                            }
                          }}
                          className="text-[11px] font-medium text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer shrink-0"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
