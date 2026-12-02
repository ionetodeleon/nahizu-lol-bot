'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CALLOUT_SPELLS,
  chatLine,
  parseCallout,
  spellCooldown,
  summonerHaste,
  type CalloutSpell,
  type LiveSnapshot,
} from '@lolcoach/shared';
import { useVoice } from '@/components/ui/VoiceProvider';
import type { DdragonMaps } from './useDdragon';

export interface SpellTimer {
  key: string;
  enemy: number;
  championName: string;
  spell: CalloutSpell;
  /** Segundo de partida en que se gastó. */
  usedAt: number;
  /** Segundo de partida en que vuelve. */
  endsAt: number;
}
export interface PendingCallout {
  id: number;
  enemy: number;
  championName: string;
  spell: CalloutSpell;
  /** Segundo de partida en que se HIZO la pregunta (si se confirma, el timer arranca desde ahí). */
  askedAt: number;
  /** Se descarta sola a los 15 s (reloj real). */
  expires: number;
}

const PENDING_MS = 15_000;
const spellMeta = (k: CalloutSpell) => CALLOUT_SPELLS.find((s) => s.key === k)!;

/**
 * Timers de los hechizos de invocador enemigos, 100 % MANUALES: solo se anota lo que el jugador dice (o toca). Nada se deduce de la pantalla ni de
 * la memoria del juego. Afirmación → registra directo; pregunta → queda pendiente (confirmar/descartar o a los 15 s se descarta sola).
 * El enfriamiento sale de Data Dragon con la aceleración VISIBLE (Botas jonias de la lucidez); lo que no se ve (runas como Perspicacia cósmica) no se cuenta.
 */
export function useCallouts(snapshot: LiveSnapshot | null, maps: DdragonMaps) {
  const { say } = useVoice();
  const [timers, setTimers] = useState<SpellTimer[]>([]);
  const [pending, setPending] = useState<PendingCallout[]>([]);
  const seq = useRef(1);
  const announced = useRef(new Set<string>());
  const time = snapshot?.gameTime ?? 0;

  const me = snapshot?.players.find((p) => p.isActive);
  const enemies = snapshot?.players.filter((p) => me && p.team !== me.team) ?? [];

  const start = useCallback(
    (enemy: number, spell: CalloutSpell, at: number) => {
      const e = enemies[enemy];
      if (!e) return;
      const base = [...maps.spells.values()].find((s) => s.id === spellMeta(spell).id)?.cooldown;
      if (!base) return;
      const cd = spellCooldown(base, summonerHaste(e.items.map((i) => i.id)));
      const key = `${e.name}:${spell}`;
      announced.current.delete(key);
      setTimers((t) => [
        ...t.filter((x) => x.key !== key),
        { key, enemy, championName: e.championName, spell, usedAt: at, endsAt: at + cd },
      ]);
    },
    [maps.spells, snapshot?.players],
  );

  /** Lo que se dijo (a mano o por voz). `spokeAt` = segundo de partida al hablar. Devuelve un texto de feedback, o `null` si no era sobre hechizos. */
  const handle = useCallback(
    (text: string, spokeAt: number): string | null => {
      const c = parseCallout(
        text,
        enemies.map((e) => ({
          position: e.position,
          championName: e.championName,
          championId: e.championName.replace(/\W/g, ''),
        })),
      );
      if (!c) return null;
      const name = enemies[c.enemy]!.championName;
      const sp = spellMeta(c.spell).name;
      if (c.kind === 'statement') {
        start(c.enemy, c.spell, spokeAt);
        return `Anotado: ${name} gastó ${sp}.`;
      }
      setPending((p) => [
        ...p,
        {
          id: seq.current++,
          enemy: c.enemy,
          championName: name,
          spell: c.spell,
          askedAt: spokeAt,
          expires: Date.now() + PENDING_MS,
        },
      ]);
      return `¿${name} gastó ${sp}? Confirmá o descartá (se descarta sola en 15 s).`;
    },
    [snapshot?.players, start],
  );

  const confirm = useCallback(
    (id?: number) => {
      const p = id === undefined ? pending.at(-1) : pending.find((x) => x.id === id);
      if (!p) return;
      start(p.enemy, p.spell, p.askedAt); // el timer arranca desde el momento de la pregunta
      setPending((l) => l.filter((x) => x.id !== p.id));
    },
    [pending, start],
  );
  const discard = useCallback(
    (id?: number) =>
      setPending((l) => (id === undefined ? l.slice(0, -1) : l.filter((x) => x.id !== id))),
    [],
  );
  const remove = useCallback((key: string) => setTimers((t) => t.filter((x) => x.key !== key)), []);

  // Los pendientes vencen solos a los 15 s.
  useEffect(() => {
    if (pending.length === 0) return;
    const t = setInterval(() => setPending((l) => l.filter((x) => x.expires > Date.now())), 1000);
    return () => clearInterval(t);
  }, [pending.length]);

  // Aviso (voz opcional) cuando vuelve un hechizo; el timer se limpia 30 s después.
  useEffect(() => {
    for (const t of timers) {
      if (time >= t.endsAt && !announced.current.has(t.key)) {
        announced.current.add(t.key);
        say({
          event: 'timers',
          key: `spell:${t.key}:${t.endsAt}`,
          text: `${t.championName} tiene ${spellMeta(t.spell).name}`,
          priority: 1,
        });
      }
    }
    if (timers.some((t) => time > t.endsAt + 30))
      setTimers((l) => l.filter((t) => time <= t.endsAt + 30));
    // Nueva partida o retroceso (simulador): se vacía.
    if (timers.some((t) => t.usedAt > time + 5)) setTimers([]);
  }, [time, timers, say]);

  return { timers, pending, handle, confirm, discard, remove, start, time, enemies, chatLine };
}
