import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Identity is deliberately minimal (shared passcode + "who are you?"). Keep it behind this store so
// a different identity provider (e.g. Discord login) can replace it later.
interface SessionState {
  token: string | null;
  profileId: string | null;
  muted: boolean;
  setToken: (t: string | null) => void;
  setProfile: (id: string | null) => void;
  clearProfile: () => void;
  logout: () => void;
  toggleMute: () => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      token: null,
      profileId: null,
      muted: false,
      setToken: (token) => set({ token }),
      setProfile: (profileId) => set({ profileId }),
      clearProfile: () => set({ profileId: null }),
      logout: () => set({ token: null, profileId: null }),
      toggleMute: () => set((s) => ({ muted: !s.muted })),
    }),
    { name: 'dgh-session' },
  ),
);
