import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
import { useSession } from '@/lib/store';
import { useHub, useProfiles } from '@/lib/hub';
import { Avatar } from '@/components/Avatar';

export function Layout({ children }: { children: ReactNode }) {
  const me = useSession((s) => s.profileId);
  const muted = useSession((s) => s.muted);
  const toggleMute = useSession((s) => s.toggleMute);
  const clearProfile = useSession((s) => s.clearProfile);
  const connected = useHub((s) => s.connected);
  const champion = useHub((s) => s.summary?.champion?.profileId);
  const profiles = useProfiles();
  const p = me ? profiles[me] : undefined;

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-3 pb-10 sm:px-6">
      <header className="sticky top-0 z-30 -mx-3 mb-4 flex items-center gap-2 bg-ink-900/80 px-3 py-2.5 backdrop-blur sm:-mx-6 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="text-2xl">🎲</span>
          <span className="font-display text-xl sm:text-2xl">Daily Game Hub</span>
        </Link>
        <div className="flex-1" />
        <span title={connected ? 'Live updates on' : 'Reconnecting…'} className="text-slate-500">
          {connected ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4 text-amber-400" />}
        </span>
        <button onClick={toggleMute} className="rounded-lg p-2 text-slate-300 hover:bg-white/10" aria-label={muted ? 'Unmute' : 'Mute'}>
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
        {p && (
          <div className="group relative">
            <Link href={`/profile/${p.id}`} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-white/10">
              <Avatar profile={p} size="sm" crown={champion === p.id} />
              <span className="hidden font-semibold sm:inline">{p.name}</span>
            </Link>
          </div>
        )}
        <button onClick={clearProfile} className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-white/10" title="Switch player">
          Switch
        </button>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
