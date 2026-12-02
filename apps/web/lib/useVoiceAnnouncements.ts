'use client';

import { useEffect, useRef } from 'react';
import type { HistoryEntry, ItemRecommendation, PowerWindow } from '@lolcoach/shared';
import { useVoice } from '@/components/ui/VoiceProvider';
import { itemName } from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';

/**
 * Qué se dice en voz alta durante la partida (si el usuario la activó): cambio del próximo ítem con su motivo, «ya te alcanza», ventana de poder y
 * habilidad para subir. Los avisos de objetivos y picos los dicen sus propios paneles. Todo pasa por la cola con anti-spam.
 */
export function useVoiceAnnouncements(o: {
  recommendation: ItemRecommendation | null;
  history: readonly HistoryEntry[];
  window: PowerWindow | null;
  maps: DdragonMaps;
}) {
  const { say } = useVoice();
  const prev = useRef<{
    next: number | null;
    missing: number | null;
    power: string | null;
    skill: string | null;
  }>({
    next: null,
    missing: null,
    power: null,
    skill: null,
  });
  const rec = o.recommendation;
  useEffect(() => {
    const p = prev.current;
    if (rec) {
      const name = itemName(o.maps, rec.nextItemId);
      // Cambió el próximo ítem (no el primero que se ve): con el motivo de la última novedad si la hay.
      if (p.next !== null && p.next !== rec.nextItemId) {
        const why = o.history.find((h) => h.toId === rec.nextItemId)?.because;
        say({
          event: 'item',
          key: `item:${rec.nextItemId}`,
          text: why ? `${why}. Cambiá a ${name}` : `Ahora el próximo es ${name}`,
          priority: 1,
        });
      }
      // «Ya te alcanza para X»: pasó de faltar oro a no faltar.
      if (p.missing !== null && p.missing > 0 && rec.goldMissing === 0 && p.next === rec.nextItemId)
        say({
          event: 'afford',
          key: `afford:${rec.nextItemId}`,
          text: `Ya te alcanza para ${name}`,
          priority: 1,
        });
      const sk = rec.skill ? `${rec.skill.skill}:${rec.skill.unspent}` : null;
      if (rec.skill && sk !== p.skill)
        say({
          event: 'skill',
          key: `skill:${rec.skill.skill}:${rec.skill.unspent}`,
          text: `Subí la ${rec.skill.skill}`,
          priority: 0,
        });
      p.skill = sk;
      p.next = rec.nextItemId;
      p.missing = rec.goldMissing;
    }
    const w = o.window;
    if (w && w.state !== p.power) {
      if (p.power !== null && w.state !== 'even')
        say({
          event: 'power',
          key: `power:${w.state}`,
          text:
            w.state === 'trade'
              ? `Ventana de poder: tradeá. ${w.reason}`
              : `Jugá seguro. ${w.reason}`,
          priority: 1,
        });
      p.power = w.state;
    }
  }, [rec?.nextItemId, rec?.goldMissing, rec?.skill?.skill, rec?.skill?.unspent, o.window?.state]);
}
