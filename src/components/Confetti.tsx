import { motion } from 'motion/react';
import { useMemo } from 'react';

const COLORS = ['#22c55e', '#eab308', '#6366f1', '#ec4899', '#06b6d4', '#f97316'];

export function Confetti({ count = 60 }: { count?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        x: (Math.random() - 0.5) * 900,
        y: -Math.random() * 500 - 150,
        r: Math.random() * 720 - 360,
        c: COLORS[i % COLORS.length],
        d: 1.2 + Math.random() * 0.8,
        w: 6 + Math.random() * 6,
      })),
    [count],
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center overflow-hidden">
      {bits.map((b) => (
        <motion.span
          key={b.id}
          className="absolute rounded-sm"
          style={{ background: b.c, width: b.w, height: b.w * 0.5 }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
          animate={{ x: b.x, y: [0, b.y, b.y + 700], rotate: b.r, opacity: [1, 1, 0] }}
          transition={{ duration: b.d * 1.6, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}
