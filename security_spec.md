# Security Specification — Guruji Education Foundation Smart Student Mentor

## 1. Data Invariants

1. **Identity & Role Isolation**: A user may only self-register with `role: "student"` unless their verified email is pre-authorized in `/mentor_invites/{email}` or matches the bootstrapped Foundation Admin (`2023bcs072@sggs.ac.in` with `email_verified == true`). Users can never escalate their own `role` or `status` via `update`.
2. **Student Record Isolation**: Every `mte_submissions`, `ai_feedback_reports`, `growth_metrics`, and `private_documents` record must belong to an authenticated `studentId`. Students can only read and list records where `studentId == request.auth.uid`.
3. **Mentor Scope Enforcement**: Mentors can only read or list `student_profiles`, `mte_submissions`, `ai_feedback_reports`, `growth_metrics`, and `private_documents` where `assignedMentorId == request.auth.uid`. Unrelated students are denied.
4. **Unpublished Mentor Feedback Privacy**: Students can read `mentor_feedback` ONLY when `studentId == request.auth.uid && published == true`. Draft mentor reviews remain private to the authoring mentor and admins.
5. **Terminal State Locking**: Once an `mte_submissions` record reaches `status == "mentor_reviewed"`, the student cannot modify the submission responses.
6. **Temporal & Structural Integrity**: Document IDs match `^[a-zA-Z0-9_\-]+$`, `createdAt == request.time` on creation and remains immutable, `updatedAt == request.time` on updates, and all string/list lengths are strictly bounded.
7. **Immutable Audit Trail**: `audit_logs` are append-only (`allow update, delete: if false;`) and require `actorId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Collection | Expected Result |
|---|---------------|------------|-----------------|
| 1 | Self-assign `role: "admin"` during user creation | `/users/{uid}` | `PERMISSION_DENIED` |
| 2 | Escalate own `role` from `"student"` to `"mentor"` on update | `/users/{uid}` | `PERMISSION_DENIED` |
| 3 | Read another student's `mte_submissions` document | `/mte_submissions/{otherId}` | `PERMISSION_DENIED` |
| 4 | Unrelated mentor attempts to read unassigned student MTE | `/mte_submissions/{studentMteId}` | `PERMISSION_DENIED` |
| 5 | Student reads unpublished `mentor_feedback` (`published: false`) | `/mentor_feedback/{fbId}` | `PERMISSION_DENIED` |
| 6 | Shadow field injection (`isAdminOverride: true`) on MTE create | `/mte_submissions/{id}` | `PERMISSION_DENIED` |
| 7 | Identity spoofing (`studentId: "victimUid"`) on MTE create | `/mte_submissions/{id}` | `PERMISSION_DENIED` |
| 8 | Student edits MTE responses after `status: "mentor_reviewed"` | `/mte_submissions/{id}` | `PERMISSION_DENIED` |
| 9 | Unverified email token attempts write (`email_verified: false`) | `/mte_submissions/{id}` | `PERMISSION_DENIED` |
| 10 | Resource poisoning with oversized 1.5KB document ID | `/mte_submissions/{1500chars}` | `PERMISSION_DENIED` |
| 11 | Client-forged `createdAt` timestamp not equal to `request.time` | `/mte_submissions/{id}` | `PERMISSION_DENIED` |
| 12 | Student attempts to modify or delete `audit_logs` | `/audit_logs/{logId}` | `PERMISSION_DENIED` |
