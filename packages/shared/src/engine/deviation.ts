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
  if (!bought || (bought.kind !== 'legendary' && bought.kind !== 'boots')) return null;
  const targets = [expected.next, expected.boots].filter((x): x is Item => !!x);
  if (targets.length === 0) return null;
  for (const t of targets) {
    if (t.id === bought.id) return null;
    if (index.allComponents(t.id).some((c) => c.id === bought.id)) return null;
  }
  // Botas compradas cuando se sugerían otras botas (o estaban pendientes): no es un desvío de la build.
  if (bought.kind === 'boots' && expected.boots) return null;
  const wanted = expected.next ?? expected.boots;
  if (!wanted) return null;
  const tail = nextNow && nextNow.id !== bought.id ? `; siguiente: ${nextNow.name}` : '';
  return `Compraste ${bought.name} en lugar de ${wanted.name}${tail}.`;
}
