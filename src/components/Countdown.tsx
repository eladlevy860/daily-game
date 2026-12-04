import { useEffect, useState } from 'react';
import { msUntilNextDay } from '@shared/day';

export function Countdown({ onRollover }: { onRollover?: () => void }) {
  const [ms, setMs] = useState(() => msUntilNextDay());
  useEffect(() => {
    const t = setInterval(() => {
      const next = msUntilNextDay();
      setMs((prev) => {
        if (next > prev + 60_000) onRollover?.();
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [onRollover]);
  const s = Math.floor(ms / 1000);
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return <span className="font-mono tabular-nums">{`${hh}:${mm}:${ss}`}</span>;
}
