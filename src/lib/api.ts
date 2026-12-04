// All network access goes through here. URLs are relative so the app also works when embedded
// (e.g. a future Discord Activity, where requests are proxied under the same origin).
import { useSession } from './store';

export const API_BASE = '/api';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { token, profileId, logout, clearProfile } = useSession.getState();
  const res = await fetch(`${API_BASE}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(profileId ? { 'X-Profile-Id': profileId } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') {
      if (/passcode/i.test(data.error ?? '')) logout();
      else if (/profile/i.test(data.error ?? '')) clearProfile();
    }
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export function wsUrl(path: string, params: Record<string, string>): string {
  const { token } = useSession.getState();
  const u = new URL(`${API_BASE}${path}`, location.href);
  u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  for (const [k, v] of Object.entries({ ...params, token: token ?? '' })) u.searchParams.set(k, v);
  return u.toString();
}

/** Champion icons etc. — one place to remap external URLs later (Discord Activity URL mappings). */
export const externalUrl = (url: string) => url;
