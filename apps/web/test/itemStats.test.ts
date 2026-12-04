import { describe, expect, it } from 'vitest';
import type { ItemRecommendation } from '@lolcoach/shared';
import { firstSentence, itemStatsText } from '../components/hud/itemStats';

const rec = (o: Partial<ItemRecommendation>) => o as ItemRecommendation;

describe('itemStatsText', () => {
  it('core: «% de compra · win rate · n» con coma decimal y punto de miles', () => {
    const r = rec({
      coreSteps: [
        { itemId: 6693, games: 1234, winrate: 0.512, share: 0.62, preliminary: false },
        { itemId: 3158, games: 20, winrate: 0.5, share: null, preliminary: true },
      ],
    });
    expect(itemStatsText(r, 6693)).toBe('62 % de compra · 51 % de victorias · n=1.234');
    // Sin proporción conocida no inventa el dato; marca la muestra preliminar.
    expect(itemStatsText(r, 3158)).toBe('50 % de victorias · n=20 · preliminar');
  });
  it('ranuras 4–6: usa la opción de la meta', () => {
    const r = rec({
      slotOptions: [{ itemId: 3033, games: 400, winrate: 0.55, share: 0.3, reliable: true }],
    });
    expect(itemStatsText(r, 3033)).toBe('30 % de compra · 55 % de victorias · n=400');
  });
  it('sin dato de la meta, null', () => {
    expect(itemStatsText(rec({}), 1)).toBeNull();
  });
});

describe('firstSentence', () => {
  it('deja la primera oración sin el punto final', () => {
    expect(firstSentence('Es el segundo ítem. Y más cosas.')).toBe('Es el segundo ítem');
    expect(firstSentence('Sin punto')).toBe('Sin punto');
  });
});
