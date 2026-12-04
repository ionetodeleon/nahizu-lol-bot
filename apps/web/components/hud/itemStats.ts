import type { ItemRecommendation } from '@lolcoach/shared';
import { num, pct } from '../../lib/format';

/** Primera oración (hasta el primer punto) para dejar el «por qué» en una línea. */
export function firstSentence(text: string): string {
  const t = text.trim();
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  return (m ? m[1]! : t).replace(/\.$/, '');
}

/** «52 % de compra · 51 % de victorias · n=1.234»: lo que respalda a un ítem en la meta (null si no hay dato). */
export function itemStatsText(rec: ItemRecommendation, id: number): string | null {
  const step = rec.coreSteps?.find((s) => s.itemId === id);
  if (step)
    return [
      step.share != null ? `${pct(step.share, 0)} de compra` : null,
      `${pct(step.winrate, 0)} de victorias`,
      `n=${num(step.games)}`,
      step.preliminary ? 'preliminar' : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const opt = rec.slotOptions?.find((o) => o.itemId === id);
  if (opt)
    return [
      `${pct(opt.share, 0)} de compra`,
      `${pct(opt.winrate, 0)} de victorias`,
      `n=${num(opt.games)}`,
      opt.reliable ? null : 'preliminar',
    ]
      .filter(Boolean)
      .join(' · ');
  return null;
}
