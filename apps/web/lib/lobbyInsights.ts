export interface CompChampion {
  tags: ReadonlyArray<string>;
  info: { attack: number; magic: number };
}

export interface Composition {
  total: number;
  /** 0–1: parte del daño estimada que es mágica (según el perfil de Data Dragon de cada campeón). */
  magicShare: number;
  tanks: number;
  assassins: number;
}

/** Resume una composición con lo que dice Data Dragon (ataque vs magia, etiquetas). Es una estimación, no un cálculo de daño real. */
export function composition(champs: ReadonlyArray<CompChampion>): Composition {
  let atk = 0;
  let mag = 0;
  let tanks = 0;
  let assassins = 0;
  for (const c of champs) {
    atk += c.info.attack;
    mag += c.info.magic;
    if (c.tags.includes('Tank')) tanks++;
    if (c.tags.includes('Assassin')) assassins++;
  }
  const sum = atk + mag;
  return { total: champs.length, magicShare: sum > 0 ? mag / sum : 0, tanks, assassins };
}
