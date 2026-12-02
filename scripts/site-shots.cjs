/* eslint-disable */
// `node scripts/site-shots.cjs` — capturas reales del simulador (con los íconos de Data Dragon de verdad) para la web pública.
// Requiere `pnpm dev:mock` corriendo y salida a ddragon.leagueoflegends.com. Escribe en apps/site/public/shots/.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'apps', 'site', 'public', 'shots');
const TMP = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nahizu-shots-'));
fs.mkdirSync(OUT, { recursive: true });
const post = async (body) => {
  const res = await fetch(`${SERVER}/api/dev/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${JSON.stringify(body)} → ${res.status}`);
};
const wait = (p, ms) => p.waitForTimeout(ms);
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const p = await ctx.newPage();
  await p.goto(WEB);
  const hide = () => p.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await hide();
  const shot = async (name, page = p, opt = {}) => {
    await wait(page, 1500);
    await page.evaluate(() =>
      Promise.all([...document.images].map((i) => i.decode().catch(() => {}))),
    );
    await page.evaluate(() =>
      [...document.images].forEach((i) => {
        if (i.complete && i.naturalWidth === 0) i.style.visibility = 'hidden';
      }),
    );
    await page.screenshot({ path: path.join(TMP, `${name}.png`), ...opt });
    console.log('✓', name);
  };
  // En partida: el próximo ítem y el camino de build.
  await post({ action: 'load', name: 'samira-sin-saltos' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 600 });
  await shot('en-partida', p, { clip: { x: 0, y: 0, width: 1920, height: 940 } });
  // Champ select con «Importar todo».
  await post({ action: 'load', name: 'samira-champ-select' });
  await post({ action: 'phase', phase: 'ChampSelect' });
  await post({ action: 'csStep', step: 3 });
  await shot('champ-select', p, { clip: { x: 0, y: 0, width: 1920, height: 870 } });
  // Fin de partida (lo que enseña).
  await post({ action: 'load', name: 'samira-botas-reconocidas' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 1500 });
  await post({ action: 'phase', phase: 'EndOfGame' });
  await shot('post-partida', p, { clip: { x: 0, y: 0, width: 1920, height: 960 } });
  // Lobby con el perfil.
  await post({ action: 'phase', phase: 'Lobby' });
  await shot('lobby');
  // Teléfono como segundo monitor.
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const q = await phone.newPage();
  await q.goto(WEB);
  await q.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await post({ action: 'load', name: 'samira-ranuras-meta' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 1500 });
  await shot('telefono', q);
  await browser.close();
  // PNG → WebP (calidad 82, ancho máx. 1600) con Pillow: `pip install pillow`.
  const py = `
import glob, os, sys
from PIL import Image
for f in glob.glob(os.path.join(sys.argv[1], '*.png')):
    im = Image.open(f).convert('RGB')
    if im.width > 1400: im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
    im.save(os.path.join(sys.argv[2], os.path.basename(f)[:-4] + '.webp'), quality=82)
`;
  const r = require('node:child_process').spawnSync('python3', ['-c', py, TMP, OUT], {
    stdio: 'inherit',
  });
  if (r.status !== 0) process.exitCode = 1;
  fs.rmSync(TMP, { recursive: true, force: true });
})();
