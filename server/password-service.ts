import bcrypt from 'bcryptjs';

const BCRYPT_COST_ROUNDS = 12;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$1[0-9]\$.{50,70}$/;

export function isValidBcryptHash(hash: string): boolean {
  return BCRYPT_HASH_PATTERN.test(hash);
}

export async function hashStudentPassword(plainPassword: string): Promise<string> {
  if (typeof plainPassword !== 'string' || plainPassword.length < 6 || plainPassword.length > 128) {
    throw new Error('Password must be between 6 and 128 characters.');
  }
  return bcrypt.hash(plainPassword, BCRYPT_COST_ROUNDS);
}

export async function verifyStudentPassword(
  plainPassword: string,
  passwordHash: string
): Promise<boolean> {
  if (!plainPassword || !isValidBcryptHash(passwordHash)) {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}
