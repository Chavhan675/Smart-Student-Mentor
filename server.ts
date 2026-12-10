import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { aiAnalysisRequestSchema } from './src/lib/validation.ts';
import {
  requireFirebaseAuth,
  aiRateLimit,
  type AuthenticatedRequest,
} from './server/auth-middleware.ts';
import { runMteAiAnalysis } from './server/ai-engine.ts';
import {
  hashStudentPassword,
  isValidBcryptHash,
  verifyStudentPassword,
} from './server/password-service.ts';
import type { NarrativeReportSections, StructuredAiAnalysis } from './src/types/mte.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AiJobRecord {
  jobId: string;
  submissionId: string;
  ownerUid: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  error?: string;
  result?: {
    structuredAnalysis: StructuredAiAnalysis;
    narrativeReport: NarrativeReportSections;
    modelUsed: string;
  };
  createdAt: number;
  updatedAt: number;
}

const aiJobs = new Map<string, AiJobRecord>();
const activeSubmissionJobIndex = new Map<string, string>();

// Clean up finished jobs older than 1 hour to prevent unbounded memory growth
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [jobId, job] of aiJobs.entries()) {
    if (job.updatedAt < cutoff && (job.status === 'completed' || job.status === 'failed')) {
      aiJobs.delete(jobId);
      if (activeSubmissionJobIndex.get(job.submissionId) === jobId) {
        activeSubmissionJobIndex.delete(job.submissionId);
      }
    }
  }
}, 10 * 60 * 1000).unref();

export async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'guruji-smart-student-mentor' });
  });

  // Hash student password using bcryptjs (never stores or logs plain-text passwords)
  app.post(
    '/api/auth/password-hash',
    requireFirebaseAuth,
    aiRateLimit(30, 15 * 60 * 1000),
    async (req: AuthenticatedRequest, res) => {
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }
      try {
        const passwordHash = await hashStudentPassword(password);
        res.json({ passwordHash, hashAlgorithm: 'bcrypt' });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to hash password.',
        });
      }
    }
  );

  // Verify password against stored bcrypt hash
  app.post(
    '/api/auth/verify-password',
    requireFirebaseAuth,
    aiRateLimit(30, 15 * 60 * 1000),
    async (req: AuthenticatedRequest, res) => {
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const passwordHash =
        typeof req.body?.passwordHash === 'string' ? req.body.passwordHash : '';
      if (!password || !isValidBcryptHash(passwordHash)) {
        res.status(400).json({ error: 'Invalid credential verification payload.' });
        return;
      }
      const valid = await verifyStudentPassword(password, passwordHash);
      res.json({ valid });
    }
  );

  // Direct synchronous NLP & holistic MTE analysis endpoint (reliable across single & multi-instance deployments)
  app.post(
    '/api/ai/analyze',
    requireFirebaseAuth,
    aiRateLimit(20, 15 * 60 * 1000),
    async (req: AuthenticatedRequest, res) => {
      const parsed = aiAnalysisRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid MTE analysis payload.',
          details: parsed.error.flatten(),
        });
        return;
      }

      const payload = parsed.data;
      try {
        const result = await runMteAiAnalysis({
          model: payload.model,
          studentProfile: payload.studentProfile,
          currentSubmission: payload.currentSubmission,
          historicalSubmissions: payload.historicalSubmissions,
          previousReports: payload.previousReports,
          previousMentorFeedback: payload.previousMentorFeedback,
          regenerationReason: payload.regenerationReason,
        });
        res.json({
          status: 'completed',
          result,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'AI analysis failed unexpectedly.';
        console.warn(`Direct AI analysis failed: ${message}`);
        res.status(500).json({ error: message });
      }
    }
  );

  // Start background AI analysis job (with duplicate-job guard)
  app.post(
    '/api/ai/jobs',
    requireFirebaseAuth,
    aiRateLimit(20, 15 * 60 * 1000),
    async (req: AuthenticatedRequest, res) => {
      const parsed = aiAnalysisRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid MTE analysis payload.',
          details: parsed.error.flatten(),
        });
        return;
      }

      const payload = parsed.data;
      const requesterUid = req.user!.uid;

      // Prevent duplicate concurrent processing for the same submission
      const existingJobId = activeSubmissionJobIndex.get(payload.submissionId);
      if (existingJobId) {
        const existingJob = aiJobs.get(existingJobId);
        if (existingJob && (existingJob.status === 'queued' || existingJob.status === 'processing')) {
          res.status(202).json({
            jobId: existingJob.jobId,
            status: existingJob.status,
            deduplicated: true,
          });
          return;
        }
      }

      const jobId = `job_${crypto.randomUUID().replace(/-/g, '')}`;
      const job: AiJobRecord = {
        jobId,
        submissionId: payload.submissionId,
        ownerUid: requesterUid,
        status: 'queued',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      aiJobs.set(jobId, job);
      activeSubmissionJobIndex.set(payload.submissionId, jobId);

      // Run asynchronously in background so client gets immediate 202 and polls safely
      setImmediate(async () => {
        job.status = 'processing';
        job.updatedAt = Date.now();
        try {
          const result = await runMteAiAnalysis({
            model: payload.model,
            studentProfile: payload.studentProfile,
            currentSubmission: payload.currentSubmission,
            historicalSubmissions: payload.historicalSubmissions,
            previousReports: payload.previousReports,
            previousMentorFeedback: payload.previousMentorFeedback,
            regenerationReason: payload.regenerationReason,
          });
          job.status = 'completed';
          job.result = result;
          job.updatedAt = Date.now();
        } catch (err) {
          const message = err instanceof Error ? err.message : 'AI analysis failed unexpectedly.';
          console.warn(`AI Job ${jobId} failed: ${message}`);
          job.status = 'failed';
          job.error = message;
          job.updatedAt = Date.now();
        }
      });

      res.status(202).json({
        jobId,
        status: job.status,
        deduplicated: false,
      });
    }
  );

  // Poll background AI analysis job
  app.get('/api/ai/jobs/:jobId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const jobId = String(req.params.jobId || '');
    const job = aiJobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'AI analysis job not found.' });
      return;
    }

    if (job.ownerUid !== req.user!.uid && req.user!.email !== '2023bcs072@sggs.ac.in') {
      res.status(403).json({ error: 'Not authorized to inspect this AI job.' });
      return;
    }

    res.json({
      jobId: job.jobId,
      submissionId: job.submissionId,
      status: job.status,
      error: job.error,
      result: job.status === 'completed' ? job.result : undefined,
    });
  });

  // Vite middleware in dev, static serving in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

// Only bind listener when executed directly as server entrypoint
const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMainModule) {
  const PORT = Number(process.env.PORT || 3000);
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Guruji Smart Student Mentor server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
