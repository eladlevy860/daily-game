import { Suspense, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, Check, Copy, Crown, LogOut, Play, RotateCcw, UserX, WifiOff } from 'lucide-react';
import { gameMeta } from '@shared/games';
import { clientGames } from '@/games/registry.client';
import { useRoom } from '@/lib/room';
import { useSession } from '@/lib/store';
import { useActivity, useHub } from '@/lib/hub';
import { sfx } from '@/lib/sound';
import { copyText } from '@/lib/share';
import { Avatar } from '@/components/Avatar';
import { Confetti } from '@/components/Confetti';
import { toast } from '@/components/Toast';

export function RoomPage({ code }: { code: string }) {
  const conn = useRoom(code.toUpperCase());
  const { room, closed, lastError, connected, send } = conn;
  const me = useSession((s) => s.profileId)!;
  const [, navigate] = useLocation();
  const meta = room ? gameMeta(room.gameId) : undefined;
  const client = room ? clientGames[room.gameId] : undefined;
  useActivity(meta ? `${meta.name} · ${code.toUpperCase()}` : null);

  useEffect(() => {
    if (lastError) {
      toast(lastError.message, 'error');
      sfx.error();
    }
  }, [lastError]);

  // join sound when someone arrives
  const count = room?.players.filter((p) => p.connected).length ?? 0;
  const prev = useRef(count);
  useEffect(() => {
    if (count > prev.current) sfx.join();
    prev.current = count;
  }, [count]);

  if (closed)
    return (
      <div className="card mx-auto mt-10 max-w-md p-8 text-center">
        <div className="text-5xl">🚪</div>
        <p className="mt-3 text-lg">{closed}</p>
        <Link href="/" className="btn-primary mt-5">
          Back to the hub
        </Link>
      </div>
    );
  if (!room || !meta) return <div className="py-20 text-center text-slate-400">Joining room {code.toUpperCase()}…</div>;

  const leave = () => {
    send({ t: 'leave' });
    navigate('/');
  };
  const Live = client?.Live;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="rounded-lg p-2 hover:bg-white/10" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <span className="text-2xl">{meta.emoji}</span>
        <h1 className="font-display text-2xl">{meta.name}</h1>
        <RoomCode code={room.code} />
        <div className="flex-1" />
        {!connected && (
          <span className="flex items-center gap-1 text-sm text-amber-300">
            <WifiOff className="h-4 w-4" /> reconnecting…
          </span>
        )}
        <button className="btn-ghost text-sm" onClick={leave}>
          <LogOut className="h-4 w-4" /> Leave
        </button>
      </div>

      {room.phase === 'lobby' && <Lobby conn={conn} me={me} />}
      {room.phase === 'playing' && Live && (
        <Suspense fallback={<div className="py-20 text-center text-slate-400">Loading game…</div>}>
          <Live room={room} me={me} conn={conn} act={(action) => send({ t: 'action', action })} />
        </Suspense>
      )}
      {room.phase === 'results' && <Results conn={conn} me={me} />}
    </div>
  );
}

function RoomCode({ code }: { code: string }) {
  const copy = async () => {
    const ok = await copyText(`${location.origin}/room/${code}`);
    toast(ok ? 'Invite link copied!' : 'Could not copy', ok ? 'success' : 'error');
  };
  return (
    <button onClick={copy} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-1.5 hover:bg-white/10" title="Copy invite link">
      <span className="font-mono text-xl font-bold tracking-[0.3em] text-amber-300">{code}</span>
      <Copy className="h-4 w-4 text-slate-400" />
    </button>
  );
}

function Lobby({ conn, me }: { conn: ReturnType<typeof useRoom>; me: string }) {
  const room = conn.room!;
  const meta = gameMeta(room.gameId)!;
  const Options = clientGames[room.gameId]?.LobbyOptions;
  const isHost = room.hostId === me;
  const mine = room.players.find((p) => p.id === me);
  const seated = room.players.filter((p) => p.inGame);
  const waiting = seated.filter((p) => p.connected && p.id !== room.hostId && !p.ready);
  const enough = seated.filter((p) => p.connected).length >= meta.minPlayers;

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_18rem]">
      <section className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl">
            Lobby · {seated.length}/{meta.maxPlayers}
          </h2>
          <span className="text-sm text-slate-400">
            {meta.minPlayers}–{meta.maxPlayers} players
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <AnimatePresence>
            {room.players.map((p) => (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                className={`relative flex flex-col items-center gap-2 rounded-2xl p-4 ${
                  p.ready || p.id === room.hostId ? 'bg-emerald-500/10 ring-1 ring-emerald-400/40' : 'bg-black/20'
                }`}
              >
                {p.id === room.hostId && <Crown className="absolute left-2 top-2 h-4 w-4 text-amber-300" />}
                {isHost && p.id !== me && (
                  <button
                    onClick={() => conn.send({ t: 'kick', id: p.id })}
                    className="absolute right-2 top-2 text-slate-500 hover:text-rose-400"
                    title="Remove from room"
                  >
                    <UserX className="h-4 w-4" />
                  </button>
                )}
                <Avatar profile={p} size="lg" dim={!p.connected} />
                <span className="font-semibold">{p.name}</span>
                <span className="text-xs text-slate-400">
                  {!p.connected
                    ? 'offline…'
                    : !p.inGame
                      ? 'spectating'
                      : p.id === room.hostId
                        ? 'host'
                        : p.ready
                          ? '✅ ready'
                          : 'not ready'}
                </span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <p className="mt-4 text-sm text-slate-400">
          Invite friends: share the code <b className="text-amber-300">{room.code}</b> or click it to copy a link.
        </p>
      </section>

      <aside className="card flex flex-col gap-4 p-5">
        <div>
          <h3 className="font-display text-lg">How to play</h3>
          {meta.rules ? (
            <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-slate-300">
              {meta.rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-300">{meta.tagline}</p>
          )}
        </div>
        {Options && (
          <div>
            <h3 className="mb-2 font-display text-lg">Settings {!isHost && <span className="text-xs text-slate-500">(host)</span>}</h3>
            <Options options={room.options} disabled={!isHost} onChange={(o) => conn.send({ t: 'options', options: o })} />
          </div>
        )}
        <div className="mt-auto space-y-2">
          {isHost ? (
            <>
              <button
                className="btn-primary w-full text-lg"
                disabled={!enough || waiting.length > 0}
                onClick={() => {
                  sfx.click();
                  conn.send({ t: 'start' });
                }}
              >
                <Play className="h-5 w-5" /> Start game
              </button>
              <p className="text-center text-xs text-slate-400">
                {!enough
                  ? `Need ${meta.minPlayers}+ players`
                  : waiting.length
                    ? `Waiting for ${waiting.map((p) => p.name).join(', ')}`
                    : 'Everyone is ready!'}
              </p>
            </>
          ) : mine?.inGame ? (
            <button
              className={`${mine.ready ? 'btn-ghost' : 'btn-primary'} w-full text-lg`}
              onClick={() => {
                sfx.click();
                conn.send({ t: 'ready', ready: !mine.ready });
              }}
            >
              <Check className="h-5 w-5" /> {mine.ready ? "I'm not ready" : "I'm ready!"}
            </button>
          ) : (
            <p className="text-center text-sm text-slate-400">The room is full: you're spectating.</p>
          )}
        </div>
      </aside>
    </div>
  );
}

function Results({ conn, me }: { conn: ReturnType<typeof useRoom>; me: string }) {
  const room = conn.room!;
  const results = room.results ?? [];
  const byId = Object.fromEntries(room.players.map((p) => [p.id, p]));
  const profiles = useHub((s) => s.summary?.profiles ?? []);
  const who = (id: string) => byId[id] ?? profiles.find((p) => p.id === id);
  const iWon = results.some((r) => r.profileId === me && r.place === 1);
  useEffect(() => {
    if (iWon) sfx.win();
  }, [iWon]);
  return (
    <section className="card mx-auto max-w-xl p-6 text-center">
      {iWon && <Confetti />}
      <h2 className="font-display text-3xl">{iWon ? 'You win! 🎉' : 'Game over'}</h2>
      <ol className="mt-5 space-y-2 text-left">
        {results.map((r, i) => (
          <motion.li
            key={r.profileId}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15 * i }}
            className={`flex items-center gap-3 rounded-xl p-3 ${r.profileId === me ? 'bg-indigo-500/15 ring-1 ring-indigo-400/40' : 'bg-black/20'}`}
          >
            <span className="w-8 text-center font-display text-2xl">{r.place ? (['🥇', '🥈', '🥉'][r.place - 1] ?? `#${r.place}`) : '–'}</span>
            <Avatar profile={who(r.profileId)} size="sm" />
            <span className="flex-1 font-semibold">{who(r.profileId)?.name ?? '?'}</span>
            <span className="text-slate-300">{r.display}</span>
            <span className="w-12 text-right font-display text-lg text-emerald-300">+{r.points}</span>
          </motion.li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-slate-500">Points went to the group leaderboard.</p>
      <div className="mt-5 flex justify-center gap-2">
        {room.hostId === me ? (
          <button className="btn-primary" onClick={() => conn.send({ t: 'again' })}>
            <RotateCcw className="h-4 w-4" /> Play again
          </button>
        ) : (
          <span className="text-sm text-slate-400">Waiting for the host to start another game…</span>
        )}
        <Link href="/" className="btn-ghost">
          Hub
        </Link>
      </div>
    </section>
  );
}
