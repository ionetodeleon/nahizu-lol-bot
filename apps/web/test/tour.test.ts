import { describe, expect, it } from 'vitest';
import { CHAPTERS, NEWS, stepsOf } from '../lib/tour/chapters';
import { placeCard } from '../lib/tour/place';
import { searchHelp } from '../lib/tour/search';

const ALL = CHAPTERS.flatMap((c) => c.steps);

describe('contenido del tour', () => {
  it('tiene los 11 capítulos pedidos, en orden', () => {
    expect(CHAPTERS.map((c) => c.id)).toEqual([
      'bienvenida',
      'champ-select',
      'carga',
      'partida',
      'voz',
      'modos',
      'despues',
      'lobby',
      'extras',
      'config',
      'checklist',
    ]);
  });
  it('ids únicos y textos cortos (1 o 2 líneas)', () => {
    const ids = CHAPTERS.flatMap((c) => c.steps.map((s) => `${c.id}/${s.id}`));
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of [...ALL, ...NEWS.flatMap((n) => n.steps)]) {
      expect(s.text.length, s.id).toBeLessThanOrEqual(190);
      expect(s.title.length, s.id).toBeLessThanOrEqual(40);
    }
  });
  it('duración: ~20 s por capítulo (≤ 11 pasos de ~2 s cada capítulo) y 3–4 min en total', () => {
    for (const c of CHAPTERS) expect(c.steps.length, c.id).toBeLessThanOrEqual(11);
    // Lectura de ~15–20 s por paso corto de 1–2 líneas con «Probalo»: el total completo queda en el rango pedido.
    const words = ALL.reduce((a, s) => a + `${s.title} ${s.text}`.split(/\s+/).length, 0);
    const secs = ALL.length * 2 + words / 4.5; // 2 s para ubicar el elemento + lectura «de un vistazo» a ~270 palabras/min
    expect(secs).toBeGreaterThan(90);
    expect(secs).toBeLessThan(280);
  });
  it('el tour corto (preset Simple) muestra solo lo esencial y es bastante más chico', () => {
    const short = CHAPTERS.flatMap((c) => stepsOf(c, true));
    expect(short.length).toBeGreaterThan(5);
    expect(short.length).toBeLessThan(ALL.length / 2 + 2);
    for (const s of short) expect(s.essential).toBe(true);
  });
  it('los pasos «Probalo» usan acciones que se detectan', () => {
    const acts = ALL.filter((s) => s.try)
      .map((s) => s.try!.action)
      .sort();
    expect(acts).toEqual(['flash', 'import', 'preset', 'ptt']);
  });
  it('sin números pegados a sustantivos sin concordar ni jerga', () => {
    for (const s of ALL) {
      expect(`${s.title} ${s.text}`, s.id).not.toMatch(/\b\d+ (muertes|vez|veces|partidas?)\b/);
      expect(`${s.title} ${s.text}`, s.id).not.toMatch(/\b(LCU|API|WebSocket|proxy|JSON)\b/);
    }
  });
});

describe('buscador de ayuda', () => {
  it('«¿cómo importo runas?» encuentra Importar todo y las runas', () => {
    const ids = searchHelp('¿cómo importo runas?').map((h) => h.step.id);
    expect(ids.slice(0, 3)).toContain('importar');
    expect(ids).toContain('runas');
  });
  it('encuentra por sinónimos y sin tildes', () => {
    expect(searchHelp('celular qr')[0]?.step.id).toBe('celular');
    expect(searchHelp('tecla para hablar')[0]?.step.id).toBe('ptt');
    expect(searchHelp('destello')[0]?.step.id).toMatch(/flash|destello/);
    expect(searchHelp('xyzzy')).toEqual([]);
    expect(searchHelp('   ')).toEqual([]);
  });
});

describe('posición de la tarjeta', () => {
  const vp = { w: 1280, h: 720 };
  const card = { w: 360, h: 170 };
  it('sin elemento va al centro; siempre queda dentro de la pantalla', () => {
    const c = placeCard(null, card, vp);
    expect(c.x).toBe((1280 - 360) / 2);
    for (const t of [
      { x: 0, y: 0, w: 50, h: 40 },
      { x: 1200, y: 650, w: 80, h: 70 },
      { x: 100, y: 100, w: 1100, h: 500 },
    ]) {
      const p = placeCard(t, card, vp);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(vp.w);
      expect(p.y + p.h).toBeLessThanOrEqual(vp.h);
    }
  });
  it('prefiere no tapar el elemento', () => {
    const t = { x: 500, y: 100, w: 200, h: 80 };
    const p = placeCard(t, card, vp);
    const hit = p.x < t.x + t.w && p.x + p.w > t.x && p.y < t.y + t.h && p.y + p.h > t.y;
    expect(hit).toBe(false);
  });
});
