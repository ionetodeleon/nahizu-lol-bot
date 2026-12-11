import { GameImage } from '../GameImage';

/** Retrato de campeón con nombre en el tooltip; opcional: badge de tier u otra marca en la esquina. */
export function ChampionAvatar({
  src,
  name,
  size = 'md',
  corner,
  className = '',
}: {
  src: string | undefined;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  corner?: React.ReactNode;
  className?: string;
}) {
  const px = { sm: 'size-6', md: 'size-9', lg: 'size-14', xl: 'size-24' }[size];
  return (
    <span className={`relative inline-block shrink-0 ${className}`} title={name}>
      <GameImage src={src} alt={name} className={`${px} rounded-lg border border-line`} />
      {corner && <span className="absolute -bottom-1 -right-1">{corner}</span>}
    </span>
  );
}
