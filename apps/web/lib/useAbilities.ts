'use client';

import { useEffect, useState } from 'react';
import { SERVER_URL } from './config';

export interface Ability {
  key: 'P' | 'Q' | 'W' | 'E' | 'R';
  name: string;
  description: string;
  cooldown: string;
  cost: string;
  icon: string;
}

const cache = new Map<number, Ability[]>();

/** Pasiva y Q/W/E/R del campeón (íconos y descripciones de Data Dragon). `[]` mientras carga o si no están disponibles. */
export function useAbilities(championId: number | null | undefined): Ability[] {
  const [list, setList] = useState<Ability[]>(() =>
    championId ? (cache.get(championId) ?? []) : [],
  );
  useEffect(() => {
    if (!championId) return setList([]);
    const hit = cache.get(championId);
    if (hit) return setList(hit);
    let live = true;
    setList([]);
    void fetch(`${SERVER_URL}/api/ddragon/es_MX/abilities/${championId}`)
      .then((r) => (r.ok ? (r.json() as Promise<Ability[]>) : []))
      .catch(() => [] as Ability[])
      .then((j) => {
        if (j.length > 0) cache.set(championId, j);
        if (live) setList(j);
      });
    return () => {
      live = false;
    };
  }, [championId]);
  return list;
}

/** Texto del tooltip de una habilidad: nombre, enfriamiento, costo y descripción corta. */
export function abilityTip(a: Ability): string {
  const meta = [
    a.cooldown && `Enfriamiento ${a.cooldown} s`,
    a.cost && a.cost !== '0' && `Costo ${a.cost}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return `${a.name} (${a.key})${meta ? ` · ${meta}` : ''} — ${a.description}`;
}

/**
 * Orden de subida nivel a nivel DERIVADO de la prioridad (la meta guarda la prioridad, no cada nivel): 1.º–3.º un punto en cada una
 * (la de mayor prioridad primero), R en 6/11/16 y el resto maximizando por prioridad (5 puntos y después la siguiente).
 */
export function deriveSkillLevels(
  priority: ReadonlyArray<'Q' | 'W' | 'E'>,
): Array<'Q' | 'W' | 'E' | 'R'> {
  const order = priority.length === 3 ? priority : (['Q', 'W', 'E'] as const);
  const points: Record<string, number> = { Q: 0, W: 0, E: 0, R: 0 };
  const out: Array<'Q' | 'W' | 'E' | 'R'> = [];
  for (let lvl = 1; lvl <= 18; lvl++) {
    let pick: 'Q' | 'W' | 'E' | 'R';
    if ([6, 11, 16].includes(lvl)) pick = 'R';
    else if (lvl <= 3) pick = order[lvl - 1]!;
    else pick = order.find((k) => points[k]! < 5) ?? order[0]!;
    points[pick] = (points[pick] ?? 0) + 1;
    out.push(pick);
  }
  return out;
}
