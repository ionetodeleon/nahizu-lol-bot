import { GameImage } from '@/components/ui/GameImage';

const SIZE = { xs: 'size-5', sm: 'size-7', md: 'size-9', lg: 'size-11', xl: 'size-14' } as const;
export type IconSize = keyof typeof SIZE;

/**
 * Ícono de campeón / ítem / runa / hechizo / habilidad con el nombre de tooltip (siempre).
 * `state`: `done` borde liso · `next` dorado resaltado · `pending` punteado y apagado · `off` apagado (runa no elegida).
 */
export function GameIcon({
  src,
  name,
  size = 'md',
  shape = 'square',
  state,
  className = '',
}: {
  src: string | null | undefined;
  name: string;
  size?: IconSize;
  shape?: 'square' | 'round';
  state?: 'done' | 'next' | 'pending' | 'off' | 'recommended';
  className?: string;
}) {
  const ring =
    state === 'next' || state === 'recommended'
      ? 'border-2 border-accent ring-2 ring-accent/30'
      : state === 'pending'
        ? 'border-2 border-dashed border-dim/60 opacity-70'
        : state === 'off'
          ? 'border border-line opacity-35 grayscale'
          : 'border border-line';
  return (
    <GameImage
      src={src}
      alt={name}
      className={`${SIZE[size]} shrink-0 object-cover ${shape === 'round' ? 'rounded-full' : 'rounded-md'} ${ring} ${className}`}
    />
  );
}
