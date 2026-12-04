import { forwardRef } from 'react';
import { Send } from 'lucide-react';
import { parseGuess, withUnit } from '@shared/games/guess/logic';

/** Number input with the unit and a live "= 1.5 million m" preview of how the guess is read. */
export const GuessInput = forwardRef<
  HTMLInputElement,
  { value: string; onChange: (v: string) => void; onSubmit: () => void; unit: string; disabled?: boolean; shake?: boolean }
>(function GuessInput({ value, onChange, onSubmit, unit, disabled, shake }, ref) {
  const parsed = parseGuess(value, unit);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (parsed != null) onSubmit();
      }}
      className="space-y-1"
    >
      <div className={`flex gap-2 ${shake ? 'animate-shake' : ''}`}>
        <div className="relative flex-1">
          <input
            ref={ref}
            className="input pr-20"
            placeholder="Your guess…"
            inputMode="decimal"
            value={value}
            maxLength={32}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
          />
          {unit && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-400">{unit}</span>}
        </div>
        <button className="btn-primary bg-yellow-500 text-ink-900 shadow-yellow-500/25 hover:bg-yellow-400" disabled={disabled || parsed == null}>
          <Send className="h-5 w-5" />
        </button>
      </div>
      <div className="h-5 text-center text-sm text-slate-400">
        {value.trim() ? (parsed != null ? <>= <b className="text-slate-200">{withUnit(parsed, unit)}</b></> : <span className="text-rose-300">Type a number, like 1200, 3.5k or 2 million</span>) : null}
      </div>
    </form>
  );
});
