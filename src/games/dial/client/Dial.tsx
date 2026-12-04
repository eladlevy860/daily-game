import { useRef } from 'react';
import { motion } from 'motion/react';
import { DIAL_BANDS } from '@shared/games/dial/logic';
import type { Profile } from '@shared/protocol';

const W = 320;
const H = 180;
const CX = W / 2;
const CY = 164;
const R = 142;
const BAND_COLORS = ['#f43f5e', '#fb923c', '#facc15', '#38bdf8'];

const angleOf = (pos: number) => Math.PI * (1 - pos / 100);
const pointAt = (pos: number, r = R) => [CX + r * Math.cos(angleOf(pos)), CY - r * Math.sin(angleOf(pos))] as const;

function sector(from: number, to: number, r = R) {
  const a = Math.max(0, Math.min(100, from));
  const b = Math.max(0, Math.min(100, to));
  const [x1, y1] = pointAt(a, r);
  const [x2, y2] = pointAt(b, r);
  return `M ${CX} ${CY} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`;
}

export interface Needle {
  id: string;
  value: number;
  profile?: Pick<Profile, 'avatar' | 'color' | 'name'>;
}

/**
 * Semicircular dial, 0 (left) … 100 (right). Drag anywhere on it to turn your needle when `onChange`
 * is set. With `target`, the scoring bands are drawn around it.
 */
export function Dial({
  value,
  onChange,
  target,
  needles = [],
  left,
  right,
  accent = '#fb7185',
}: {
  value?: number | null;
  onChange?: (v: number) => void;
  target?: number | null;
  needles?: Needle[];
  left: string;
  right: string;
  accent?: string;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  const fromEvent = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W - CX;
    const y = CY - ((e.clientY - box.top) / box.height) * H;
    let a = Math.atan2(Math.max(0, y), x);
    if (y < 0 && x < 0) a = Math.PI;
    return Math.round(100 * (1 - a / Math.PI));
  };

  return (
    <div className="space-y-1">
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className={`w-full touch-none select-none ${onChange ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={(e) => {
          if (!onChange) return;
          dragging.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          onChange(fromEvent(e));
        }}
        onPointerMove={(e) => {
          if (onChange && dragging.current) onChange(fromEvent(e));
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <defs>
          <linearGradient id="dial-face" x1="0" x2="1">
            <stop offset="0" stopColor="#38bdf8" stopOpacity="0.25" />
            <stop offset="0.5" stopColor="#a78bfa" stopOpacity="0.18" />
            <stop offset="1" stopColor="#fb7185" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <path d={sector(0, 100)} fill="url(#dial-face)" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
        {/* ticks */}
        {Array.from({ length: 21 }, (_, i) => {
          const [x1, y1] = pointAt(i * 5, R - (i % 5 === 0 ? 12 : 6));
          const [x2, y2] = pointAt(i * 5, R);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.25)" strokeWidth={i % 5 === 0 ? 2 : 1} />;
        })}
        {target != null && (
          <motion.g initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} style={{ transformOrigin: `${CX}px ${CY}px` }}>
            {[...DIAL_BANDS].reverse().map(([w], i) => (
              <path key={w} d={sector(target - w, target + w, R - 2)} fill={BAND_COLORS[DIAL_BANDS.length - 1 - i]} fillOpacity={0.55} />
            ))}
            {DIAL_BANDS.map(([w, pts]) => {
              const [x, y] = pointAt(Math.min(100, Math.max(0, target + (w - 2.5) * (target > 85 ? -1 : 1))), R - 18);
              return (
                <text key={w} x={x} y={y} fontSize="10" fontWeight="700" textAnchor="middle" fill="#0b0b17">
                  {pts}
                </text>
              );
            })}
          </motion.g>
        )}
        {needles.map((n, i) => {
          const [x, y] = pointAt(n.value, R - 26);
          return (
            <motion.g key={n.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 + i * 0.12 }}>
              <line x1={CX} y1={CY} x2={x} y2={y} stroke={n.profile?.color ?? '#e2e8f0'} strokeWidth="3" strokeLinecap="round" />
              <circle cx={x} cy={y} r="11" fill="#141427" stroke={n.profile?.color ?? '#e2e8f0'} strokeWidth="2" />
              <text x={x} y={y + 4.5} fontSize="12" textAnchor="middle">
                {n.profile?.avatar ?? '•'}
              </text>
            </motion.g>
          );
        })}
        {value != null && (
          <motion.line
            x1={CX}
            y1={CY}
            animate={{ x2: pointAt(value, R - 8)[0], y2: pointAt(value, R - 8)[1] }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            stroke={accent}
            strokeWidth="5"
            strokeLinecap="round"
          />
        )}
        <circle cx={CX} cy={CY} r="9" fill={accent} />
      </svg>
      <div className="flex justify-between gap-4 text-sm font-semibold">
        <span className="rounded-lg bg-sky-500/15 px-2 py-1 text-sky-200">← {left}</span>
        <span className="rounded-lg bg-rose-500/15 px-2 py-1 text-right text-rose-200">{right} →</span>
      </div>
    </div>
  );
}
