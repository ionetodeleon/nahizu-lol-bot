/* eslint-disable */
// `node scripts/updates-verify.cjs` — verifica en el navegador (con `pnpm dev:mock` corriendo) los avisos de actualización y la pantalla bloqueante.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'sim-verify');
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const post = (body) =>
  fetch(`${SERVER}/api/dev/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="10" fill="#2a3550"/></svg>';
const NOTES =
  '## Novedades\n- Avisos de actualización con «Actualizar ahora» y «Más tarde».\n- Versión mínima obligatoria.\n- Se revisa cada 2 horas.\n- Una cuarta línea que no se tiene que ver.\n\n---\nInstalador para Windows\nSi ya tenías la app instalada, te avisa sola.';

async function open(browser, viewport, { fake = true, access = null } = {}) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route('https://ddragon.leagueoflegends.com/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }),
  );
  if (access) await ctx.route('**/api/access', (r) => r.fulfill({ json: access }));
  if (fake)
    await ctx.addInitScript((notes) => {
      window.__NAHIZU_FAKE_UPDATE__ = { version: '9.9.9', notes };
    }, NOTES);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, page, errors };
}
const log = (page) => page.evaluate(() => window.__NAHIZU_UPDATE_LOG__ ?? []);
const T = (page, id) => page.locator(`[data-testid="${id}"]`).first();

(async () => {
  const browser = await chromium.launch();

  // 1 · Aviso al abrir (en el lobby)
  await post({ action: 'load', name: 'samira-ranuras-meta' });
  await post({ action: 'phase', phase: 'Lobby' });
  let { ctx, page, errors } = await open(browser, { width: 1920, height: 1080 });
  await page.goto(WEB);
  await T(page, 'update-prompt').waitFor({ timeout: 8000 });
  const notes = await T(page, 'update-notes').locator('li').allInnerTexts();
  ok(
    '1 · Aviso visible al abrir, con la versión nueva',
    /9\.9\.9/.test(await T(page, 'update-prompt').innerText()),
    '',
  );
  ok(
    '1 · Novedades en 3 líneas como máximo, sin el pie del release',
    notes.length === 3 &&
      !notes.join(' ').includes('cuarta') &&
      !notes.join(' ').includes('Instalador'),
    notes.join(' | '),
  );
  ok(
    '1 · Botones "Actualizar ahora" y "Más tarde"',
    (await T(page, 'update-now').count()) === 1 && (await T(page, 'update-later').count()) === 1,
    '',
  );
  await page.screenshot({ path: path.join(OUT, '14-aviso-actualizacion.png') });

  // 2 · Más tarde → se instala al cerrar
  await T(page, 'update-later').click();
  await page.waitForTimeout(400);
  ok('2 · "Más tarde" cierra el aviso', (await T(page, 'update-prompt').count()) === 0, '');
  ok(
    '2 · "Más tarde" pide instalar al cerrar la app',
    (await log(page)).includes('install-on-exit'),
    (await log(page)).join(','),
  );
  const topBtn = page.getByRole('button', { name: /Actualización 9\.9\.9/ });
  ok(
    '2 · El botón de la barra superior sigue ahí para volver a abrirlo',
    (await topBtn.count()) === 1,
    '',
  );
  await topBtn.click();
  ok('2 · Reabrir muestra el aviso otra vez', (await T(page, 'update-prompt').count()) === 1, '');

  // 3 · Actualizar ahora → progreso
  await T(page, 'update-now').click();
  await T(page, 'update-progress').waitFor({ timeout: 3000 });
  ok(
    '3 · "Actualizar ahora" muestra el progreso',
    /Descargando|Instalando/.test(await T(page, 'update-progress').innerText()),
    '',
  );
  await page.waitForTimeout(900);
  ok(
    '3 · Se llamó a la instalación',
    (await log(page)).includes('install'),
    (await log(page)).join(','),
  );
  ok('1-3 · Sin errores de consola', errors.length === 0, errors.slice(0, 2).join(' | '));
  await ctx.close();

  // 4 · Nunca en medio de una partida
  await post({ action: 'load', name: 'samira-ranuras-meta' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 1500 });
  ({ ctx, page, errors } = await open(browser, { width: 1920, height: 1080 }));
  await page.goto(WEB);
  await page.waitForTimeout(3500);
  ok(
    '4 · En medio de una partida NO aparece el aviso',
    (await T(page, 'update-prompt').count()) === 0,
    '',
  );
  ok(
    '4 · En medio de una partida ni siquiera se revisa',
    !(await page.getByRole('button', { name: /Actualización/ }).count()),
    '',
  );
  await post({ action: 'phase', phase: 'EndOfGame' });
  await T(page, 'update-prompt')
    .waitFor({ timeout: 8000 })
    .then(() => ok('4 · Al terminar la partida avisa', true, ''))
    .catch(() => ok('4 · Al terminar la partida avisa', false, 'no apareció'));
  await post({ action: 'phase', phase: 'Lobby' });
  await ctx.close();

  // 5 · Versión mínima: pantalla bloqueante con un solo botón
  const blocked = {
    mode: 'proxy',
    signedIn: true,
    name: 'Juan',
    proxyUrl: 'https://x',
    appVersion: '0.3.0',
    minVersion: '0.3.1',
    blocked: true,
  };
  for (const [name, vp] of [
    ['desktop', { width: 1920, height: 1080 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    ({ ctx, page, errors } = await open(browser, vp, { fake: true, access: blocked }));
    await page.goto(WEB);
    await T(page, 'upgrade-required').waitFor({ timeout: 8000 });
    const text = await T(page, 'upgrade-required').innerText();
    ok(
      `5 · ${name}: "Actualizá para seguir usando Nahizu Sensei"`,
      text.includes('Actualizá para seguir usando Nahizu Sensei'),
      text.replace(/\n+/g, ' | '),
    );
    ok(
      `5 · ${name}: un solo botón`,
      (await T(page, 'upgrade-required').locator('button').count()) === 1,
      '',
    );
    ok(
      `5 · ${name}: bloquea (no hay barra superior ni app)`,
      (await page.locator('header').count()) === 0 &&
        (await T(page, 'update-prompt').count()) === 0,
      '',
    );
    const m = await page.evaluate(() => ({
      sw: document.scrollingElement.scrollWidth,
      cw: document.scrollingElement.clientWidth,
    }));
    ok(`5 · ${name}: sin scroll horizontal`, m.sw <= m.cw + 1, `${m.sw}/${m.cw}`);
    await page.screenshot({ path: path.join(OUT, `15-actualizacion-obligatoria-${name}.png`) });
    if (name === 'desktop') {
      await T(page, 'upgrade-button').click();
      await page.waitForTimeout(900);
      ok(
        '5 · El botón lanza la instalación',
        (await log(page)).includes('install'),
        (await log(page)).join(','),
      );
    }
    ok(`5 · ${name}: sin errores de consola`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }

  // 6 · Sin versión mínima (o app al día) nada se bloquea
  ({ ctx, page } = await open(
    browser,
    { width: 1920, height: 1080 },
    { fake: false, access: { ...blocked, blocked: false, appVersion: '0.3.1' } },
  ));
  await page.goto(WEB);
  await page.waitForTimeout(1500);
  ok('6 · App al día: no se bloquea', (await T(page, 'upgrade-required').count()) === 0, '');
  await ctx.close();
  await browser.close();

  const failed = results.filter((r) => !r.pass);
  const md = [
    '',
    '## Actualizaciones',
    '',
    `**${results.length - failed.length}/${results.length} comprobaciones OK**`,
    '',
    '| | Comprobación | Detalle |',
    '|---|---|---|',
    ...results.map(
      (r) =>
        `| ${r.pass ? '✅' : '❌'} | ${r.name} | ${String(r.detail).replace(/\|/g, '/').slice(0, 140)} |`,
    ),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'REPORT-actualizaciones.md'), md);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
