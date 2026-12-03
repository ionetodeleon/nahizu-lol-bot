import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GOAL_DEFS, agoEs, count, metaLine, noun, plural } from '../src';

const SING =
  'muerte|victoria|derrota|partida|vez|ítem|punto|día|campeón|minuto|segundo|asistencia|jugador|aumento|instalación|pedido|aviso|error|racha|cambio';
const PLUR =
  'muertes|victorias|derrotas|partidas|veces|ítems|puntos|días|campeones|minutos|segundos|asistencias|jugadores|aumentos|instalaciones|pedidos|avisos|errores|rachas|cambios';

/** Concordancia mal: «1 muertes» (plural con 1) o «2 muerte» / «0 partida» (singular con cualquier otro número). */
export function badAgreement(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(new RegExp(`(?<![\\d.,])1 (${PLUR})\\b`, 'g'))) out.push(m[0]);
  for (const m of text.matchAll(new RegExp(`(?<![\\d.,])(\\d[\\d.,]*) (${SING})\\b`, 'g')))
    if (m[1] !== '1') out.push(m[0]);
  return out;
}

describe('plural: un único helper', () => {
  it('1 va en singular; 0, 2 y los decimales, en plural', () => {
    expect(plural(1, 'muerte', 'muertes')).toBe('muerte');
    expect(plural(0, 'muerte', 'muertes')).toBe('muertes');
    expect(plural(2, 'muerte', 'muertes')).toBe('muertes');
    expect(plural(1.5, 'vez', 'veces')).toBe('veces');
    expect(count(1, 'muerte', 'muertes')).toBe('1 muerte');
    expect(count(0, 'partida', 'partidas')).toBe('0 partidas');
    expect(count(1.5, 'vez', 'veces')).toBe('1,5 veces');
    expect(count(12480, 'partida', 'partidas', '12.480')).toBe('12.480 partidas');
    expect(count(1, 'partida', 'partidas', '1')).toBe('1 partida');
    expect(noun(2, 'victoria')).toBe('2 victorias');
  });

  it('el detector de concordancia mala funciona', () => {
    expect(badAgreement('Como mucho 1 muertes antes')).toEqual(['1 muertes']);
    expect(badAgreement('2 partida y 0 victoria')).toEqual(['2 partida', '0 victoria']);
    expect(badAgreement('1 muerte, 2 muertes, 0 partidas, 11 veces, 1,5 veces')).toEqual([]);
  });
});

describe('textos con números: 0, 1, 2 (y decimales) nunca quedan mal', () => {
  const values = [0, 0.5, 1, 1.5, 2, 3, 11];
  it('objetivos semanales (etiquetas)', () => {
    for (const def of Object.values(GOAL_DEFS))
      for (const t of values) expect(badAgreement(def.label(t)), def.label(t)).toEqual([]);
  });
  it('las etiquetas de muertes se leen bien con 1', () => {
    expect(GOAL_DEFS.early_deaths.label(1)).toBe(
      'Morir como máximo 1 vez antes del minuto 15 por partida',
    );
    expect(GOAL_DEFS.early_deaths.label(2)).toBe(
      'Morir como máximo 2 veces antes del minuto 15 por partida',
    );
    expect(GOAL_DEFS.gold_deaths.label(1)).toMatch(/como máximo 1 vez en la semana/);
  });
  it('línea de la meta y «hace N días»', () => {
    for (const matches of [0, 1, 2, 1000])
      expect(
        badAgreement(metaLine({ patch: '16.23', matches, generatedAt: null }, Date.now())),
      ).toEqual([]);
    const now = Date.parse('2026-12-10T12:00:00Z');
    for (const days of [2, 3])
      expect(badAgreement(agoEs(new Date(now - days * 86_400_000).toISOString(), now))).toEqual([]);
    expect(metaLine({ patch: '16.23', matches: 1, generatedAt: null })).toContain('1 partida ·');
  });
});

/** Recorre el código fuente: ningún texto puede armar «${n} muertes» a mano (siempre `count`/`plural`). */
describe('ningún texto arma plurales a mano', () => {
  const root = path.resolve(__dirname, '../../..');
  const dirs = [
    'packages/shared/src',
    'apps/web/components',
    'apps/web/app',
    'apps/web/lib',
    'apps/server/src',
    'apps/admin/app',
    'apps/admin/components',
    'apps/site/app',
    'apps/proxy/src',
  ];
  // Diagnósticos de consola (CLI), simulador y herramientas: no son textos de la app.
  const exempt =
    /(-cli\.ts|\/sim\/|\/mock\/|\/riot\/|coverage\.ts|profile-report|check\.ts|apps\/server\/src\/index\.ts|plural\.ts|\.test\.|\/meta\/(share|collector|store|extract|stats|seed|champions|github-release|publish-cli)\.ts|config\.ts|db\/|ddragon\/|llm\/(client|prompt|rec-log)\.ts|lcu\/|liveclient\/|augments\/catalog\.ts|patch\/|engine-demo)/;
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((f) => {
      const p = path.join(d, f);
      if (f === 'node_modules' || f === '.next' || f === 'out' || f === 'dist') return [];
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
    });
  it('no queda `${n} plural` suelto', () => {
    const re = new RegExp(`(\\$\\{[^}]+\\}|\\{[\\w.()?!\\[\\]]+\\})\\)?\\s+(${PLUR})\\b`);
    const bad: string[] = [];
    for (const d of dirs)
      for (const f of walk(path.join(root, d))) {
        const rel = path.relative(root, f);
        if (exempt.test(rel)) continue;
        readFileSync(f, 'utf8')
          .split('\n')
          .forEach((line, i) => {
            if (re.test(line) && !line.includes('plural-ok'))
              bad.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`);
          });
      }
    expect(bad).toEqual([]);
  });
});
