import type { Item } from '../ddragon';
import type { ItemIndex } from '../items';

/**
 * Aviso cuando el jugador compró un ítem completo (legendario o botas) distinto del que se le había recomendado:
 * "Compraste X en lugar de Y; siguiente: Z". Devuelve `null` si no hay desvío (compró lo recomendado, un componente del
 * ítem recomendado, o las botas que se le sugerían).
 */
export function describeDeviation(
  bought: Item | undefined,
  expected: { next?: Item | undefined; boots?: Item | undefined },
  nextNow: Item | undefined,
  index: ItemIndex,
): string | null {
  const boughtBoots = !!bought && index.isBoots(bought.id);
  if (!bought || (bought.kind !== 'legendary' && !boughtBoots)) return null;
  const targets = [expected.next, expected.boots].filter((x): x is Item => !!x);
  if (targets.length === 0) return null;
  for (const t of targets) {
    if (t.id === bought.id) return null;
    if (index.allComponents(t.id).some((c) => c.id === bought.id)) return null;
  }
  // Otras botas en lugar de las recomendadas: aviso suave, una sola vez, sin "siguiente" (las botas no cambian la build) y sin volver a pedir botas.
  if (boughtBoots) {
    if (!expected.boots) return null; // no se estaba pidiendo ningún par: nada que comparar
    if (index.isBoots(expected.boots.id) && expected.boots.id === bought.id) return null;
    return `Compraste ${bought.name} en lugar de ${expected.boots.name}.`;
  }
  const wanted = expected.next ?? expected.boots;
  if (!wanted) return null;
  const tail = nextNow && nextNow.id !== bought.id ? `; siguiente: ${nextNow.name}` : '';
  return `Compraste ${bought.name} en lugar de ${wanted.name}${tail}.`;
}
