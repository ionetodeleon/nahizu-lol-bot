export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlap = (a: Box, b: Box): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

/**
 * Dónde poner la tarjeta del tour: dentro de la pantalla y lo menos encima posible del elemento resaltado.
 * Prueba abajo, arriba, a los lados y las esquinas; gana la que tapa menos (a igualdad, la más cercana al elemento).
 */
export function placeCard(
  target: Box | null,
  card: { w: number; h: number },
  vp: { w: number; h: number },
  gap = 14,
  margin = 12,
): Box {
  const clampX = (x: number) => Math.max(margin, Math.min(x, vp.w - card.w - margin));
  const clampY = (y: number) => Math.max(margin, Math.min(y, vp.h - card.h - margin));
  const box = (x: number, y: number): Box => ({ x: clampX(x), y: clampY(y), w: card.w, h: card.h });
  if (!target) return box((vp.w - card.w) / 2, (vp.h - card.h) / 2);
  const cx = target.x + target.w / 2 - card.w / 2;
  const cy = target.y + target.h / 2 - card.h / 2;
  const cands: Box[] = [
    box(cx, target.y + target.h + gap), // abajo
    box(cx, target.y - card.h - gap), // arriba
    box(target.x + target.w + gap, cy), // derecha
    box(target.x - card.w - gap, cy), // izquierda
    box(vp.w - card.w - margin, vp.h - card.h - margin), // esquinas
    box(margin, vp.h - card.h - margin),
    box(vp.w - card.w - margin, margin),
    box(margin, margin),
  ];
  let best = cands[0]!;
  let bestScore = Infinity;
  for (const c of cands) {
    const score = overlap(c, target);
    if (score < bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}
