/* eslint-disable */
// `node scripts/hud-fit.cjs` — el HUD de partida no puede desplazarse a 1920×1080, 1366×768 ni 1280×720, con TODO activo a la vez
// (ventanas y picos de poder, objetivos e inhibidores, jungla, matchup, voz, dúo, aumentos) y con cada pestaña del dock abierta.
// Requiere `pnpm dev:mock` corriendo. Sale con código 1 si algún caso desborda. Con `HUD_SHOTS=dir` guarda una captura por caso.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const SERVER = process.env.SERVER_URL || 'http://localhost:4000';
const WEB = process.env.WEB_URL || 'http://localhost:3000';
const SHOTS = process.env.HUD_SHOTS;
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="10" fill="#2a3550"/></svg>';
const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
];
const CASES = [
  { scenario: 'samira-sin-saltos', t: 420 },
  { scenario: 'samira-sin-saltos', t: 1500 },
  { scenario: 'pyke-atrasado-vs-adelantado', t: 900 },
  { scenario: 'objetivos-e-inhibidores', t: 1700 },
  { scenario: 'arena-aumentos-tier-list', t: 300 },
  { scenario: 'caos-aumentos-ofrecidos', t: 300 },
  { scenario: 'eventos-sin-ruido', t: 700 },
];
// Cada preset tiene que entrar sin scroll (simple, completo y un personalizado con el orden invertido y todo activo).
const PRESETS = (process.env.HUD_PRESETS || 'simple,full,custom').split(',').filter(Boolean);
const REVERSED = [
  'power',
  'enemies',
  'voz',
  'matchup',
  'jungla',
  'picos',
  'duo',
  'build',
  'avisos',
  'aug',
];
const CUSTOM = Object.fromEntries(
  ['rift', 'aram', 'arena'].map((m) => [`${m}:game`, { hidden: [], order: REVERSED }]),
);

const post = async (body) => {
  const res = await fetch(`${SERVER}/api/dev/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${JSON.stringify(body)} → ${res.status}`);
};
const put = (patch) =>
  fetch(`${SERVER}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });

(async () => {
  const browser = await chromium.launch();
  await put({ powerWindows: true, onboarded: true, hudPreset: 'full' });
  const failures = [];
  let checked = 0;
  for (const viewport of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    for (const host of [
      'https://ddragon.leagueoflegends.com/**',
      'https://raw.communitydragon.org/**',
    ])
      await ctx.route(host, (r) =>
        r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }),
      );
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try {
        localStorage.setItem('nahizu:hudDock', JSON.stringify({ open: true }));
        localStorage.setItem('nahizu:sidePanelPref', 'true');
      } catch {}
    });
    await page.goto(WEB);
    for (const preset of PRESETS.length ? PRESETS : ['']) {
      if (preset)
        await put({ hudPreset: preset, ...(preset === 'custom' ? { hudCustom: CUSTOM } : {}) });
      for (const c of CASES) {
        await post({ action: 'load', name: c.scenario });
        await post({ action: 'phase', phase: 'InProgress' });
        await post({ action: 'advance', t: c.t });
        await page.waitForSelector('[data-testid="hud"]', { timeout: 15000 });
        await page.waitForTimeout(900);
        const tabs = await page.$$eval('[data-testid^="dock-tab-"]', (els) =>
          els.map((e) => e.getAttribute('data-testid').replace('dock-tab-', '')),
        );
        for (const tab of tabs.length ? tabs : [null]) {
          if (tab) await page.$eval(`[data-testid="dock-tab-${tab}"]`, (e) => e.click()); // (el indicador de Next en desarrollo tapa el costado)
          await page.waitForTimeout(150);
          const m = await page.evaluate(() => {
            const hud = document.querySelector('[data-testid="hud"]');
            const doc = document.scrollingElement;
            return {
              hudScroll: hud.scrollHeight,
              hudClient: hud.clientHeight,
              docScroll: doc.scrollHeight,
              docClient: doc.clientHeight,
              inner: window.innerHeight,
            };
          });
          const name = `${viewport.width}×${viewport.height} · ${preset || 'predeterminado'} · ${c.scenario}@${c.t} · pestaña ${tab ?? '—'}`;
          const pass = m.hudScroll <= m.hudClient + 1 && m.docScroll <= m.docClient + 1;
          checked++;
          console.log(
            `${pass ? '✓' : '✗'} ${name} — HUD ${m.hudScroll}/${m.hudClient} · página ${m.docScroll}/${m.docClient}`,
          );
          if (!pass) failures.push(name);
          if (SHOTS && tab === (tabs[0] ?? null)) {
            fs.mkdirSync(SHOTS, { recursive: true });
            await page.screenshot({
              path: path.join(
                SHOTS,
                `${viewport.width}x${viewport.height}-${preset || 'base'}-${c.scenario}-${c.t}.png`,
              ),
            });
          }
        }
      }
    }
    await ctx.close();
  }
  await put({ powerWindows: false, hudPreset: 'full', hudCustom: {} });
  await browser.close();
  console.log(`\n${checked - failures.length}/${checked} casos sin scroll`);
  if (failures.length) {
    console.log(`✗ Desbordan: ${failures.length}`);
    process.exit(1);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
