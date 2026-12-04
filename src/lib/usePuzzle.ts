import { useCallback, useEffect, useState } from 'react';
import type { PlayView } from '@shared/protocol';
import { api } from '@/lib/api';
import { sfx } from '@/lib/sound';
import { toast } from '@/components/Toast';

export type Play<V> = PlayView<V> & { error?: string };

/**
 * Start/resume a solo or daily game and send moves. Keeps a server clock offset for timed games.
 * Invalid moves show a toast + error sound and bump `shake`.
 */
export function usePuzzle<V extends object>(gameId: string, mode: 'solo' | 'daily') {
  const [play, setPlay] = useState<Play<V> | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);

  const accept = useCallback((p: Play<V>) => {
    const sn = (p.view as { serverNow?: unknown }).serverNow;
    if (typeof sn === 'number') setOffset(sn - Date.now());
    setPlay(p);
  }, []);

  const start = useCallback(
    (fresh = false) => {
      setPlay(null);
      api<Play<V>>(`/play/${gameId}/start`, { body: { mode, fresh } })
        .then(accept)
        .catch((e) => toast(e.message, 'error'));
    },
    [gameId, mode, accept],
  );
  useEffect(() => start(), [start]);

  const send = useCallback(
    async (move: unknown): Promise<Play<V> | null> => {
      if (!play) return null;
      setBusy(true);
      try {
        const res = await api<Play<V>>(`/play/${gameId}/move`, { body: { sessionId: play.sessionId, move } });
        if (res.error) {
          toast(res.error, 'error');
          sfx.error();
          setShake((n) => n + 1);
        }
        accept(res);
        return res;
      } catch (e) {
        toast((e as Error).message, 'error');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [play, gameId, accept],
  );

  return { play, view: play?.view, offset, busy, shake, start, send };
}
