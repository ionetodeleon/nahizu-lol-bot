import type { ReactNode } from 'react';
import { CHIP, type Tone } from './tone';

/** Etiqueta de jugador o dato («Primera vez», «Buena visión», «Imparable»…): azul si es buena, roja si es mala. */
export function Chip({
  tone = 'neutral',
  children,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none ${CHIP[tone]}`}
    >
      {children}
    </span>
  );
}
