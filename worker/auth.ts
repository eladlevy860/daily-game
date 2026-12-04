// Shared-passcode auth. No accounts: the passcode buys a signed group token (kept in localStorage,
// sent as a Bearer header — no cookies, so it also works inside an iframe such as a Discord Activity).
import type { Env } from './env';

const enc = new TextEncoder();
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 180; // 180 days

async function hmacKey(env: Env): Promise<CryptoKey> {
  // Changing PASSCODE invalidates every token.
  return crypto.subtle.importKey(
    'raw',
    enc.encode(`token|${env.PASSCODE}|${env.DAILY_SECRET}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export async function issueToken(env: Env, now = Date.now()): Promise<string> {
  const payload = `g1.${now}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(payload));
  return `${payload}.${b64url(sig)}`;
}

export async function verifyToken(env: Env, token: string | null | undefined, now = Date.now()): Promise<boolean> {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'g1') return false;
  const iat = Number(parts[1]);
  if (!Number.isFinite(iat) || now - iat > TOKEN_TTL_MS || iat > now + 60_000) return false;
  try {
    return await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(parts[2]), enc.encode(`g1.${parts[1]}`));
  } catch {
    return false;
  }
}

/** Constant-time-ish passcode comparison (case-insensitive, trimmed). */
export async function checkPasscode(env: Env, attempt: string): Promise<boolean> {
  const a = await crypto.subtle.digest('SHA-256', enc.encode(attempt.trim().toLowerCase()));
  const b = await crypto.subtle.digest('SHA-256', enc.encode(String(env.PASSCODE ?? '').trim().toLowerCase()));
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0 && !!env.PASSCODE;
}

export function tokenFrom(req: Request): string | null {
  const h = req.headers.get('Authorization');
  if (h?.startsWith('Bearer ')) return h.slice(7);
  return new URL(req.url).searchParams.get('token'); // WebSockets can't send headers
}
