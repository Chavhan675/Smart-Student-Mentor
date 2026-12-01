import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

describe('Firestore Security Rules & Blueprint Verification (Dirty Dozen Guards)', () => {
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  it('starts with a global default-deny catch-all rule', () => {
    expect(rulesText).toContain('match /{document=**}');
    expect(rulesText).toContain('allow read, write: if false;');
  });

  it('protects every collection declared in firebase-blueprint.json', () => {
    const collections = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
    for (const col of collections) {
      expect(rulesText).toContain(`match /${col}/`);
    }
  });

  it('prevents role self-escalation and enforces verified email + request.time integrity', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('incoming().role == existing().role');
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
  });

  it('isolates student records, scopes mentors to assignedMentorId, and hides unpublished mentor feedback', () => {
    expect(rulesText).toContain('existing().studentId == request.auth.uid');
    expect(rulesText).toContain('existing().assignedMentorId == request.auth.uid');
    expect(rulesText).toContain('existing().published == true');
    expect(rulesText).toContain('resource.data.published == true');
  });

  it('locks audit_logs against modification or deletion and avoids get()/exists() in allow list', () => {
    const auditSection = rulesText.slice(rulesText.indexOf('match /audit_logs/'));
    expect(auditSection).toContain('allow update, delete: if false;');

    const allowListLines = rulesText
      .split('\n')
      .filter((line) => line.trim().startsWith('allow list:'));
    expect(allowListLines.length).toBeGreaterThan(5);
    for (const line of allowListLines) {
      expect(line).not.toContain('get(');
      expect(line).not.toContain('exists(');
    }
  });
});
