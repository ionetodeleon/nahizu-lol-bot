import { pct } from '@/lib/format';
import { TEXT, wrTone } from './tone';

/** Win rate con el color único de toda la app: ≥53 % azul, 48–53 % neutro, <48 % rojo. */
export function WinRateCell({
  value,
  className = '',
  digits = 1,
}: {
  value: number | null;
  className?: string;
  digits?: number;
}) {
  if (value === null) return <span className="text-dim">—</span>;
  return (
    <span className={`num font-semibold ${TEXT[wrTone(value)]} ${className}`}>
      {pct(value, digits)}
    </span>
  );
}
