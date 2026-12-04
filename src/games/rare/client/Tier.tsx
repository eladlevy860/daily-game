import { motion } from 'motion/react';
import { TIER_COLORS, TIER_NAMES, TIER_POINTS, type Tier, type TierExamples, type Twist } from '@shared/games/rare/logic';

/** Small coloured gem for a tier (used for spoiler-free progress too). */
export function TierGem({ tier, size = 14 }: { tier: Tier; size?: number }) {
  return (
    <span
      title={TIER_NAMES[tier]}
      className="inline-block shrink-0 rotate-45 rounded-[3px]"
      style={{
        width: size,
        height: size,
        background: TIER_COLORS[tier],
        boxShadow: tier >= 5 ? `0 0 ${size / 1.5}px ${TIER_COLORS[tier]}` : undefined,
      }}
    />
  );
}

export function TierBadge({ tier, className = '' }: { tier: Tier; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide ${className}`}
      style={{ background: `${TIER_COLORS[tier]}26`, color: TIER_COLORS[tier] }}
    >
      <TierGem tier={tier} size={8} /> {TIER_NAMES[tier]}
    </span>
  );
}

export function TwistTag({ twist, sharedWith }: { twist: Twist; sharedWith?: number }) {
  if (twist === 'shared')
    return (
      <span className="rounded bg-rose-500/15 px-1 text-[10px] font-bold text-rose-300" title={`Same as ${sharedWith ?? 1} other(s): half points`}>
        ×½
      </span>
    );
  if (twist === 'unique')
    return (
      <span className="rounded bg-emerald-500/15 px-1 text-[10px] font-bold text-emerald-300" title="Nobody else said it: +25%">
        +25%
      </span>
    );
  return null;
}

/** Big animated "RARE! +35" splash after locking in an answer. */
export function TierSplash({ tier, text }: { tier: Tier; text: string }) {
  return (
    <motion.div
      initial={{ scale: 0.4, opacity: 0, rotate: -6 }}
      animate={{ scale: 1, opacity: 1, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 14 }}
      className="flex flex-col items-center gap-1 text-center"
    >
      <div className="text-lg font-semibold text-slate-200">“{text}”</div>
      <div
        className="font-display text-4xl sm:text-5xl"
        style={{ color: TIER_COLORS[tier], textShadow: tier >= 4 ? `0 0 24px ${TIER_COLORS[tier]}` : undefined }}
      >
        {TIER_NAMES[tier]}!
      </div>
      <div className="font-display text-2xl text-slate-100">+{TIER_POINTS[tier]}</div>
    </motion.div>
  );
}

/** "You could have said…" rarest first. */
export function Examples({ examples, title = 'Could have said' }: { examples: TierExamples; title?: string }) {
  if (!examples.length) return null;
  return (
    <div className="text-xs text-slate-400">
      <span className="mr-1">{title}:</span>
      {examples.map((e) => (
        <span key={e.tier} className="mr-2 inline-flex items-center gap-1">
          <TierGem tier={e.tier} size={7} />
          <span style={{ color: TIER_COLORS[e.tier] }}>{e.answers.join(', ')}</span>
        </span>
      ))}
    </div>
  );
}
