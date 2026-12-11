import type { GameEvent, LiveSnapshot } from '@lolcoach/shared';

/** Eventos de la Live Client API que la app ya conoce (o que no necesita). Todo lo demás se anota para poder confirmarlo con una partida real. */
export const KNOWN_EVENTS = new Set([
  'GameStart',
  'MinionsSpawning',
  'FirstBrick',
  'TurretKilled',
  'InhibKilled',
  'InhibRespawningSoon',
  'InhibRespawned',
  'DragonKill',
  'HeraldKill',
  'BaronKill',
  'ChampionKill',
  'Multikill',
  'Ace',
  'FirstBlood',
  'GameEnd',
]);

/** Cómo se llamaría el evento de las Larvas del Vacío (lo esperado es `HordeKill`; no está confirmado con una partida real). */
export const GRUB_EVENT = /^(HordeKill|VoidGrubKill)$/;
const GRUB_LIKE = /horde|grub|void/i;
/** Minuto en el que las Larvas ya no pueden estar (llega el Heraldo): si hasta acá no hubo evento, se avisa una vez. */
const GRUBS_GONE_AT = 900;

/**
 * Auditoría de eventos de la Live Client API, solo a un archivo local (`live-events.log`): anota UNA vez cada evento de un nombre que no conoce,
 * con su JSON, y avisa si pasó el momento de las Larvas sin haber visto su evento. No manda nada a ningún lado.
 */
export class EventAudit {
  private seen = new Set<string>();
  private counted = new Set<string>();
  private kinds = new Map<string, number>();
  private grubSeen = false;
  private grubWarned = false;
  private lastTime = 0;

  constructor(private readonly write: (line: string) => void) {}

  private out(o: Record<string, unknown>): void {
    try {
      this.write(JSON.stringify({ at: new Date().toISOString(), ...o }));
    } catch {
      /* un log que falla no puede romper la partida */
    }
  }

  private reset(): void {
    this.seen.clear();
    this.counted.clear();
    this.kinds.clear();
    this.grubSeen = false;
    this.grubWarned = false;
  }

  observe(s: Pick<LiveSnapshot, 'gameTime' | 'gameMode' | 'mapNumber' | 'events'>): void {
    // Partida nueva (el reloj retrocedió): se empieza de cero.
    if (s.gameTime + 30 < this.lastTime) this.reset();
    this.lastTime = s.gameTime;
    for (const e of s.events as GameEvent[]) {
      const once = `${e.name}#${e.id}`;
      if (!this.counted.has(once)) {
        this.counted.add(once);
        this.kinds.set(e.name, (this.kinds.get(e.name) ?? 0) + 1);
      }
      if (GRUB_EVENT.test(e.name) && !this.grubSeen) {
        this.grubSeen = true;
        this.out({ nota: `larvas: confirmado, el evento se llama ${e.name}`, gameTime: e.time });
      }
      if (KNOWN_EVENTS.has(e.name)) continue;
      const key = `${e.name}#${e.id}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      this.out({
        nota: 'evento desconocido',
        name: e.name,
        gameTime: e.time,
        ...(GRUB_LIKE.test(e.name) ? { candidatoLarvas: true } : {}),
        evento: { EventID: e.id, EventName: e.name, EventTime: e.time, ...e.data },
      });
    }
    const classic = s.mapNumber === 11 && (s.gameMode === 'CLASSIC' || s.gameMode === undefined);
    if (classic && !this.grubSeen && !this.grubWarned && s.gameTime >= GRUBS_GONE_AT) {
      this.grubWarned = true;
      this.out({
        nota: 'larvas: pasó el minuto 15 sin ningún HordeKill (ni VoidGrubKill)',
        explicacion:
          'Puede que nadie las haya matado, o que el evento tenga otro nombre: mirá los «evento desconocido» de este archivo.',
        eventosVistos: Object.fromEntries(this.kinds),
      });
    }
  }
}
