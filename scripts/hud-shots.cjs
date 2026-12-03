/* eslint-disable */
// `node scripts/hud-shots.cjs <url> <prefijo> [salida]` — capturas del HUD de partida (todo activo) en 1920×1080, 1366×768 y 1280×720.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const [url, prefix, out = 'docs/hud-before-after'] = process.argv.slice(2);
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="10" fill="#2a3550"/></svg>';
const post = (b) =>
  fetch('http://localhost:4000/api/dev/control', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(b),
  });
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  await fetch('http://localhost:4000/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ powerWindows: true }),
  });
  for (const vp of [
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
    { width: 1280, height: 720 },
  ]) {
    const ctx = await b.newContext({ viewport: vp });
    for (const h of [
      'https://ddragon.leagueoflegends.com/**',
      'https://raw.communitydragon.org/**',
    ])
      await ctx.route(h, (r) =>
        r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }),
      );
    const page = await ctx.newPage();
    await post({ action: 'load', name: 'objetivos-e-inhibidores' });
    await post({ action: 'phase', phase: 'InProgress' });
    await post({ action: 'advance', t: 1700 });
    await page.goto(url);
    await page.waitForSelector('[data-testid=hud]');
    await page.waitForTimeout(1800);
    const m = await page.evaluate(() => {
      const h = document.querySelector('[data-testid=hud]');
      return [h.scrollHeight, h.clientHeight];
    });
    console.log(prefix, vp.width, 'HUD', m.join('/'));
    await page.screenshot({ path: path.join(out, `${prefix}-${vp.width}x${vp.height}.png`) });
    await ctx.close();
  }
  await fetch('http://localhost:4000/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ powerWindows: false }),
  });
  await b.close();
})();
