'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CALLOUT_SPELLS,
  chatLine,
  confirmationLine,
  spellCooldown,
  summonerHaste,
  type CalloutSpell,
  type RosterPlayer,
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
const clockOf = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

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
    (enemy: number, spell: CalloutSpell, at: number): { endsAt: number } | null => {
      const e = enemies[enemy];
      if (!e) return null;
      const base = [...maps.spells.values()].find((s) => s.id === spellMeta(spell).id)?.cooldown;
      if (!base) return null;
      const cd = spellCooldown(base, summonerHaste(e.items.map((i) => i.id)));
      const key = `${e.name}:${spell}`;
      announced.current.delete(key);
      setTimers((t) => [
        ...t.filter((x) => x.key !== key),
        { key, enemy, championName: e.championName, spell, usedAt: at, endsAt: at + cd },
      ]);
      return { endsAt: at + cd };
    },
    [maps.spells, snapshot?.players],
  );

  /** Los 10 jugadores como roster del asistente (rol inferido, equipo). */
  const roster: RosterPlayer[] = (snapshot?.players ?? []).map((p) => ({
    championName: p.championName,
    championId: p.championName.replace(/[^A-Za-z0-9]/g, ''),
    team: me && p.team === me.team ? 'ally' : 'enemy',
    position: (
      p.position || (p.spells.some((x) => /castigo|smite/i.test(x)) ? 'jungle' : '')
    ).toLowerCase(),
    spells: p.spells,
    isMe: p.isActive,
  }));

  /** Un timer anotado: se quita (Deshacer). */
  const undoTimer = useCallback(
    (key: string) => setTimers((t) => t.filter((x) => x.key !== key)),
    [],
  );

  /**
   * Ejecuta lo que entendió el asistente (reglas o IA): anota el timer, contesta una consulta o pide elegir entre dos campeones.
   * Devuelve el texto a mostrar, con «Deshacer» si se anotó algo y opciones si hay que elegir.
   */
  const apply = useCallback(
    (
      r: {
        intent: string;
        champion: string | null;
        spell: string | null;
        minute: number | null;
        answer: string;
        ambiguous: string[] | null;
        confirm: boolean;
      },
      spokeAt: number,
    ): {
      text: string;
      undo?: () => void;
      options?: Array<{ label: string; pick: () => string }>;
    } => {
      const spell = (CALLOUT_SPELLS.find((x) => x.key === r.spell)?.key ??
        null) as CalloutSpell | null;
      const when = r.minute === null ? spokeAt : Math.round(r.minute * 60);
      const act = (name: string) => {
        const enemy = enemies.findIndex((e) => e.championName === name);
        if (!spell) return { text: r.answer || 'No entendí qué hechizo.' };
        if (enemy < 0)
          return { text: `${name} es de tu equipo: anoto solo los hechizos de los rivales.` };
        if (r.intent === 'spell_query') {
          const t = timers.find((x) => x.enemy === enemy && x.spell === spell);
          const sp = spellMeta(spell).name;
          if (!t)
            return {
              text: `${name}: no anoté que haya gastado ${sp}, así que probablemente lo tiene.`,
            };
          return {
            text:
              t.endsAt > time
                ? `${name}: ${sp} vuelve a las ${clockOf(t.endsAt)} (en ${clockOf(t.endsAt - time)}).`
                : `${name}: ${sp} ya volvió.`,
          };
        }
        if (r.confirm) {
          setPending((p) => [
            ...p,
            {
              id: seq.current++,
              enemy,
              championName: name,
              spell,
              askedAt: when,
              expires: Date.now() + PENDING_MS,
            },
          ]);
          return {
            text: `¿${name} gastó ${spellMeta(spell).name}? Confirmá o descartá (se descarta sola en 15 s).`,
          };
        }
        const t = start(enemy, spell, when);
        if (!t) return { text: 'No pude calcular el enfriamiento de ese hechizo.' };
        const key = `${enemies[enemy]!.name}:${spell}`;
        return { text: confirmationLine(name, spell, t.endsAt), undo: () => undoTimer(key) };
      };
      if (r.ambiguous && r.ambiguous.length > 1 && spell)
        return {
          text: `¿${r.ambiguous.join(' o ')}?`,
          options: r.ambiguous.map((n) => ({ label: n, pick: () => act(n).text })),
        };
      if ((r.intent === 'spell_used' || r.intent === 'spell_query') && r.champion)
        return act(r.champion);
      return { text: r.answer };
    },
    [enemies, timers, time, start, undoTimer],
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

  return {
    timers,
    pending,
    apply,
    roster,
    confirm,
    discard,
    remove,
    start,
    time,
    enemies,
    chatLine,
  };
}
