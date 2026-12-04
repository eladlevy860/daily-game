// Live room connection: one WebSocket per open room page, auto-reconnecting (refresh-safe).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ROOM_CLOSE, type RoomClientMsg, type RoomServerMsg, type RoomView } from '@shared/room';
import { wsUrl } from './api';
import { useSession } from './store';

export interface RoomConn {
  room: RoomView | null;
  connected: boolean;
  /** room is gone / you were removed: show this and stop reconnecting */
  closed: string | null;
  lastError: { message: string; at: number } | null;
  /** server clock minus local clock (ms), for countdowns */
  clockOffset: number;
  send: (msg: RoomClientMsg) => void;
}

export function useRoom(code: string): RoomConn {
  const profileId = useSession((s) => s.profileId);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(false);
  const [closed, setClosed] = useState<string | null>(null);
  const [lastError, setLastError] = useState<RoomConn['lastError']>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!profileId) return;
    let stop = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;

    const open = () => {
      const ws = new WebSocket(wsUrl(`/room/${code}/ws`, { profile: profileId }));
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        setConnected(true);
        ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25_000);
      };
      ws.onmessage = (e) => {
        if (e.data === 'pong') return;
        const msg = JSON.parse(e.data) as RoomServerMsg;
        if (msg.t === 'room') {
          setRoom(msg.room);
          setClockOffset(msg.room.serverNow - Date.now());
        } else if (msg.t === 'error') setLastError({ message: msg.message, at: Date.now() });
        else if (msg.t === 'closed') setClosed(msg.reason);
      };
      ws.onclose = (e) => {
        clearInterval(ping);
        setConnected(false);
        if (wsRef.current !== ws) return;
        if (stop) return;
        if (Object.values(ROOM_CLOSE).includes(e.code as never)) {
          setClosed((c) => c ?? (e.reason || 'Room closed'));
          return;
        }
        timer = setTimeout(open, Math.min(8000, 300 * 2 ** retry++));
      };
    };
    open();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && wsRef.current?.readyState !== WebSocket.OPEN && !stop) {
        clearTimeout(timer);
        retry = 0;
        open();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(ping);
      document.removeEventListener('visibilitychange', onVisible);
      wsRef.current?.close(1000, 'leaving page');
      wsRef.current = null;
    };
  }, [code, profileId]);

  const send = useCallback((msg: RoomClientMsg) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  return { room, connected, closed, lastError, clockOffset, send };
}
