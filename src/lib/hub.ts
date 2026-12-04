// Hub data + the single hub WebSocket. No polling: the server pushes "refresh" when something changes.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { HubServerMsg, HubSummary, Profile } from '@shared/protocol';
import { api, wsUrl } from './api';
import { useSession } from './store';

interface HubState {
  summary: HubSummary | null;
  online: { profileId: string; activity: string | null }[];
  connected: boolean;
  fetch: () => Promise<void>;
}

export const useHub = create<HubState>()((set) => ({
  summary: null,
  online: [],
  connected: false,
  fetch: async () => {
    const asked = useSession.getState().profileId;
    const summary = await api<HubSummary>('/hub');
    set({ summary });
    // stale localStorage profile (deleted on the server): go back to the picker
    if (asked && asked === useSession.getState().profileId && !summary.profiles.some((p) => p.id === asked))
      useSession.getState().clearProfile();
  },
}));

export function useProfiles(): Record<string, Profile> {
  const profiles = useHub((s) => s.summary?.profiles);
  return Object.fromEntries((profiles ?? []).map((p) => [p.id, p]));
}

type Listener = (msg: HubServerMsg) => void;
const listeners = new Set<Listener>();

/** Subscribe to hub socket messages (e.g. refetch daily results when someone finishes). */
export function useHubEvent(cb: Listener) {
  useEffect(() => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }, [cb]);
}

let ws: WebSocket | null = null;
let currentActivity: string | null = null;
let retry = 0;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let wantedProfile: string | null = null;

function open() {
  const profileId = wantedProfile;
  if (!profileId) return;
  const sock = new WebSocket(wsUrl('/hub/ws', { profile: profileId }));
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    useHub.setState({ connected: true });
    if (currentActivity) sock.send(JSON.stringify({ type: 'activity', activity: currentActivity }));
    void useHub.getState().fetch().catch(() => {});
    clearInterval(pingTimer);
    // auto-answered by the Durable Object without waking it (hibernation-friendly)
    pingTimer = setInterval(() => sock.readyState === 1 && sock.send('ping'), 30_000);
  };
  sock.onmessage = (e) => {
    if (e.data === 'pong') return;
    let msg: HubServerMsg;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (msg.type === 'presence') useHub.setState({ online: msg.online });
    if (msg.type === 'refresh') {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void useHub.getState().fetch().catch(() => {}), 250);
    }
    listeners.forEach((l) => l(msg));
  };
  sock.onclose = () => {
    clearInterval(pingTimer);
    useHub.setState({ connected: false });
    if (ws !== sock) return;
    ws = null;
    if (!wantedProfile) return;
    const delay = Math.min(15_000, 500 * 2 ** retry++);
    reconnectTimer = setTimeout(open, delay);
  };
}

export function connectHub(profileId: string | null) {
  if (wantedProfile === profileId && ws) return;
  wantedProfile = profileId;
  clearTimeout(reconnectTimer);
  const old = ws;
  ws = null;
  old?.close();
  if (profileId) open();
}

/** Tell the group what you're doing ("Wordle", "Lobby ABCD", null = idle on the hub). */
export function setActivity(activity: string | null) {
  currentActivity = activity;
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'activity', activity }));
}

export function useActivity(activity: string | null) {
  useEffect(() => {
    setActivity(activity);
    return () => setActivity(null);
  }, [activity]);
}

// Reconnect as soon as the tab comes back (mobile browsers kill sockets in the background).
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !ws && wantedProfile) {
      clearTimeout(reconnectTimer);
      retry = 0;
      open();
    }
  });
}

export const selfId = () => useSession.getState().profileId;
