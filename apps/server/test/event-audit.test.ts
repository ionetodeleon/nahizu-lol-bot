import { describe, expect, it } from 'vitest';
import { EventAudit } from '../src/liveclient/event-audit';

const snap = (
  gameTime: number,
  events: { id: number; name: string; time: number; data?: Record<string, unknown> }[],
) => ({
  gameTime,
  gameMode: 'CLASSIC',
  mapNumber: 11,
  events: events.map((e) => ({ data: {}, ...e })),
});
const make = () => {
  const lines: Record<string, unknown>[] = [];
  return { a: new EventAudit((l) => lines.push(JSON.parse(l))), lines };
};

describe('auditoría de eventos de la Live API', () => {
  it('anota UNA vez cada evento desconocido, con su JSON, y no los conocidos', () => {
    const { a, lines } = make();
    const evs = [
      { id: 1, name: 'ChampionKill', time: 100 },
      { id: 2, name: 'HordeKill', time: 520, data: { KillerName: 'Vi', Stolen: 'False' } },
    ];
    a.observe(snap(530, evs));
    a.observe(snap(535, evs)); // el mismo evento en el siguiente snapshot: no se repite
    const unk = lines.filter((l) => l.nota === 'evento desconocido');
    expect(unk).toHaveLength(1);
    expect(unk[0]).toMatchObject({
      name: 'HordeKill',
      candidatoLarvas: true,
      evento: { EventID: 2, EventName: 'HordeKill', EventTime: 520, KillerName: 'Vi' },
    });
    expect(
      lines.some((l) => String(l.nota).includes('confirmado, el evento se llama HordeKill')),
    ).toBe(true);
  });

  it('avisa una sola vez si pasa el minuto 15 sin evento de larvas, con los eventos vistos', () => {
    const { a, lines } = make();
    a.observe(snap(600, [{ id: 1, name: 'DragonKill', time: 400 }]));
    expect(lines).toHaveLength(0);
    a.observe(snap(901, [{ id: 1, name: 'DragonKill', time: 400 }]));
    a.observe(snap(950, [{ id: 1, name: 'DragonKill', time: 400 }]));
    const w = lines.filter((l) => String(l.nota).startsWith('larvas: pasó'));
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ eventosVistos: { DragonKill: 1 } });
  });

  it('no avisa si el evento llegó, ni en otros mapas, y una partida nueva vuelve a empezar', () => {
    const { a, lines } = make();
    a.observe(snap(910, [{ id: 3, name: 'HordeKill', time: 500 }]));
    expect(lines.some((l) => String(l.nota).startsWith('larvas: pasó'))).toBe(false);
    a.observe({ ...snap(1000, []), mapNumber: 12 });
    // partida nueva: el reloj vuelve atrás y se vuelve a auditar
    a.observe(snap(20, []));
    a.observe(snap(905, []));
    expect(lines.filter((l) => String(l.nota).startsWith('larvas: pasó'))).toHaveLength(1);
  });
});
