/**
 * Arma las comparaciones lado a lado «nuestro vs U.GG» en `docs/redesign-shots/ugg/comparacion/`.
 * - Nuestras capturas salen del simulador (`pnpm dev:mock`) y se guardan como `nuestro-<pantalla>.png`.
 * - Las de U.GG las ponés vos como `ugg-<pantalla>.png` (la app NO las descarga: no se consulta ni se scrapea U.GG).
 * - Si existen las dos, se genera `comparacion-<pantalla>.png` (U.GG a la izquierda, la nuestra a la derecha).
 * Pantallas: `ficha` (build del campeón), `tierlist`, `perfil`. Uso: `node scripts/ugg-compare.cjs`.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, '..', 'docs', 'redesign-shots', 'ugg', 'comparacion');
const T = (p, id) => p.locator(`[data-testid="${id}"]`);
const post = (b) =>
  fetch('http://localhost:4000/api/dev/control', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(b),
  });

async function ours(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage();
  await post({ action: 'load', name: 'samira-champ-select' });
  await post({ action: 'phase', phase: 'Lobby' });
  await p.goto('http://localhost:3000');
  await p.getByRole('button', { name: 'Ahora no' }).click({ timeout: 1500 }).catch(() => {});
  await T(p, 'tab-champions').click({ force: true });
  await p.waitForSelector('[data-testid="exp-table"]');
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(DIR, 'nuestro-tierlist.png') });
  await p.locator('[data-testid="exp-champ"]').filter({ hasText: 'Samira' }).first().click();
  await p.waitForSelector('[data-testid="skill-path"]');
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(DIR, 'nuestro-ficha.png'), fullPage: true });
  await p.goto('http://localhost:3000');
  await p.waitForSelector('[data-testid="profile"]');
  await p.locator('[data-testid="history-row"] button').first().click();
  await p.waitForSelector('[data-testid="match-player"]');
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(DIR, 'nuestro-perfil.png'), fullPage: true });
  await ctx.close();
}

async function side(browser, name) {
  const a = path.join(DIR, `ugg-${name}.png`);
  const b = path.join(DIR, `nuestro-${name}.png`);
  if (!fs.existsSync(a) || !fs.existsSync(b)) return false;
  const uri = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
  const p = await browser.newPage({ viewport: { width: 2000, height: 1000 } });
  await p.setContent(
    `<body style="margin:0;background:#0b0e14;color:#e6e6e6;font:600 18px system-ui"><div style="display:flex;gap:16px;padding:16px;align-items:flex-start">
      <figure style="margin:0;flex:1"><figcaption style="padding:6px 0">U.GG</figcaption><img src="${uri(a)}" style="width:100%"></figure>
      <figure style="margin:0;flex:1"><figcaption style="padding:6px 0">Nahizu Sensei</figcaption><img src="${uri(b)}" style="width:100%"></figure></div></body>`,
  );
  await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(DIR, `comparacion-${name}.png`), fullPage: true });
  await p.close();
  return true;
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const browser = await chromium.launch();
  await ours(browser);
  const made = [];
  for (const n of ['ficha', 'tierlist', 'perfil']) if (await side(browser, n)) made.push(n);
  await browser.close();
  console.log(
    `Nuestras capturas listas. Comparaciones armadas: ${made.length ? made.join(', ') : 'ninguna (faltan los ugg-*.png)'}`,
  );
})();
