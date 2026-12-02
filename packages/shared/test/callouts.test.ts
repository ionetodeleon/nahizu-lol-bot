import { describe, expect, it } from 'vitest';
import {
  chatLine,
  distance,
  parseCallout,
  spellCooldown,
  summonerHaste,
  type CalloutEnemy,
} from '../src';

const enemies: CalloutEnemy[] = [
  { position: 'top', championName: 'Darius', championId: 'Darius' },
  { position: 'jungle', championName: 'Lee Sin', championId: 'LeeSin' },
  { position: 'middle', championName: 'Syndra', championId: 'Syndra' },
  { position: 'bottom', championName: 'Jhin', championId: 'Jhin' },
  { position: 'utility', championName: 'Rey Poro', championId: 'MonkeyKing' },
];

describe('hechizos enemigos por voz (parser)', () => {
  it('afirmación: «jhin gastó flash» se registra directo', () => {
    expect(parseCallout('jhin gastó flash', enemies)).toEqual({
      kind: 'statement',
      enemy: 3,
      spell: 'flash',
    });
    expect(parseCallout('Syndra usó el tp', enemies)).toEqual({
      kind: 'statement',
      enemy: 2,
      spell: 'teleport',
    });
    expect(parseCallout('jhin no tiene flash', enemies)).toEqual({
      kind: 'statement',
      enemy: 3,
      spell: 'flash',
    });
  });

  it('pregunta: signo de interrogación o «tiene…» → queda pendiente', () => {
    expect(parseCallout('¿jhin gastó flash?', enemies)).toMatchObject({
      kind: 'question',
      enemy: 3,
      spell: 'flash',
    });
    expect(parseCallout('jhin tiene flash', enemies)).toMatchObject({ kind: 'question' });
    expect(parseCallout('el jungla tiene el tp?', enemies)).toMatchObject({
      kind: 'question',
      enemy: 1,
      spell: 'teleport',
    });
  });

  it('errores de transcripción: «jin», «lisin», «sindra»; nombres con espacios', () => {
    expect(parseCallout('jin gastó flash', enemies)?.enemy).toBe(3);
    expect(parseCallout('sindra gasto flash', enemies)?.enemy).toBe(2);
    expect(parseCallout('lee sin gasto flash', enemies)?.enemy).toBe(1);
    expect(parseCallout('leesin gasto flash', enemies)?.enemy).toBe(1);
    expect(distance('jhin', 'jin')).toBe(1);
  });

  it('apodos de rol: jungla, sup, mid, top, adc', () => {
    expect(parseCallout('jungla gastó flash', enemies)?.enemy).toBe(1);
    expect(parseCallout('sup gastó flash', enemies)?.enemy).toBe(4);
    expect(parseCallout('mid gastó ignite', enemies)).toEqual({
      kind: 'statement',
      enemy: 2,
      spell: 'ignite',
    });
    expect(parseCallout('top no f', enemies)).toEqual({
      kind: 'statement',
      enemy: 0,
      spell: 'flash',
    });
    expect(parseCallout('adc gastó heal', enemies)?.enemy).toBe(3);
  });

  it('sinónimos de hechizos en español e inglés', () => {
    const e = (t: string) => parseCallout(`jhin ${t}`, enemies)?.spell;
    expect([
      e('gastó destello'),
      e('gastó encender'),
      e('gastó curar'),
      e('gastó barrera'),
      e('gastó extenuación'),
      e('gastó limpiar'),
      e('gastó castigo'),
      e('gastó fantasma'),
      e('gastó exhaust'),
    ]).toEqual([
      'flash',
      'ignite',
      'heal',
      'barrier',
      'exhaust',
      'cleanse',
      'smite',
      'ghost',
      'exhaust',
    ]);
  });

  it('sin enemigo, sin hechizo, o ruido: no inventa nada', () => {
    expect(parseCallout('gastó flash', enemies)).toBeNull();
    expect(parseCallout('jhin está pusheando', enemies)).toBeNull();
    expect(parseCallout('', enemies)).toBeNull();
    expect(parseCallout('ahri gastó flash', enemies)).toBeNull(); // no está en la partida
    // Un apodo cuyo rol no está en la partida no resuelve.
    expect(parseCallout('sup gastó flash', enemies.slice(0, 3))).toBeNull();
  });

  it('enfriamiento con las botas jonias de la lucidez (aceleración visible) y sin ellas', () => {
    expect(summonerHaste([3158, 1001])).toBe(12);
    expect(summonerHaste([3006])).toBe(0);
    expect(spellCooldown(300, 0)).toBe(300);
    expect(spellCooldown(300, 12)).toBe(268); // 300 × 100 / 112
    expect(spellCooldown(300, -5)).toBe(300);
  });

  it('texto para el chat: «jhin no f 14:32»', () => {
    expect(chatLine('Jhin', 'flash', 14 * 60 + 32)).toBe('jhin no f 14:32');
    expect(chatLine('Syndra', 'teleport', 125)).toBe('syndra no tp 2:05');
  });
});
