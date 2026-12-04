import { SELF } from 'cloudflare:test';

export const BASE = 'https://hub.test';

export async function login(): Promise<string> {
  const r = await SELF.fetch(`${BASE}/api/login`, { method: 'POST', body: JSON.stringify({ passcode: 'testpass' }) });
  const { token } = (await r.json()) as { token: string };
  return token;
}

export function api(token: string, profileId?: string) {
  return async <T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; data: T }> => {
    const r = await SELF.fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { Authorization: `Bearer ${token}`, ...(profileId ? { 'X-Profile-Id': profileId } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    return { status: r.status, data: (await r.json()) as T };
  };
}
