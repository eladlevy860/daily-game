import { useState } from 'react';
import { motion } from 'motion/react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/store';
import { sfx } from '@/lib/sound';

export function PasscodeScreen() {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const setToken = useSession((s) => s.setToken);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await api<{ token: string }>('/login', { body: { passcode: code } });
      sfx.win();
      setToken(token);
    } catch (err) {
      sfx.error();
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="card w-full max-w-sm p-8 text-center"
      >
        <div className="mb-2 text-6xl animate-float">🎲</div>
        <h1 className="font-display text-4xl">Daily Game Hub</h1>
        <p className="mb-6 mt-1 text-slate-400">Friends only. What's the passcode?</p>
        <motion.input
          key={error}
          animate={error ? { x: [0, -10, 10, -6, 6, 0] } : {}}
          className="input text-center tracking-widest"
          type="password"
          autoFocus
          placeholder="passcode"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        {error && <p className="mt-2 text-sm text-rose-400">{error}</p>}
        <button className="btn-primary mt-4 w-full" disabled={!code || busy}>
          Let me in
        </button>
      </motion.form>
    </div>
  );
}
