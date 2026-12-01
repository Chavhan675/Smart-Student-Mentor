import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, BookOpen, MailCheck, ShieldCheck, UserCheck } from 'lucide-react';
import { isBootstrapAdminEmail } from '../lib/firestore-service.ts';
import { mentorRegistrationSchema, studentQuickEntrySchema } from '../lib/validation.ts';
import type { MentorInvite, RoleRequest } from '../types/mte.ts';

export type PortalIntent = 'student' | 'mentor' | 'admin';

interface AuthGateProps {
  firebaseUser: User | null;
  authLoading: boolean;
  intendedPortal: PortalIntent;
  onSelectIntendedPortal: (portal: PortalIntent) => void;
  onGoogleSignIn: (portal: PortalIntent) => Promise<void>;
  onSendStudentVerificationLink: (data: {
    fullName: string;
    institution: string;
    email: string;
  }) => Promise<void>;
  onCompleteStudentEmailLink: (data: {
    fullName: string;
    institution: string;
    email: string;
  }) => Promise<void>;
  verificationSentEmail: string;
  onResetVerificationSent: () => void;
  needsEmailLinkConfirm: boolean;
  onSignOut: () => Promise<void>;
  onActivateBootstrapAdmin: () => Promise<void>;
  mentorInvite: MentorInvite | null;
  existingRoleRequest: RoleRequest | null;
  onRegisterStudent: (data: {
    fullName: string;
    institution: string;
  }) => Promise<void>;
  onRegisterMentor: (data: {
    fullName: string;
    expertise: string;
    organizationUnit: string;
    bio: string;
    maxStudents: number;
  }) => Promise<void>;
  onSubmitRoleRequest: (data: {
    fullName: string;
    requestedRole: 'mentor' | 'foundation_member';
    justification: string;
  }) => Promise<void>;
  authError: string;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  firebaseUser,
  authLoading,
  intendedPortal,
  onSelectIntendedPortal,
  onGoogleSignIn,
  onSendStudentVerificationLink,
  onCompleteStudentEmailLink,
  verificationSentEmail,
  onResetVerificationSent,
  needsEmailLinkConfirm,
  onSignOut,
  onActivateBootstrapAdmin,
  mentorInvite,
  existingRoleRequest,
  onRegisterStudent,
  onRegisterMentor,
  onSubmitRoleRequest,
  authError,
}) => {
  const [registrationMode, setRegistrationMode] = useState<'student' | 'mentor_request'>(
    mentorInvite || intendedPortal === 'mentor' ? 'mentor_request' : 'student'
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Student 3-field form
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [institution, setInstitution] = useState('');
  const [studentEmail, setStudentEmail] = useState(firebaseUser?.email || '');

  // Mentor fields
  const [expertise, setExpertise] = useState('');
  const [organizationUnit, setOrganizationUnit] = useState('Guruji Education Foundation');
  const [bio, setBio] = useState('');
  const [maxStudents, setMaxStudents] = useState(15);

  // Mentor request fields
  const [requestedRole, setRequestedRole] = useState<'mentor' | 'foundation_member'>('mentor');
  const [justification, setJustification] = useState('');

  const prefilledUidRef = useRef<string | null>(null);
  const studentCardRef = useRef<HTMLDivElement | null>(null);
  const studentNameInputRef = useRef<HTMLInputElement | null>(null);

  const focusStudentLoginForm = () => {
    onSelectIntendedPortal('student');
    setFormError('');
    setTimeout(() => {
      studentCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      studentNameInputRef.current?.focus();
    }, 50);
  };

  useEffect(() => {
    if (firebaseUser?.uid && prefilledUidRef.current !== firebaseUser.uid) {
      prefilledUidRef.current = firebaseUser.uid;
      if (firebaseUser.displayName) {
        setFullName(firebaseUser.displayName);
      }
      if (firebaseUser.email) {
        setStudentEmail(firebaseUser.email);
      }
    } else if (!firebaseUser) {
      prefilledUidRef.current = null;
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (mentorInvite || intendedPortal === 'mentor') {
      setRegistrationMode('mentor_request');
    } else if (intendedPortal === 'student') {
      setRegistrationMode('student');
    }
  }, [mentorInvite, intendedPortal]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F7F8F6] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#0F5C4D] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-400">Loading Guruji Education Foundation...</p>
        </div>
      </div>
    );
  }

  // Signed-in user needs profile registration
  if (firebaseUser) {
    return (
      <div className="min-h-screen bg-[#F7F8F6] dark:bg-slate-950 py-12 px-6">
        <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs font-medium text-[#0F5C4D] dark:text-teal-400 mb-1">
                Account Onboarding · {firebaseUser.email}
              </p>
              <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                Complete Your Foundation Profile
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Sign Out / Switch Account
            </button>
          </div>

          {intendedPortal === 'admin' && !mentorInvite && (
            <div className="mt-6 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg flex flex-wrap items-center justify-between gap-4">
              {isBootstrapAdminEmail(firebaseUser.email) ? (
                <>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Coordinator Admin Option Available
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      You can enter the Foundation Admin Portal or continue registering as a Student below.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={async () => {
                      setSubmitting(true);
                      setFormError('');
                      try {
                        await onActivateBootstrapAdmin();
                      } catch (err) {
                        setFormError(
                          err instanceof Error ? err.message : 'Unable to open Admin Portal.'
                        );
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg cursor-pointer"
                  >
                    Open Admin Portal
                  </button>
                </>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Foundation Admin access requires coordinator authorization. You can register immediately as a Student or submit a Staff/Mentor access request below.
                </p>
              )}
            </div>
          )}

          {mentorInvite ? (
            <div className="mt-6 p-4 bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-lg">
              <p className="text-sm font-medium text-teal-900 dark:text-teal-200">
                Pre-Authorized Invitation Verified ({mentorInvite.intendedRole.replace('_', ' ')})
              </p>
              <p className="text-xs text-teal-800 dark:text-teal-300 mt-1">
                Complete your mentor profile below to activate your authorized Guruji Education Foundation portal.
              </p>
            </div>
          ) : (
            <div className="mt-6 flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => {
                  setRegistrationMode('student');
                  setFormError('');
                }}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  registrationMode === 'student'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Register as Student
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegistrationMode('mentor_request');
                  setFormError('');
                }}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  registrationMode === 'mentor_request'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Request Mentor / Staff Access
              </button>
            </div>
          )}

          {(formError || authError) && (
            <div className="mt-5 p-3.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-sm text-red-700 dark:text-red-300">
              {formError || authError}
            </div>
          )}

          {mentorInvite ? (
            <form
              className="mt-6 space-y-5"
              onSubmit={async (e) => {
                e.preventDefault();
                setFormError('');
                const parsed = mentorRegistrationSchema.safeParse({
                  fullName,
                  expertise,
                  organizationUnit,
                  bio,
                  maxStudents,
                });
                if (!parsed.success) {
                  setFormError(parsed.error.issues[0]?.message || 'Please check your mentor registration fields.');
                  return;
                }
                setSubmitting(true);
                try {
                  await onRegisterMentor(parsed.data);
                } catch (err) {
                  setFormError(err instanceof Error ? err.message : 'Failed to register mentor profile.');
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Ananya Deshmukh"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Area of Expertise
                  </label>
                  <input
                    type="text"
                    required
                    value={expertise}
                    onChange={(e) => setExpertise(e.target.value)}
                    placeholder="Engineering, Literature & Study Skills"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Foundation Chapter / Unit
                  </label>
                  <input
                    type="text"
                    value={organizationUnit}
                    onChange={(e) => setOrganizationUnit(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Max Assigned Students
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={maxStudents}
                    onChange={(e) => setMaxStudents(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Mentorship Bio
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Share your background and how you guide scholars..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? 'Activating Mentor Account...' : 'Activate Mentor Account'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : registrationMode === 'student' ? (
            <form
              className="mt-6 space-y-5"
              onSubmit={async (e) => {
                e.preventDefault();
                setFormError('');
                const parsed = studentQuickEntrySchema.safeParse({
                  fullName,
                  institution,
                  email: firebaseUser.email || studentEmail,
                });
                if (!parsed.success) {
                  setFormError(parsed.error.issues[0]?.message || 'Please review your registration details.');
                  return;
                }
                setSubmitting(true);
                try {
                  await onRegisterStudent({
                    fullName: parsed.data.fullName,
                    institution: parsed.data.institution,
                  });
                } catch (err) {
                  setFormError(err instanceof Error ? err.message : 'Registration failed.');
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Student Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full name of the student"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    College Name
                  </label>
                  <input
                    type="text"
                    required
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="Name of college or educational institution"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address (Verified)
                  </label>
                  <input
                    type="email"
                    readOnly
                    value={firebaseUser.email || studentEmail}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? 'Entering Student Dashboard...' : 'Continue to Student Dashboard'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="mt-6">
              {existingRoleRequest ? (
                <div className="p-5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg space-y-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Access Request Status: {existingRoleRequest.status.toUpperCase()}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Requested Role: {existingRoleRequest.requestedRole} · Submitted for {existingRoleRequest.email}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Once a Foundation Administrator approves your request, refresh this page to enter your Mentor Portal.
                  </p>
                </div>
              ) : (
                <form
                  className="space-y-5"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setFormError('');
                    if (fullName.trim().length < 2 || justification.trim().length < 5) {
                      setFormError('Please provide your full name and a brief justification.');
                      return;
                    }
                    setSubmitting(true);
                    try {
                      await onSubmitRoleRequest({
                        fullName: fullName.trim(),
                        requestedRole,
                        justification: justification.trim(),
                      });
                    } catch (err) {
                      setFormError(err instanceof Error ? err.message : 'Failed to submit role request.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Requested Role
                      </label>
                      <select
                        value={requestedRole}
                        onChange={(e) => setRequestedRole(e.target.value as 'mentor' | 'foundation_member')}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      >
                        <option value="mentor">Mentor</option>
                        <option value="foundation_member">Foundation Member</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Mentorship Background & Authorization Note
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={justification}
                      onChange={(e) => setJustification(e.target.value)}
                      placeholder="Describe your association with Guruji Education Foundation..."
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {submitting ? 'Submitting Request...' : 'Submit Authorization Request'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Unauthenticated Institutional Entry View
  return (
    <div className="min-h-screen bg-[#F7F8F6] dark:bg-slate-950 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Guruji Education Foundation
          </span>
          <button
            type="button"
            onClick={focusStudentLoginForm}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Student Login
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-12 space-y-16">
        {/* Hero Split with Role-Based Login & Registration Selector */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
            <h1 className="font-display text-4xl lg:text-5xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.15] max-w-xl [text-wrap:balance]">
              Monthly Thinking Exercise &amp; Mentorship
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Register or sign in as a Student with your name, college, and email address to complete your monthly reflection and view your growth reports.
            </p>

            {/* Role Selector Box */}
            <div
              ref={studentCardRef}
              id="student-login-card"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 max-w-xl"
            >
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    ['student', 'Student'],
                    ['mentor', 'Mentor'],
                    ['admin', 'Admin'],
                  ] as const
                ).map(([roleKey, roleLabel]) => (
                  <button
                    key={roleKey}
                    type="button"
                    onClick={() => {
                      onSelectIntendedPortal(roleKey);
                      setFormError('');
                    }}
                    className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      intendedPortal === roleKey
                        ? 'bg-white dark:bg-slate-900 text-[#0F5C4D] dark:text-teal-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {roleLabel}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {intendedPortal === 'student'
                    ? needsEmailLinkConfirm
                      ? 'Confirm Your Details to Complete Sign In'
                      : verificationSentEmail
                      ? 'Verify Your Email Address'
                      : 'Student Login & Registration'
                    : intendedPortal === 'mentor'
                    ? 'Mentor Login & Access Request'
                    : 'Foundation Admin Sign In'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {intendedPortal === 'student'
                    ? needsEmailLinkConfirm
                      ? 'Confirm your Student Name, College Name, and Email Address to finish opening your verified link on this device.'
                      : verificationSentEmail
                      ? `We sent a secure verification link to ${verificationSentEmail}. Open your email and click the link to access your Student Dashboard.`
                      : 'Enter your Student Name, College Name, and Email Address. We will verify your email securely and load your dashboard and MTE history.'
                    : intendedPortal === 'mentor'
                    ? 'Invited mentors enter directly upon Google sign-in; new mentors can submit an authorization request in one step.'
                    : 'For designated Guruji Education Foundation coordinators managing MTE cycles, mentor assignments, and settings.'}
                </p>
              </div>

              {(formError || authError) && (
                <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                  {formError || authError}
                </div>
              )}

              {intendedPortal === 'student' ? (
                verificationSentEmail && !needsEmailLinkConfirm ? (
                  <div className="space-y-4">
                    <div className="p-4 bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-lg space-y-2">
                      <div className="flex items-center gap-2 text-[#0F5C4D] dark:text-teal-300 font-semibold text-sm">
                        <MailCheck className="w-4 h-4 shrink-0" />
                        <span>Verification Link Sent</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        Check <span className="font-semibold">{verificationSentEmail}</span> (and Spam/Promotions if needed). Existing students automatically restore their MTE history and mentor feedback.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={async () => {
                          setFormError('');
                          setSubmitting(true);
                          try {
                            await onSendStudentVerificationLink({
                              fullName,
                              institution,
                              email: verificationSentEmail,
                            });
                          } catch (err) {
                            setFormError(
                              err instanceof Error ? err.message : 'Unable to resend verification link.'
                            );
                          } finally {
                            setSubmitting(false);
                          }
                        }}
                        className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                      >
                        {submitting ? 'Resending...' : 'Resend Verification Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormError('');
                          onResetVerificationSent();
                        }}
                        className="px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                      >
                        Use Different Details
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    className="space-y-3.5"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setFormError('');
                      const parsed = studentQuickEntrySchema.safeParse({
                        fullName,
                        institution,
                        email: studentEmail,
                      });
                      if (!parsed.success) {
                        setFormError(
                          parsed.error.issues[0]?.message ||
                            'Please fill in Student Name, College Name, and Email Address.'
                        );
                        return;
                      }
                      setSubmitting(true);
                      try {
                        if (needsEmailLinkConfirm) {
                          await onCompleteStudentEmailLink(parsed.data);
                        } else {
                          await onSendStudentVerificationLink(parsed.data);
                        }
                      } catch (err) {
                        setFormError(
                          err instanceof Error ? err.message : 'Unable to verify student details.'
                        );
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                  >
                    <div>
                      <label
                        htmlFor="student-full-name"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Student Name
                      </label>
                      <input
                        id="student-full-name"
                        ref={studentNameInputRef}
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name of the student"
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="student-college-name"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        College Name
                      </label>
                      <input
                        id="student-college-name"
                        type="text"
                        required
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                        placeholder="Name of your college or educational institution"
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="student-email-address"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Email Address
                      </label>
                      <input
                        id="student-email-address"
                        type="email"
                        required
                        value={studentEmail}
                        onChange={(e) => setStudentEmail(e.target.value)}
                        placeholder="student@example.com"
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0F5C4D]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      {submitting
                        ? needsEmailLinkConfirm
                          ? 'Verifying & Signing In...'
                          : 'Sending Verification Link...'
                        : needsEmailLinkConfirm
                        ? 'Complete Verification & Enter Dashboard'
                        : 'Sign In / Register as Student'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn(intendedPortal)}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463A] rounded-lg transition-colors cursor-pointer"
                >
                  {intendedPortal === 'mentor'
                    ? 'Sign In / Register as Mentor (Google)'
                    : 'Sign In as Foundation Admin (Google)'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[340px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800 relative">
              <img
                src="/src/assets/images/foundation_hero_banner_1795630316415.jpg"
                alt="Guruji Education Foundation scholars studying and reflecting in a sunlit library"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white">
                <p className="text-sm font-medium">
                  Academics, reading, daily habits, essays, and mentor guidance in one permanent record.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Three Role Portals Quick Entry */}
        <section id="portals" className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div id="pillars" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 text-[#0F5C4D] dark:text-teal-400">
                <BookOpen className="w-5 h-5" />
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Student Portal
                </h2>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Complete your 11-section Monthly Thinking Exercise, write your monthly essay, track personal growth, and read your full feedback reports.
              </p>
            </div>
            <button
              type="button"
              onClick={focusStudentLoginForm}
              className="text-left text-xs font-semibold text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
            >
              Open Student Login / Registration →
            </button>
          </div>

          <div id="mte-framework" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 text-[#0F5C4D] dark:text-teal-400">
                <UserCheck className="w-5 h-5" />
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Mentor Portal
                </h2>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Review assigned students&apos; full MTE submissions alongside growth and essay reports, track progress trends, and publish personalized guidance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onGoogleSignIn('mentor')}
              className="text-left text-xs font-semibold text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
            >
              Open Mentor Login / Request →
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 text-[#0F5C4D] dark:text-teal-400">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Foundation Admin Portal
                </h2>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Publish MTE cycles, authorize mentors, assign student-mentor pairs, and monitor progress across the Foundation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onGoogleSignIn('admin')}
              className="text-left text-xs font-semibold text-[#0F5C4D] dark:text-teal-400 hover:underline cursor-pointer"
            >
              Open Admin Sign In →
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
