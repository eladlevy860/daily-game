/** A row of small toggle buttons for host lobby options. */
export function Choice<T extends string | number>({
  label,
  hint,
  values,
  value,
  onChange,
  disabled,
  fmt,
  accent = '#6366f1',
}: {
  label: string;
  hint?: string;
  values: readonly T[];
  value: T;
  onChange: (v: T) => void;
  disabled: boolean;
  fmt?: (v: T) => string;
  accent?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span>
        {label}
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <span className="flex gap-1">
        {values.map((n) => (
          <button
            key={String(n)}
            disabled={disabled}
            onClick={() => onChange(n)}
            className={`h-8 min-w-8 rounded-lg px-1.5 font-bold transition disabled:opacity-60 ${value === n ? 'text-ink-900' : 'bg-white/5 hover:bg-white/10'}`}
            style={value === n ? { background: accent } : undefined}
          >
            {fmt ? fmt(n) : String(n)}
          </button>
        ))}
      </span>
    </div>
  );
}
