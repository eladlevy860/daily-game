import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, EyeOff, MessageCircle, Send, Vote } from 'lucide-react';
import { ODD_CLUE_MAX, ODD_GUESS_MS, ODD_INTRO_MS, ODD_REVEAL_MS, ODD_VOTE_MS, type OddRound, type OddView } from '@shared/games/odd/logic';
import type { RoomPlayer } from '@shared/room';
import { Avatar } from '@/components/Avatar';
import { sfx } from '@/lib/sound';
import { useNow } from '@/lib/useNow';
import type { LiveProps } from '../../types';

const PHASE_MS = { intro: ODD_INTRO_MS, vote: ODD_VOTE_MS, guess: ODD_GUESS_MS, reveal: ODD_REVEAL_MS, done: 1 };

export default function OddLive({ room, me, conn, act }: LiveProps) {
  const g = room.game as OddView;
  const now = useNow(200, conn.clockOffset);
  const byId = useMemo(() => Object.fromEntries(room.players.map((p) => [p.id, p])), [room.players]);
  const name = (id: string | null) => (!id ? '?' : id === me ? 'You' : (byId[id]?.name ?? '?'));
  const left = Math.max(0, g.endsAt - now);
  const secs = Math.ceil(left / 1000);
  const total = g.phase === 'clue' ? g.clueSeconds * 1000 : PHASE_MS[g.phase];
  const myTurn = g.turn === me;
  const active = g.players.filter((p) => !g.left.includes(p));

  useEffect(() => {
    if (g.phase === 'intro') sfx.join();
    if (g.phase === 'vote') sfx.click();
    if (g.phase === 'guess') sfx.boom();
    if (g.phase === 'reveal' && g.last) {
      const mine = g.last.points[me] ?? 0;
      if (mine >= 2) sfx.win();
      else if (mine === 0) sfx.lose();
      else sfx.join();
    }
  }, [g.phase, g.round]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (myTurn) sfx.join();
  }, [myTurn]);
  useEffect(() => {
    if (g.clues.length > 0) sfx.key();
  }, [g.clues.length]);
  useEffect(() => {
    if ((myTurn || g.phase === 'vote' || (g.phase === 'guess' && g.role === 'odd')) && secs > 0 && secs <= 5) sfx.tick();
  }, [secs]); // eslint-disable-line react-hooks/exhaustive-deps

  const ranked = [...g.players].sort((a, b) => (g.totals[b] ?? 0) - (g.totals[a] ?? 0));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <section className="card space-y-4 overflow-hidden p-4 sm:p-5">
        <div className="flex items-center justify-between text-sm text-slate-400">
          <span>
            Round {Math.min(g.round + 1, g.rounds)}/{g.rounds}
          </span>
          <span className="font-mono tabular-nums">{g.phase === 'done' ? 'final' : `${secs}s`}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full transition-[width] duration-200 ${secs <= 5 ? 'bg-rose-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
        </div>

        <RoleCard g={g} />

        {g.phase === 'reveal' && g.last ? (
          <Reveal round={g.last} byId={byId} name={name} />
        ) : (
          <>
            <WordGrid
              g={g}
              pickable={g.phase === 'guess' && g.role === 'odd'}
              onPick={(word) => {
                sfx.click();
                act({ type: 'guess', word });
              }}
            />
            {g.phase === 'guess' && (
              <div className="rounded-xl bg-rose-500/10 p-3 text-center ring-1 ring-rose-400/30">
                {g.role === 'odd' ? (
                  <b>You were caught! Tap the word you think it was to steal +2.</b>
                ) : (
                  <span>
                    <b>{name(g.impostor)}</b> was caught! They get one guess at the word…
                  </span>
                )}
              </div>
            )}
            <Clues g={g} byId={byId} name={name} />
            {g.phase === 'clue' && myTurn && <ClueInput act={act} errorAt={conn.lastError?.at} />}
            {g.phase === 'clue' && !myTurn && g.turn && (
              <p className="text-center text-sm text-slate-400">
                Waiting for <b className="text-slate-200">{name(g.turn)}</b> to give a clue…
              </p>
            )}
            {g.phase === 'vote' && <VotePanel g={g} me={me} active={active} byId={byId} name={name} act={act} />}
          </>
        )}
      </section>

      <aside className="card p-4">
        <h3 className="mb-2 font-display text-lg">Scores</h3>
        <ol className="space-y-1.5">
          {ranked.map((id) => (
            <motion.li layout key={id} className="flex items-center gap-2">
              <Avatar profile={byId[id]} size="xs" dim={g.left.includes(id)} />
              <span className="flex-1 truncate">{name(id)}</span>
              <span className="font-display tabular-nums">{g.totals[id] ?? 0}</span>
            </motion.li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-slate-500">Right vote +1 · caught & missed: crew +1 · guessed the word: +2 · escaped: +3</p>
      </aside>
    </div>
  );
}

function RoleCard({ g }: { g: OddView }) {
  const revealed = g.phase === 'reveal' || g.phase === 'done';
  return (
    <motion.div
      key={`${g.round}-${g.role}-${revealed}`}
      initial={{ rotateY: 90, opacity: 0 }}
      animate={{ rotateY: 0, opacity: 1 }}
      transition={{ duration: 0.45 }}
      className={`rounded-2xl p-4 text-center ${g.role === 'odd' && !revealed ? 'bg-rose-500/15 ring-1 ring-rose-400/40' : 'bg-emerald-500/10 ring-1 ring-emerald-400/30'}`}
    >
      <div className="text-sm text-slate-400">
        {g.emoji} {g.category}
      </div>
      {revealed ? (
        <div className="font-display text-3xl">
          The word was <span className="text-emerald-300">{g.word}</span>
        </div>
      ) : g.role === 'odd' ? (
        <>
          <div className="font-display text-3xl text-rose-300">You're the odd one out 🕵️</div>
          <div className="text-sm text-slate-300">You don't know the word. Blend in with your clue, and figure it out!</div>
        </>
      ) : g.role === 'crew' ? (
        <>
          <div className="font-display text-3xl">
            The secret word is <span className="text-emerald-300">{g.word}</span>
          </div>
          <div className="text-sm text-slate-300">Prove you know it, but don't make it too easy for the odd one out.</div>
        </>
      ) : (
        <div className="flex items-center justify-center gap-2 font-display text-2xl text-slate-300">
          <EyeOff className="h-5 w-5" /> You're watching this round
        </div>
      )}
    </motion.div>
  );
}

function WordGrid({ g, pickable, onPick }: { g: OddView; pickable: boolean; onPick: (w: string) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {g.words.map((w, i) => {
        const secret = g.word === w;
        return (
          <motion.button
            key={w}
            type="button"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.02 }}
            disabled={!pickable}
            onClick={() => onPick(w)}
            className={`min-h-11 rounded-lg px-1 py-1.5 text-center text-xs font-semibold leading-tight transition sm:text-sm ${
              secret ? 'bg-emerald-500/30 text-emerald-100 ring-2 ring-emerald-400' : 'bg-white/5 text-slate-300'
            } ${pickable ? 'cursor-pointer hover:bg-rose-500/30 hover:ring-2 hover:ring-rose-400' : ''}`}
          >
            {w}
          </motion.button>
        );
      })}
    </div>
  );
}

function Clues({ g, byId, name }: { g: OddView; byId: Record<string, RoomPlayer>; name: (id: string | null) => string }) {
  if (g.clues.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-400">
        <MessageCircle className="h-4 w-4" /> Clues
      </h4>
      <div className="flex flex-wrap gap-2">
        <AnimatePresence>
          {g.clues.map((c, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 8, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className="flex items-center gap-1.5 rounded-full bg-black/25 py-1 pl-1 pr-3"
              title={name(c.by)}
            >
              <Avatar profile={byId[c.by]} size="xs" />
              <span className={c.text ? 'font-semibold' : 'italic text-slate-500'}>{c.text ?? '…'}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function ClueInput({ act, errorAt }: { act: (a: unknown) => void; errorAt?: number }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) act({ type: 'clue', text });
      }}
      className="flex gap-2"
      key={errorAt}
    >
      <input
        ref={ref}
        className={`input ${errorAt ? 'animate-shake' : ''}`}
        placeholder="Your turn! A short clue (max 3 words)"
        value={text}
        maxLength={ODD_CLUE_MAX}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn-primary bg-emerald-600 shadow-emerald-500/25 hover:bg-emerald-500" disabled={!text.trim()}>
        <Send className="h-5 w-5" />
      </button>
    </form>
  );
}

function VotePanel({
  g,
  me,
  active,
  byId,
  name,
  act,
}: {
  g: OddView;
  me: string;
  active: string[];
  byId: Record<string, RoomPlayer>;
  name: (id: string | null) => string;
  act: (a: unknown) => void;
}) {
  const iVote = g.role !== 'spectator';
  return (
    <div className="space-y-2">
      <h4 className="flex items-center gap-1.5 font-display text-xl">
        <Vote className="h-5 w-5 text-emerald-300" /> {iVote ? 'Who is the odd one out?' : 'Voting…'}
      </h4>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {active.map((p) => {
          const mine = g.myVote === p;
          return (
            <button
              key={p}
              disabled={!iVote || p === me}
              onClick={() => {
                sfx.click();
                act({ type: 'vote', target: p });
              }}
              className={`relative flex items-center gap-2 rounded-xl p-2.5 text-left transition disabled:opacity-50 ${mine ? 'bg-rose-500/25 ring-2 ring-rose-400' : 'bg-white/5 hover:bg-white/10'}`}
            >
              <Avatar profile={byId[p]} size="sm" />
              <span className="min-w-0 flex-1 truncate font-semibold">{name(p)}</span>
              {g.voted.includes(p) && <Check className="h-4 w-4 text-emerald-300" aria-label="has voted" />}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        {g.voted.length}/{active.length} voted. You can change your vote until everyone has voted. A tie means the odd one out escapes.
      </p>
    </div>
  );
}

function Reveal({ round, byId, name }: { round: OddRound; byId: Record<string, RoomPlayer>; name: (id: string | null) => string }) {
  const verdict = round.fled
    ? `${name(round.impostor)} left the game. No points this round.`
    : !round.caught
      ? `${name(round.impostor)} escaped! 🕵️ +3`
      : round.guess === round.word
        ? `${name(round.impostor)} was caught, but guessed the word! +2`
        : `${name(round.impostor)} was caught${round.guess ? ` and guessed "${round.guess}"` : ''}. The crew wins!`;
  const votesFor = (p: string) => Object.entries(round.votes).filter(([, t]) => t === p).map(([v]) => v);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 14 }}
        className="flex flex-col items-center gap-2 text-center"
      >
        <Avatar profile={byId[round.impostor]} size="lg" ring />
        <div className="font-display text-2xl">{verdict}</div>
      </motion.div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries(round.points).map(([p, pts]) => (
          <div key={p} className={`rounded-xl p-2 ${p === round.impostor ? 'bg-rose-500/15 ring-1 ring-rose-400/40' : 'bg-black/25'}`}>
            <div className="flex items-center gap-1.5">
              <Avatar profile={byId[p]} size="xs" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name(p)}</span>
              <span className="font-display text-emerald-300">+{pts}</span>
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {round.clues.filter((c) => c.by === p).map((c) => c.text ?? '…').join(' · ') || '—'}
            </div>
            {votesFor(p).length > 0 && (
              <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                voted by:
                {votesFor(p).map((v) => (
                  <Avatar key={v} profile={byId[v]} size="xs" />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
}
