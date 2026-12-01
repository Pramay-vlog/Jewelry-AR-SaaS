import crypto from 'node:crypto';
import type { ApiSession, MerchantRole } from './types.ts';

const SCRYPT_KEYLEN = 64;
const DEFAULT_TOKEN_TTL_SECONDS = 60 * 60 * 24;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  const salt = parts[0];
  const expectedHex = parts[1];
  if (!salt || !expectedHex) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  if (expectedBuf.length !== derivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function issueAuthToken(
  claims: { userId: string; merchantId: string; email: string; role: MerchantRole },
  secret: string,
  ttlSeconds = DEFAULT_TOKEN_TTL_SECONDS,
  nowMs = Date.now(),
): string {
  if (!secret || secret.length < 16) {
    throw new Error('Server token secret must be at least 16 characters.');
  }

  const issuedAtSec = Math.floor(nowMs / 1000);
  const payload: ApiSession = {
    userId: claims.userId,
    merchantId: claims.merchantId,
    email: claims.email,
    role: claims.role,
    issuedAtSec,
    expiresAtSec: issuedAtSec + ttlSeconds,
  };

  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`v1.${encodedPayload}`)
    .digest('base64url');

  return `v1.${encodedPayload}.${signature}`;
}

export function verifyAuthToken(
  token: string,
  secret: string,
  nowMs = Date.now(),
): ApiSession | null {
  if (!token || !secret) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return null;
  }

  const encodedPayload = parts[1];
  const providedSig = parts[2];
  if (!encodedPayload || !providedSig) {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`v1.${encodedPayload}`)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload)) as Partial<ApiSession>;
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.merchantId !== 'string' ||
      typeof parsed.email !== 'string' ||
      (parsed.role !== 'owner' && parsed.role !== 'editor' && parsed.role !== 'viewer') ||
      typeof parsed.issuedAtSec !== 'number' ||
      typeof parsed.expiresAtSec !== 'number'
    ) {
      return null;
    }

    const nowSec = Math.floor(nowMs / 1000);
    if (parsed.expiresAtSec <= nowSec) {
      return null;
    }

    return {
      userId: parsed.userId,
      merchantId: parsed.merchantId,
      email: parsed.email,
      role: parsed.role,
      issuedAtSec: parsed.issuedAtSec,
      expiresAtSec: parsed.expiresAtSec,
    };
  } catch {
    return null;
  }
}
