import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN);
  if (keyBuffer.length !== derived.length) return false;
  return timingSafeEqual(keyBuffer, derived);
}

export function generateApiKey(prefix: 'msb_anon' | 'msb_service'): string {
  return `${prefix}_${randomBytes(24).toString('base64url')}`;
}

export interface JwtPayload {
  sub: string;
  projectId: string;
  email: string;
  role: string;
  sid?: string;
  type: 'access' | 'refresh';
}

export function signToken(
  payload: JwtPayload,
  secret: string,
  expiresIn: jwt.SignOptions['expiresIn']
): string {
  return jwt.sign(payload, secret, { expiresIn });
}

export function verifyToken(token: string, secret: string): JwtPayload {
  return jwt.verify(token, secret) as JwtPayload;
}
