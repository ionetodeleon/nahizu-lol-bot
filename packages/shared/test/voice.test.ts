import { describe, expect, it } from 'vitest';
import { DEFAULT_VOICE, VoiceQueue, pickVoice, speakable, type VoiceMessage } from '../src';

const m = (key: string, over: Partial<VoiceMessage> = {}): VoiceMessage => ({
  event: 'item',
  key,
  text: key,
  priority: 1,
  ...over,
});

describe('cola de avisos por voz', () => {
  it('apagada por defecto, con volumen y velocidad configurables y los eventos principales activos', () => {
    expect(DEFAULT_VOICE.enabled).toBe(false);
    expect(DEFAULT_VOICE.volume).toBe(1);
    expect(DEFAULT_VOICE.events).toMatchObject({ item: true, afford: true, power: true });
  });

  it('un aviso cada 8 s como mucho', () => {
    const q = new VoiceQueue();
    q.push(m('a'), 0);
    q.push(m('b'), 0);
    expect(q.next(0)?.key).toBe('a');
    expect(q.next(3000)).toBeNull(); // todavía no toca
    expect(q.next(7999)).toBeNull();
    expect(q.next(8000)?.key).toBe('b');
  });

  it('no repite la misma clave en 60 s, pero sí después', () => {
    const q = new VoiceQueue();
    expect(q.push(m('a'), 0)).toBe(true);
    expect(q.next(0)?.key).toBe('a');
    expect(q.push(m('a'), 30_000)).toBe(false);
    expect(q.push(m('a'), 61_000)).toBe(true);
  });

  it('la misma clave esperando se reemplaza por la más nueva (no se acumulan)', () => {
    const q = new VoiceQueue();
    q.push(m('x', { text: 'viejo' }), 0);
    q.push(m('x', { text: 'nuevo' }), 1000);
    expect(q.size).toBe(1);
    expect(q.next(1000)?.text).toBe('nuevo');
  });

  it('la prioridad va primero y los avisos viejos (más de 20 s) se descartan', () => {
    const q = new VoiceQueue();
    q.push(m('baja', { priority: 0 }), 0);
    q.push(m('urgente', { priority: 2 }), 100);
    q.push(m('media'), 200);
    expect(q.next(300)?.key).toBe('urgente');
    expect(q.next(9000)?.key).toBe('media');
    // `baja` espera más de 20 s: ya no vale.
    expect(q.next(21_000)).toBeNull();
    expect(q.size).toBe(0);
  });

  it('con más de 5 esperando se descartan los de menor prioridad', () => {
    const q = new VoiceQueue();
    for (let i = 0; i < 4; i++) q.push(m(`n${i}`, { priority: 0 }), i);
    q.push(m('u1', { priority: 2 }), 10);
    q.push(m('u2', { priority: 2 }), 11);
    expect(q.size).toBe(5);
    const got: string[] = [];
    for (let t = 20; got.length < 5 && t < 200_000; t += 8000) {
      q.push(m(`z${t}`, { priority: 0 }), t - 1); // sigue llegando basura de baja prioridad
      const n = q.next(t);
      if (n) got.push(n.key);
    }
    expect(got.slice(0, 2)).toEqual(['u1', 'u2']);
  });

  it('texto para hablar: sin símbolos, corto', () => {
    expect(speakable('Syndra compró Zhonya · cambiá a Fauces ≈ 56% → ya')).toBe(
      'Syndra compró Zhonya, cambiá a Fauces unos 56 por ciento, ya',
    );
    expect(speakable('x'.repeat(500)).length).toBe(160);
  });

  it('voz: la elegida, o la mejor en español (es-419 > es-MX > es-US > otras es)', () => {
    const v = [
      { voiceURI: 'en', lang: 'en-US' },
      { voiceURI: 'es-es', lang: 'es-ES' },
      { voiceURI: 'es-mx', lang: 'es-MX' },
      { voiceURI: 'es-419', lang: 'es-419' },
    ];
    expect(pickVoice(v, '')?.voiceURI).toBe('es-419');
    expect(pickVoice(v, 'es-es')?.voiceURI).toBe('es-es');
    expect(
      pickVoice(
        v.filter((x) => x.voiceURI !== 'es-419'),
        '',
      )?.voiceURI,
    ).toBe('es-mx');
    expect(pickVoice([{ voiceURI: 'en', lang: 'en-US' }], '')).toBeNull();
  });
});
