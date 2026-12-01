import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

describe('Guruji Server API & Auth Enforcement', () => {
  let server: Server;
  let baseUrl: string;
  const previousNodeEnv = process.env.NODE_ENV;

  beforeAll(async () => {
    process.env.NODE_ENV = 'production';
    const { createApp } = await import('../server.ts');
    const app = await createApp();
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    process.env.NODE_ENV = previousNodeEnv;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves /api/health with status ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('guruji-smart-student-mentor');
  });

  it('rejects unauthenticated POST /api/ai/jobs with 401', async () => {
    const res = await fetch(`${baseUrl}/api/ai/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submissionId: 'mte_test_1' }),
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/Authentication required/i);
  });

  it('rejects invalid Bearer tokens on POST /api/ai/jobs and GET /api/ai/jobs/:id with 401', async () => {
    const postRes = await fetch(`${baseUrl}/api/ai/jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.jwt.token',
      },
      body: JSON.stringify({ submissionId: 'mte_test_1' }),
    });
    expect(postRes.status).toBe(401);

    const getRes = await fetch(`${baseUrl}/api/ai/jobs/job_fake`, {
      headers: {
        Authorization: 'Bearer invalid.jwt.token',
      },
    });
    expect(getRes.status).toBe(401);
  });

  it('rejects unauthenticated GET /api/ai/jobs/:jobId with 401', async () => {
    const res = await fetch(`${baseUrl}/api/ai/jobs/job_12345`);
    expect(res.status).toBe(401);
  });
});
