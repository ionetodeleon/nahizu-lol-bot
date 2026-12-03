import { describe, expect, it } from 'vitest';
import { formatQueues, parseQueues } from '../src/lcu/queues';

const raw = [
  { id: 450, name: 'ARAM', gameMode: 'ARAM', queueAvailability: 'Available', isCustom: false },
  { id: 2400, name: 'ARAM: Caos', gameMode: 'KIWI', queueAvailability: 'Available' },
  { id: 1900, name: 'URF', gameMode: 'URF', queueAvailability: 'DoesntMeetRequirements' },
  { id: 1713, name: 'Arena nueva', gameMode: 'CHERRY', queueAvailability: 'Available' },
  {
    id: 3000,
    name: 'Personalizada',
    gameMode: 'CLASSIC',
    queueAvailability: 'Available',
    isCustom: true,
  },
  { name: 'sin id' },
  { id: 741, name: 'Clash URF', gameMode: 'URF', queueAvailability: 'Available' },
  { id: 1740, name: 'Arena de Valentía', gameMode: 'CHERRY', queueAvailability: 'Available' },
  'basura',
];

describe('colas del cliente', () => {
  it('lee id, nombre, disponibilidad y perfil de la meta', () => {
    const q = parseQueues(raw);
    expect(q.map((x) => x.id)).toEqual([450, 741, 1713, 1740, 1900, 2400, 3000]);
    expect(q.find((x) => x.id === 741)).toMatchObject({ excluded: true, profile: null });
    expect(q.find((x) => x.id === 1740)).toMatchObject({ profile: 'arena', known: true });
    expect(q.find((x) => x.id === 2400)).toMatchObject({
      active: true,
      profile: 'mayhem',
      known: true,
    });
    expect(q.find((x) => x.id === 1900)).toMatchObject({
      active: false,
      profile: 'urf',
      known: true,
    });
    expect(q.find((x) => x.id === 1713)).toMatchObject({
      active: true,
      profile: 'arena',
      known: false,
    });
    expect(parseQueues(null)).toEqual([]);
  });
  it('el informe dice qué modo está activo, cuál no y qué cola falta', () => {
    const text = formatQueues(parseQueues(raw)).join('\n');
    expect(text).toMatch(/ARAM Caos\s+activo ahora \(2400\)/);
    expect(text).toMatch(/URF\s+listado pero NO disponible ahora/);
    expect(text).toContain('la cola 1700 que usa la meta no existe en tu cliente');
    expect(
      formatQueues(parseQueues([raw[0], raw.find((q) => (q as { id?: number }).id === 741)])).join(
        '\n',
      ),
    ).toMatch(/URF\s+solo hay colas de Clash/);
    expect(text).toContain('cola 1713');
    expect(text).not.toContain('Personalizada');
  });
  it('sin colas de un modo lo dice', () => {
    const text = formatQueues(parseQueues([raw[0]])).join('\n');
    expect(text).toMatch(/Arena\s+el cliente NO lista ninguna cola/);
  });
});
