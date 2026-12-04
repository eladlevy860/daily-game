import type { Profile } from '@shared/protocol';

const SIZES = { xs: 'h-6 w-6 text-sm', sm: 'h-8 w-8 text-lg', md: 'h-11 w-11 text-2xl', lg: 'h-16 w-16 text-4xl', xl: 'h-24 w-24 text-6xl' };

export function Avatar({
  profile,
  size = 'md',
  ring,
  crown,
  dim,
  className = '',
}: {
  profile?: Pick<Profile, 'avatar' | 'color' | 'name'> | null;
  size?: keyof typeof SIZES;
  ring?: boolean;
  crown?: boolean;
  dim?: boolean;
  className?: string;
}) {
  const color = profile?.color ?? '#475569';
  return (
    <span
      title={profile?.name}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${SIZES[size]} ${dim ? 'opacity-40 grayscale' : ''} ${className}`}
      style={{ background: `${color}33`, boxShadow: ring ? `0 0 0 2px ${color}` : `inset 0 0 0 2px ${color}88` }}
    >
      <span className="leading-none">{profile?.avatar ?? '❔'}</span>
      {crown && <span className="absolute -top-3 left-1/2 -translate-x-1/2 text-[0.7em] drop-shadow">👑</span>}
    </span>
  );
}
