import { AnimatePresence, motion } from 'motion/react';
import { create } from 'zustand';

interface ToastState {
  items: { id: number; text: string; tone: 'info' | 'error' | 'success' }[];
  push: (text: string, tone?: 'info' | 'error' | 'success') => void;
}

let n = 0;
export const useToast = create<ToastState>()((set) => ({
  items: [],
  push: (text, tone = 'info') => {
    const id = ++n;
    set((s) => ({ items: [...s.items.slice(-2), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), 2200);
  },
}));

export const toast = (text: string, tone?: 'info' | 'error' | 'success') => useToast.getState().push(text, tone);

export function Toaster() {
  const items = useToast((s) => s.items);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex flex-col items-center gap-2 px-4">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: -12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className={`rounded-xl px-4 py-2 font-semibold shadow-xl ${
              t.tone === 'error' ? 'bg-rose-500 text-white' : t.tone === 'success' ? 'bg-emerald-500 text-white' : 'bg-white text-ink-900'
            }`}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
