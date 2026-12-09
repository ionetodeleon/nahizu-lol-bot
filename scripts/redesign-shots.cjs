/* eslint-disable */
// `node scripts/redesign-shots.cjs <carpeta> [anchos...]` — capturas de cada pantalla y fase (antes/después del rediseño) en docs/redesign-shots/<carpeta>/.
// Requiere `pnpm dev:mock` corriendo. Tamaños por defecto: 1280×720 y 1920×1080 (el resto: 1366x768 2560x1440 390x844).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const dir = process.argv[2] || 'despues';
const OUT = path.join(process.env.ROOT_DIR || path.join(__dirname, '..'), 'docs', 'redesign-shots', dir);
fs.mkdirSync(OUT, { recursive: true });
const SIZES = (process.argv.slice(3).length ? process.argv.slice(3) : ['1280x720', '1920x1080']).map((s) => s.split('x').map(Number));
const post = (body) =>
  fetch(`${SERVER}/api/dev/control`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const put = (patch) =>
  fetch(`${SERVER}/api/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
const SCREENS = [
  ['lobby', { load: 'samira-champ-select', phase: 'Lobby' }],
  ['champ-select', { load: 'samira-champ-select', phase: 'ChampSelect', step: 3 }],
  ['partida-simple', { load: 'samira-sin-saltos', phase: 'InProgress', t: 900, preset: 'simple' }],
  ['partida-completo', { load: 'samira-sin-saltos', phase: 'InProgress', t: 900, preset: 'full' }],
  ['partida-arena', { load: 'arena-aumentos-tier-list', phase: 'InProgress', t: 300, preset: 'full' }],
  ['fin-de-partida', { load: 'samira-sin-saltos', phase: 'EndOfGame', t: 900, preset: 'full' }],
];
(async () => {
  const browser = await chromium.launch();
  await put({ onboarded: true, tipsSeen: ['*'], newsSeen: ['0.9.2', '0.9.7', '0.10.0'] });
  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try {
        localStorage.setItem('nahizu:hudDock', JSON.stringify({ open: true }));
      } catch {}
    });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await page.goto(WEB);
    for (const [name, s] of SCREENS) {
      if (s.preset) await put({ hudPreset: s.preset, hudCustom: {} });
      await post({ action: 'load', name: s.load });
      await post({ action: 'phase', phase: s.phase === 'EndOfGame' ? 'InProgress' : s.phase });
      if (s.t) await post({ action: 'advance', t: s.t });
      if (s.step) await post({ action: 'csStep', step: s.step });
      if (s.phase === 'EndOfGame') await post({ action: 'phase', phase: 'EndOfGame' });
      await page.waitForTimeout(1800);
      await page.screenshot({ path: path.join(OUT, `${w}x${h}-${name}.png`) });
      const q = await page.evaluate(() => ({
        broken: [...document.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0 && i.src.startsWith('http')).length,
        fallback: [...document.querySelectorAll('[data-img-fallback]')].filter((e) => !(e.getAttribute('aria-label') || '').includes('(simulado)')).length,
        hscroll: document.scrollingElement.scrollWidth > document.scrollingElement.clientWidth + 1,
      }));
      console.log(q.broken || q.hscroll ? '✗' : q.fallback ? '~' : '✓', `${w}x${h}-${name}`, q.broken ? `rotas ${q.broken}` : '', q.fallback ? `reemplazo ${q.fallback} (íconos que el simulador no trae)` : '', q.hscroll ? 'scroll horizontal' : '');
    }
    console.log(errs.length ? '✗' : '✓', `${w}x${h} errores de consola: ${errs.length}`, errs.slice(0, 3).join(' | ').slice(0, 300));
    await ctx.close();
  }
  await put({ hudPreset: 'full', hudCustom: {} });
  await browser.close();
})();
