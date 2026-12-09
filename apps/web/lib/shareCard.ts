import type { CardModel } from '@lolcoach/shared';
import { SERVER_URL } from './config';

export type CardFormat = 'story' | 'square';
export const CARD_SIZE: Record<CardFormat, { w: number; h: number }> = {
  story: { w: 1080, h: 1350 },
  square: { w: 1080, h: 1080 },
};

/** Una imagen de Data Dragon vía el server (así el canvas no queda «contaminado» por CORS). `null` si no se pudo traer. */
const load = (src: string | undefined): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src.startsWith('http') ? `${SERVER_URL}/api/img?u=${encodeURIComponent(src)}` : src;
  });

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.drawImage(img, (w - dw) / 2, 0, dw, dh);
}

/** Achica la letra hasta que el texto entre en `max` px (títulos largos como «Partida terminada»). */
function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  max: number,
): number {
  let s = size;
  for (; s > 28; s -= 4) {
    ctx.font = `${weight} ${s}px system-ui, sans-serif`;
    if (ctx.measureText(text).width <= max) break;
  }
  ctx.font = `${weight} ${s}px system-ui, sans-serif`;
  return s;
}

function chip(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
): number {
  ctx.font = '600 30px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 44;
  ctx.fillStyle = `${color}22`;
  ctx.strokeStyle = `${color}99`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 56, 28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 22, y + 29);
  return w;
}

/** Dibuja la tarjeta (todo local, nada se sube). Devuelve el PNG. Las imágenes que no se puedan traer se reemplazan por un recuadro. */
export async function renderShareCard(
  model: CardModel,
  o: {
    format: CardFormat;
    splashUrl: string | undefined;
    itemIcons: Array<string | undefined>;
    logoUrl?: string;
  },
): Promise<Blob> {
  const { w, h } = CARD_SIZE[o.format];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const [splash, logo, ...icons] = await Promise.all([
    load(o.splashUrl),
    load(o.logoUrl ?? '/icon-b.svg'),
    ...o.itemIcons.map(load),
  ]);
  const win = model.win;
  const accent = win === null ? '#8e9ab2' : win ? '#3ddc97' : '#ff5c6c';

  // Fondo: el splash del campeón con una capa oscura para que el texto se lea.
  ctx.fillStyle = '#0e0f1c';
  ctx.fillRect(0, 0, w, h);
  if (splash) cover(ctx, splash, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(9,12,18,0.35)');
  g.addColorStop(0.45, 'rgba(9,12,18,0.7)');
  g.addColorStop(1, 'rgba(9,12,18,0.97)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const pad = 72;
  // Marca.
  if (logo) ctx.drawImage(logo, pad, pad, 72, 72);
  ctx.fillStyle = '#f1f4fa';
  ctx.font = '700 38px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Nahizu Sensei', pad + 92, pad + 36);

  // Resultado y campeón.
  const top = o.format === 'story' ? 330 : 270;
  ctx.fillStyle = accent;
  ctx.textBaseline = 'alphabetic';
  fit(ctx, model.title, 800, 120, w - pad * 2 - 230); // deja lugar al anillo del puntaje
  ctx.fillText(model.title, pad, top);
  ctx.fillStyle = '#f1f4fa';
  fit(ctx, model.championName, 700, 64, w - pad * 2 - 230);
  ctx.fillText(model.championName, pad, top + 86);
  ctx.fillStyle = '#8e9ab2';
  ctx.font = '500 36px system-ui, sans-serif';
  ctx.fillText([model.role, model.name].filter(Boolean).join(' · '), pad, top + 140);

  // KDA grande y puntaje.
  const kdaY = top + (o.format === 'story' ? 330 : 290);
  ctx.fillStyle = '#f1f4fa';
  ctx.font = '800 150px system-ui, sans-serif';
  ctx.fillText(model.kda, pad, kdaY);
  ctx.fillStyle = '#8e9ab2';
  ctx.font = '500 40px system-ui, sans-serif';
  ctx.fillText(
    `${model.kdaRatio} · ${model.stats.map((s) => `${s.value} ${s.label}`).join(' · ')}`,
    pad,
    kdaY + 64,
  );
  // Puntaje en un anillo.
  const cx = w - pad - 110;
  const cy = top - 40;
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#232c3f';
  ctx.beginPath();
  ctx.arc(cx, cy, 90, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#f5b841';
  ctx.beginPath();
  ctx.arc(cx, cy, 90, -Math.PI / 2, -Math.PI / 2 + (model.score / 10) * Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f1f4fa';
  ctx.textAlign = 'center';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText(String(model.score), cx, cy + 20);
  ctx.fillStyle = '#8e9ab2';
  ctx.font = '500 26px system-ui, sans-serif';
  ctx.fillText('de 10', cx, cy + 58);
  ctx.textAlign = 'left';

  // Insignias.
  let bx = pad;
  const by = kdaY + 120;
  for (const b of model.badges) {
    bx += chip(ctx, b, bx, by, '#f5b841') + 16;
    if (bx > w - pad - 200) break;
  }

  // Build final.
  const iy = h - pad - 200;
  const size = 120;
  model.itemIds.forEach((_, i) => {
    const x = pad + i * (size + 16);
    const img = icons[i];
    ctx.fillStyle = '#182032';
    ctx.beginPath();
    ctx.roundRect(x, iy, size, size, 18);
    ctx.fill();
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, iy, size, size, 18);
      ctx.clip();
      ctx.drawImage(img, x, iy, size, size);
      ctx.restore();
    }
    ctx.strokeStyle = '#232c3f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, iy, size, size, 18);
    ctx.stroke();
  });
  ctx.fillStyle = '#8e9ab2';
  ctx.font = '500 30px system-ui, sans-serif';
  ctx.fillText('nahizu sensei · asistente de LoL (LAS)', pad, h - pad + 10);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No pude generar la imagen'))),
      'image/png',
    ),
  );
}
