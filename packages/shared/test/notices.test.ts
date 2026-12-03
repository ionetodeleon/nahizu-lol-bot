import { describe, expect, it } from 'vitest';
import { NOTICE_KIND_LIST, NoticeBudget, killTimes, type Notice } from '../src';

const n = (kind: Notice['kind'], key: string, text = key, extra: Partial<Notice> = {}): Notice => ({
  kind,
  key,
  text,
  ...extra,
});
const ALL_BOTH = Object.fromEntries(NOTICE_KIND_LIST.map((k) => [k, 'both' as const]));

describe('prioridad y un aviso a la vez', () => {
  it('muestra primero el crítico aunque haya llegado después', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('vision', 'v1'), 0);
    b.push(n('objectives', 'baron'), 100);
    expect(b.tick(200).visible?.key).toBe('baron');
  });
  it('nunca hay más de uno visible: el segundo espera su turno', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('item', 'a'), 0);
    b.push(n('afford', 'b'), 0);
    expect(b.tick(0).visible?.key).toBe('a');
    expect(b.tick(1000).visible?.key).toBe('a'); // todavía no cumplió su tiempo mínimo
    expect(b.tick(9000).visible?.key).toBe('b'); // ya cedió el lugar
  });
  it('un crítico pisa a uno de menor prioridad que ya se estaba mostrando', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('vision', 'v'), 0);
    b.tick(0);
    b.push(n('objectives', 'dragon'), 500);
    expect(b.tick(600).visible?.key).toBe('dragon');
  });
  it('el aviso se va solo después de su tiempo máximo', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('vision', 'v'), 0);
    expect(b.tick(0).visible).not.toBeNull();
    expect(b.tick(9000).visible).toBeNull();
  });
});

describe('voz: 1 cada N segundos', () => {
  it('con 8 s por defecto: nunca dos avisos de voz más cerca que eso', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    for (let i = 0; i < 6; i++) b.push(n('item', `i${i}`), 0);
    const spoken: number[] = [];
    for (let t = 0; t <= 40_000; t += 500) if (b.tick(t).speak) spoken.push(t);
    for (let i = 1; i < spoken.length; i++)
      expect(spoken[i]! - spoken[i - 1]!).toBeGreaterThanOrEqual(8000);
    expect(spoken.length).toBeGreaterThan(0);
  });
  it('el intervalo se puede cambiar', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.setVoiceGapMs(3000);
    b.push(n('item', 'a'), 0);
    b.push(n('item', 'b'), 0);
    expect(b.tick(0).speak?.key).toBe('a');
    expect(b.tick(2000).speak).toBeNull();
    expect(b.tick(3000).speak?.key).toBe('b');
  });
  it('habla primero lo más importante', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('skill', 's'), 0);
    b.push(n('timers', 't'), 0);
    b.push(n('objectives', 'o'), 0);
    expect(b.tick(0).speak?.key).toBe('o');
    expect(b.tick(8000).speak?.key).toBe('t');
    expect(b.tick(16_000).speak?.key).toBe('s');
  });
  it('usa el texto de voz si lo hay', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('item', 'a', 'Ahora: Zhonya', { voice: 'Cambiá a Zhonya' }), 0);
    expect(b.tick(0).speak?.text).toBe('Cambiá a Zhonya');
  });
});

describe('baja prioridad: se agrupa o se descarta', () => {
  it('varios «info» esperando salen juntos en un solo aviso', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('vision', 'v1', 'Guardián de control'), 0);
    b.push(n('ai', 'a1', 'IA lista'), 0);
    b.push(n('skill', 's1', 'Subí la Q'), 0);
    const v = b.tick(0).visible!;
    expect(v.kind).toBe('group');
    expect(v.count).toBe(3);
    expect(v.text).toContain(' · ');
    expect(b.stats.grouped).toBe(3);
  });
  it('un aviso que esperó demasiado se descarta', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.setVoiceGapMs(8000);
    b.push(n('item', 'x'), 0);
    b.push(n('skill', 'viejo'), 0);
    b.tick(0); // habla «x»
    expect(b.tick(30_000).speak).toBeNull(); // «viejo» (info) ya pasó los 25 s
    expect(b.stats.dropped.stale).toBeGreaterThan(0);
  });
  it('un aviso nuevo con la misma clave reemplaza al que esperaba, y no se repite en 60 s', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    expect(b.push(n('item', 'k'), 0)).toBe(true);
    expect(b.push(n('item', 'k'), 1000)).toBe(false);
    expect(b.push(n('item', 'k'), 61_000)).toBe(true);
  });
});

describe('modo pelea', () => {
  const fight = (b: NoticeBudget, t: number) => (b.noteKill(t), b.noteKill(t + 2000));
  it('con 2 muertes en pocos segundos solo pasa lo crítico', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    fight(b, 100_000);
    expect(b.inFight).toBe(true);
    b.push(n('item', 'a'), 103_000);
    b.push(n('objectives', 'baron'), 103_000);
    const t = b.tick(103_500);
    expect(t.visible?.key).toBe('baron');
    expect(t.speak?.key).toBe('baron');
    expect(b.tick(106_000).speak).toBeNull(); // «a» sigue retenido: la pelea no terminó (última muerte hace 4 s)
    expect(b.tick(112_000).speak?.key).toBe('a'); // pasaron 8 s sin muertes: terminó y vuelve lo vigente
  });
  it('no se dispara con una sola muerte ni con muertes muy separadas', () => {
    const b = new NoticeBudget();
    b.noteKill(0);
    expect(b.inFight).toBe(false);
    b.noteKill(30_000);
    expect(b.inFight).toBe(false);
  });
  it('al terminar la pelea vuelve lo que sigue vigente y se descarta lo viejo', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    fight(b, 0);
    b.push(n('item', 'vigente'), 3000); // importante: vale 60 s
    b.push(n('skill', 'viejo'), 3000); // info: vale 25 s
    expect(b.tick(5000).visible).toBeNull();
    const t = b.tick(20_000); // la pelea terminó hace rato (última muerte: 2 s)
    expect(b.inFight).toBe(false);
    expect(t.visible?.key).toBe('vigente');
    expect(b.tick(40_000).speak?.key).not.toBe('viejo');
  });
  it('al empezar la pelea se aparta el aviso de baja prioridad que se estaba mostrando', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('vision', 'v'), 0);
    b.tick(0);
    fight(b, 1000);
    expect(b.tick(3500).visible).toBeNull();
  });
});

describe('modo por tipo de aviso', () => {
  it('visual, voz, ambos y apagado', () => {
    const b = new NoticeBudget();
    b.setModes({ item: 'visual', afford: 'voice', power: 'both', skill: 'off' });
    b.push(n('item', 'i'), 0);
    b.push(n('afford', 'a'), 0);
    b.push(n('power', 'p'), 0);
    expect(b.push(n('skill', 's'), 0)).toBe(false);
    expect(b.waiting).toEqual({ visual: 2, voice: 2 });
  });
  it('sin voz activada: «ambos» queda en pantalla y «solo voz» no muestra nada', () => {
    const b = new NoticeBudget();
    b.setModes({ item: 'both', afford: 'voice' }, false);
    expect(b.modeOf('item')).toBe('visual');
    expect(b.modeOf('afford')).toBe('off');
  });
  it('los valores por defecto replican lo de antes (voz para eventos, pantalla para los de la build)', () => {
    const b = new NoticeBudget();
    expect(b.modeOf('objectives')).toBe('voice');
    expect(b.modeOf('buy')).toBe('visual');
    expect(b.modeOf('skill')).toBe('off');
  });
});

describe('mucho tráfico (partida movida)', () => {
  it('300 avisos en 10 minutos: nunca 2 visibles, voz ≥ 8 s, sin crecer sin límite y lo crítico siempre sale', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spoken: Array<{ t: number; key: string }> = [];
    let maxWaiting = 0;
    let criticalPushed = 0;
    const criticalSeen = new Set<string>();
    for (let t = 0; t <= 600_000; t += 500) {
      if (rnd() < 0.25) {
        const kind = NOTICE_KIND_LIST[Math.floor(rnd() * NOTICE_KIND_LIST.length)]!;
        const key = `${kind}:${t}`;
        if (b.push(n(kind, key), t) && (kind === 'objectives' || kind === 'assistant'))
          criticalPushed++;
      }
      if (rnd() < 0.02) b.noteKill(t);
      const r = b.tick(t);
      if (r.speak) spoken.push({ t, key: r.speak.key });
      if (r.visible && r.visible.priority === 2) criticalSeen.add(r.visible.key);
      maxWaiting = Math.max(maxWaiting, b.waiting.visual, b.waiting.voice);
    }
    for (let i = 1; i < spoken.length; i++)
      expect(spoken[i]!.t - spoken[i - 1]!.t).toBeGreaterThanOrEqual(8000);
    expect(maxWaiting).toBeLessThanOrEqual(12);
    expect(criticalPushed).toBeGreaterThan(0);
    expect(spoken.length).toBeLessThanOrEqual(600 / 8 + 1);
    expect(criticalSeen.size).toBeGreaterThan(0);
  });
  it('si llegan 50 críticos juntos salen de a uno y los que ya no valen (más de 2 min) se descartan', () => {
    const b = new NoticeBudget({ max: 60 });
    b.setModes(ALL_BOTH);
    for (let i = 0; i < 50; i++) b.push(n('objectives', `o${i}`), 0);
    const seen = new Set<string>();
    for (let t = 0; t <= 400_000; t += 1000) {
      const r = b.tick(t);
      if (r.visible) seen.add(r.visible.key);
    }
    expect(seen.size).toBeGreaterThanOrEqual(9); // ~12 s cada uno durante los 120 s que valen
    expect(b.stats.dropped.stale).toBeGreaterThan(0);
  });
});

describe('muertes en la Live API', () => {
  it('killTimes toma solo ChampionKill', () => {
    expect(
      killTimes([
        { id: 1, name: 'ChampionKill', time: 100.5, data: {} },
        { id: 2, name: 'DragonKill', time: 101, data: {} },
        { id: 3, name: 'ChampionKill', time: 103, data: {} },
      ]),
    ).toEqual([100.5, 103]);
  });
});

describe('duración configurable (3 s por defecto) y pausa con el mouse', () => {
  it('el aviso se va solo a los 3 s y no se apila: el siguiente entra recién ahí', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.setShowMs(3000);
    b.push(n('item', 'a'), 0);
    b.push(n('afford', 'b'), 0);
    expect(b.tick(0).visible?.key).toBe('a');
    expect(b.tick(2900).visible?.key).toBe('a');
    expect(b.tick(3000).visible?.key).toBe('b');
    expect(b.tick(6000).visible).toBeNull(); // y se va solo
  });
  it('con el mouse encima se frena la cuenta y sigue con lo que quedaba', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.setShowMs(3000);
    b.push(n('item', 'a'), 0);
    expect(b.tick(0).visible?.key).toBe('a');
    b.pause(2000);
    expect(b.tick(30_000).visible?.key).toBe('a'); // pausado: no se va
    b.resume(30_000); // le quedaba 1 s
    expect(b.tick(30_900).visible?.key).toBe('a');
    expect(b.tick(31_000).visible).toBeNull();
  });
  it('cerrarlo con un click lo saca de inmediato', () => {
    const b = new NoticeBudget();
    b.setModes(ALL_BOTH);
    b.push(n('item', 'a'), 0);
    b.tick(0);
    b.dismiss();
    expect(b.tick(100).visible).toBeNull();
  });
});
