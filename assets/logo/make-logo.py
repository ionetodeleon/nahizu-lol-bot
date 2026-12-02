#!/usr/bin/env python3
"""
Genera los SVG del logo de Nahizu Sensei (todo vectorial, sin contorno):
  mark-a.svg / mark-b.svg            la marca sola (fondo transparente)
  icon-a.svg / icon-b.svg            ícono de app: marca sobre cuadrado redondeado #0B0F17
  logo-horizontal.svg                marca A + "NAHIZU SENSEI" (para la interfaz, fondo transparente)
Variante A = ensō + katana + NS (de 48 px para arriba). Variante B = círculo segmentado (16 y 32 px).
Uso: python3 make-logo.py   (después `node render.cjs` saca los PNG/ICO/ICNS).
"""
import math
from pathlib import Path

WHITE, GOLD, BG = '#FFFFFF', '#F5B841', '#0B0F17'
OUT = Path(__file__).parent
f1 = lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')


def enso(cx=256, cy=264, r=160) -> str:
    """Ensō de pincel: anillo abierto de ancho variable (grueso a la izquierda, fino al final) con la abertura abajo, donde pasa la hoja."""
    start, sweep = 104, 332
    out_pts, in_pts = [], []
    n = 140
    for i in range(n + 1):
        s = i / n
        phi = math.radians(start + sweep * s)
        w = 14 + 34 * (1 - s) ** 0.85 + 6 * math.sin(math.pi * s) ** 2
        rr = r + 7 * math.sin(2 * math.pi * s + 0.6)
        out_pts.append((cx + (rr + w / 2) * math.cos(phi), cy + (rr + w / 2) * math.sin(phi)))
        in_pts.append((cx + (rr - w / 2) * math.cos(phi), cy + (rr - w / 2) * math.sin(phi)))
    pts = out_pts + in_pts[::-1]
    d = 'M' + ' L'.join(f'{f1(x)} {f1(y)}' for x, y in pts) + ' Z'
    # puntas redondeadas
    def cap(i, w):
        x, y = (out_pts[i][0] + in_pts[i][0]) / 2, (out_pts[i][1] + in_pts[i][1]) / 2
        return f'<circle cx="{f1(x)}" cy="{f1(y)}" r="{f1(w / 2)}"/>'
    w0 = math.dist(out_pts[0], in_pts[0])
    w1 = math.dist(out_pts[-1], in_pts[-1])
    return f'<g fill="{GOLD}"><path d="{d}"/>{cap(0, w0)}{cap(n, w1)}</g>'


def arcs(cx=256, cy=262, r=172, width=36) -> str:
    """Variante B: cuatro arcos con aberturas arriba (mango), abajo (hoja) y a los costados (N y S)."""
    def arc(a0, a1):
        p0 = (cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0)))
        p1 = (cx + r * math.cos(math.radians(a1)), cy + r * math.sin(math.radians(a1)))
        return f'M{f1(p0[0])} {f1(p0[1])} A{r} {r} 0 0 1 {f1(p1[0])} {f1(p1[1])}'
    segs = [(208, 262), (278, 332), (28, 80), (100, 152)]
    d = ' '.join(arc(*s) for s in segs)
    return f'<path d="{d}" fill="none" stroke="{GOLD}" stroke-width="{width}" stroke-linecap="butt"/>'


HALO = 26  # separación del color del fondo entre cada pieza y el anillo (sin contorno negro)


def katana(guard=WHITE, top=24, tip=470, halo=False) -> str:
    handle_h = 124
    gy = top + handle_h
    by = gy + 20
    blade = f'M239 {by} L273 {by} C274 {by + 120} 270 {tip - 90} 247 {tip} C241 {tip - 90} 238 {by + 120} 239 {by} Z'
    if halo:  # solo la silueta, en el color del fondo, un poco más gruesa
        h = HALO / 2
        return (
            f'<g fill="{BG}" stroke="{BG}" stroke-width="{HALO}" stroke-linejoin="round">'
            f'<rect x="236" y="{top}" width="40" height="{handle_h}" rx="9"/>'
            f'<rect x="212" y="{gy}" width="88" height="20" rx="4"/>'
            f'<path d="{blade}"/></g>'
        ) if h else ''
    parts = [f'<rect x="236" y="{top}" width="40" height="{handle_h}" rx="9" fill="{GOLD}"/>']
    # envoltura del mango: rombos del color del fondo (se leen como el ito)
    y = top + 22
    while y < top + handle_h - 8:
        parts.append(f'<path d="M256 {f1(y - 11)} L270 {f1(y)} L256 {f1(y + 11)} L242 {f1(y)} Z" fill="{BG}"/>')
        y += 26
    parts.append(f'<rect x="212" y="{gy}" width="88" height="20" rx="4" fill="{guard}"/>')
    parts.append(f'<path d="{blade}" fill="{WHITE}"/>')
    return ''.join(parts)


N_A = 'M158 340 V204 L246 340'
S_A = 'M376 222 H296 V268 H368 V314 H284'
N_B = 'M92 352 V196 L244 352'
S_B = 'M434 212 H296 V272 H414 V332 H276'


def stroke_path(d, color, w, miter=True) -> str:
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linejoin="{"miter" if miter else "round"}" stroke-miterlimit="4"/>'


def ns(n, sd, w, halo=False) -> str:
    if halo:
        return stroke_path(n, BG, w + HALO, False) + stroke_path(sd, BG, w + HALO, False)
    return stroke_path(n, WHITE, w) + stroke_path(sd, GOLD, w)


def mark_a() -> str:
    return enso() + ns(N_A, S_A, 32, True) + katana(halo=True) + ns(N_A, S_A, 32) + katana()


def mark_b() -> str:
    return (
        arcs()
        + ns(N_B, S_B, 40, True)
        + katana(guard=GOLD, tip=474, halo=True)
        + ns(N_B, S_B, 40)
        + katana(guard=GOLD, tip=474)
    )


def svg(body: str, vb='0 0 512 512') -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{body}</svg>\n'


def icon(mark: str, scale: float) -> str:
    # cuadrado redondeado #0B0F17 con la marca centrada
    t = (1 - scale) * 256
    return svg(
        f'<rect width="512" height="512" rx="112" fill="{BG}"/>'
        f'<g transform="translate({f1(t)} {f1(t - 4 * scale)}) scale({scale})">{mark}</g>'
    )


# ── Letras geométricas (trazos con esquina viva), caja de 40 × 56
GLYPHS = {
    'N': 'M5 56 V0 L35 56 V0',
    'A': 'M3 56 L20 2 L37 56 M10 38 H30',
    'H': 'M5 0 V56 M35 0 V56 M5 28 H35',
    'I': 'M6 0 V56',
    'Z': 'M3 3 H37 L3 53 H37',
    'U': 'M5 0 V44 L13 54 H27 L35 44 V0',
    'S': 'M36 4 H7 V26 H33 V52 H4',
    'E': 'M36 4 H6 V52 H36 M6 28 H31',
}


WIDTH = {'I': 12}  # ancho de la caja de cada letra (por defecto 40)


def word(text: str, x: float, y: float, color: str, stroke=11, gap=20, scale=1.0) -> tuple[str, float]:
    parts = []
    cx = x
    for ch in text:
        parts.append(
            f'<path d="{GLYPHS[ch]}" transform="translate({f1(cx)} {f1(y)}) scale({scale})" fill="none" stroke="{color}" '
            f'stroke-width="{stroke}" stroke-linejoin="miter" stroke-miterlimit="4" stroke-linecap="butt"/>'
        )
        cx += (WIDTH.get(ch, 40) + gap) * scale
    return ''.join(parts), cx


def horizontal() -> str:
    s = 1.7
    mark_h = 236
    k = mark_h / 512
    base_y = 120 - 56 * s / 2  # centrado con el anillo de la marca
    x0 = mark_h + 34
    w1, xe = word('NAHIZU', x0, base_y, WHITE, stroke=12, gap=9, scale=s)
    w2, xe2 = word('SENSEI', xe + 30, base_y, GOLD, stroke=12, gap=9, scale=s)
    width = xe2 - 9 * s + 6
    body = f'<g transform="translate(0 2) scale({f1(k)})">{mark_a()}</g>{w1}{w2}'
    return svg(body, f'0 0 {int(width)} 240')


def main():
    (OUT / 'mark-a.svg').write_text(svg(mark_a()))
    (OUT / 'mark-b.svg').write_text(svg(mark_b()))
    (OUT / 'icon-a.svg').write_text(icon(mark_a(), 0.84))
    (OUT / 'icon-b.svg').write_text(icon(mark_b(), 0.9))
    (OUT / 'logo-horizontal.svg').write_text(horizontal())
    print('SVG listos en', OUT)


main()
