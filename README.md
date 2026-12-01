# Guruji Education Foundation – Smart Student Mentor

Production full-stack Student Development, Monthly Thinking Exercise (MTE), AI Growth Analysis, and Human Mentorship platform built for **Guruji Education Foundation**.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons.
- **Backend**: Express (`server.ts`) running on port `3000` with Firebase Admin ID token verification (`server/auth-middleware.ts`), per-user rate limiting, Zod schema validation, and a background AI job processor (`server/ai-engine.ts`) using the `@google/genai` SDK (`gemini-4-hydrogen` / `gemini-3.1-flash-lite`).
- **Database & Auth**: Firebase Authentication (Google Sign-In) & Cloud Firestore with hardened Row-Level Security (`firestore.rules`) and blueprint definitions (`firebase-blueprint.json`).
- **Private Document Storage**: Access-controlled `private_documents` records scoped by `student-documents/{student_id}/{mte_id}/...` paths and enforced in `firestore.rules`.

## Environment Variables

Configure secrets in your deployment/host Secrets panel (never commit literal keys):

- `GEMINI_API_KEY`: Server-side Gemini API key (accessed strictly in `server/ai-engine.ts`).
- `APP_URL`: Public application URL.
- `PORT`: Server port (`3000`).

## Scripts

- `npm run dev` — Start full-stack Express + Vite development server on port `3000`.
- `npm run build` — Build frontend bundle into `dist/`.
- `npm run start` — Start production Express server via `node server.ts`.
- `npm run lint` — TypeScript strict check (`tsc --noEmit`).
- `npm test` — Run Vitest validation, gamification, and Firestore security rules test suites.
- `npx eslint firestore.rules` — Validate Firestore security rules against `@firebase/eslint-plugin-security-rules`.
