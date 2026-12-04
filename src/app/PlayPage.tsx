import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { clientGames } from '@/games/registry.client';

export function PlayPage({ gameId, mode }: { gameId: string; mode: string }) {
  const game = clientGames[gameId];
  const Play = game?.Play;
  if (!game || !Play || (mode !== 'solo' && mode !== 'daily') || !game.meta.modes.includes(mode))
    return <div className="py-20 text-center text-slate-400">Unknown game or mode.</div>;
  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Link href="/" className="rounded-lg p-2 hover:bg-white/10" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <span className="text-2xl">{game.meta.emoji}</span>
        <h1 className="font-display text-2xl">{game.meta.name}</h1>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs uppercase tracking-wider text-slate-300">{mode}</span>
      </div>
      <Play key={`${gameId}-${mode}`} mode={mode} />
    </div>
  );
}
