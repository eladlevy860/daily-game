import { useEffect, useState } from 'react';

/** Current time (adjusted by `offset`, e.g. server clock minus local clock), re-rendering every `ms`. */
export function useNow(ms: number, offset = 0, enabled = true) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now() + offset);
    const t = setInterval(() => setNow(Date.now() + offset), ms);
    return () => clearInterval(t);
  }, [ms, offset, enabled]);
  return now;
}
