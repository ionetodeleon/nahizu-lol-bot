import type { ThreatProfile } from '../recommendation';
import type { ScoredItem, ScoreReason } from './candidates';
import { count } from '../plural';

const pct = (x: number | undefined) => `${Math.round((x ?? 0) * 100)}%`;

/** Texto corto en es_MX de un aporte del puntaje (también se le pasa al LLM como "motivo"). */
export function reasonText(r: ScoreReason, threat: ThreatProfile): string | undefined {
  switch (r.code) {
    case 'vs_magic':
      return `el ${pct(r.detail)} del daño rival es mágico`;
    case 'vs_physical':
      return `el ${pct(r.detail)} del daño rival es físico`;
    case 'vs_armor':
      return 'el rival acumula armadura';
    case 'vs_magic_resist':
      return 'el rival acumula resistencia mágica';
    case 'vs_healing':
      return 'el rival se cura mucho (heridas graves)';
    case 'vs_shields':
      return 'el rival usa muchos escudos';
    case 'vs_cc':
      return 'el rival tiene mucho control';
    case 'vs_burst': {
      const details = threat.burstDetails.slice(0, 2);
      const names =
        details.length > 0
          ? details.map((d) =>
              // Si está claramente adelantado se dice por qué ("Pyke va 6/3/2 con 2 ítems").
              d.strength >= 1.15
                ? `${d.championName} (va ${d.kills}/${d.deaths}/${d.assists} con ${d.completedItems} ${d.completedItems === 1 ? 'ítem' : 'ítems'})`
                : d.championName,
            )
          : threat.burstThreats.slice(0, 2);
      return `${names.join(' y ')} ${names.length > 1 ? 'te pueden' : 'te puede'} matar de golpe`;
    }
    case 'vs_crit':
      return 'el rival tiene varios críticos';
    case 'aram_sustain':
      return 'en ARAM el sustain rinde más: no hay vuelta a base';
    case 'progress':
      return 'ya tenés parte de los componentes';
    case 'meta':
      return `${pct(r.detail)} de victorias en ${count(r.detail2 ?? 0, 'partida', 'partidas')} del parche`;
    case 'fit':
      return undefined;
  }
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Una oración corta en es_MX con el motivo (sin repetir el nombre del ítem, que la UI ya muestra). Usa los dos aportes más fuertes. */
export function explain(scored: ScoredItem, threat: ThreatProfile): string {
  const top = [...scored.reasons]
    .filter((r) => r.code !== 'fit' && r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 2)
    .map((r) => reasonText(r, threat))
    .filter((t): t is string => !!t);
  if (top.length === 0) return 'Encaja con tu campeón y no hay una amenaza que pida otra cosa.';
  const [first, second] = top;
  return `${cap(first ?? '')}${second ? ` y ${second}` : ''}.`;
}
