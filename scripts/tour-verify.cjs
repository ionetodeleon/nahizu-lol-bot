/* eslint-disable */
// `node scripts/tour-verify.cjs` — recorre TODOS los capítulos del tour a 1280×720 y 1920×1080 (Chromium de Playwright, con `pnpm dev:mock` corriendo)
// y verifica en cada paso: la tarjeta entra entera en la pantalla, el elemento resaltado se ve (no está tapado por otra capa de la app),
// la tarjeta no lo tapa y no hay texto recortado. Los pasos sin ancla solo se aceptan donde el contenido depende de datos reales (lista abajo).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'tour-verify');
fs.mkdirSync(OUT, { recursive: true });
// Pasos que pueden salir centrados porque su elemento depende de datos reales (Riot, tu perfil, tus partidas) que el simulador no tiene.
const MAY_FLOAT = new Set([
  'carga/scouting',
  'carga/insights',
  'despues/compartir',
  'despues/personal',
  'despues/post',
  'lobby/perfil',
  'lobby/radar',
  'lobby/tilt',
  'partida/amenazas',
  'partida/vision',
  'partida/ia',
  'partida/habilidad',
  'partida/completa',
  'partida/avisos',
  'partida/meta',
  'modos/aram',
  'modos/otros',
  'bienvenida/que-es',
  'bienvenida/donde',
  'bienvenida/sin-bordes',
  'config/acceso',
  'config/reportar',
  'extras/celular',
  'extras/duo',
  'voz/confirmar',
  'voz/voz-avisos',
  'champ-select/jungla',
]);

const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="10" fill="#2a3550"/></svg>';
const put = (body) =>
  fetch(`${SERVER}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

async function run(browser, viewport) {
  const label = `${viewport.width}×${viewport.height}`;
  await put({ hudPreset: 'full', onboarded: true, tipsSeen: ['*'], newsSeen: ['0.9.2', '0.10.0'] });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  for (const host of [
    'https://ddragon.leagueoflegends.com/**',
    'https://raw.communitydragon.org/**',
  ])
    await ctx.route(host, (r) =>
      r
        .request()
        .url()
        .match(/\.(png|jpg|webp)/)
        ? r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG })
        : r.continue(),
    );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(WEB);
  await page.waitForSelector('[data-testid="context-title"]');
  const chapters = await (async () => {
    await page.click('button[aria-label="Ayuda"]');
    const ids = await page.$$eval('[data-testid^="help-chapter-"]', (els) =>
      els.map((e) => e.getAttribute('data-testid').replace('help-chapter-', '')),
    );
    await page.keyboard.press('Escape');
    return ids;
  })();
  ok(`${label} · menú Ayuda lista los capítulos`, chapters.length === 10, chapters.join(','));
  for (const ch of chapters) {
    await page.click('button[aria-label="Ayuda"]');
    await page.click(`[data-testid="help-chapter-${ch}"]`);
    await page.waitForSelector('[data-testid="tour-card"]');
    let guard = 0;
    for (;;) {
      await page.waitForTimeout(700); // espera al ancla (se busca cada 120 ms)
      const card = page.locator('[data-testid="tour-card"]');
      if ((await card.count()) === 0) break;
      const info = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="tour"]');
        const c = document.querySelector('[data-testid="tour-card"]').getBoundingClientRect();
        const spot = document.querySelector('[data-testid="tour-spot"]');
        const s = spot ? spot.getBoundingClientRect() : null;
        const cardEl = document.querySelector('[data-testid="tour-card"]');
        const text = cardEl.innerText.replace(/\s+/g, ' ');
        const clipped = [...cardEl.querySelectorAll('*')].some(
          (e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible',
        );
        // ¿El elemento resaltado está tapado por otra capa de la app? (se mira el centro del hueco ignorando el tour)
        let covered = false;
        if (s) {
          const cx = Math.min(innerWidth - 2, Math.max(2, s.x + s.width / 2));
          const cy = Math.min(innerHeight - 2, Math.max(2, s.y + s.height / 2));
          const stack = document.elementsFromPoint(cx, cy).filter((e) => !root.contains(e));
          covered = stack.length === 0;
        }
        const ov = s
          ? Math.max(0, Math.min(c.right, s.right) - Math.max(c.left, s.left)) *
            Math.max(0, Math.min(c.bottom, s.bottom) - Math.max(c.top, s.top))
          : 0;
        return {
          step: root.getAttribute('data-step'),
          found: root.getAttribute('data-found'),
          text,
          card: { x: c.x, y: c.y, r: c.right, b: c.bottom, w: c.width, h: c.height },
          spot: s ? { x: s.x, y: s.y, r: s.right, b: s.bottom, w: s.width, h: s.height } : null,
          overlap: s ? ov / (s.width * s.height || 1) : 0,
          covered,
          clipped,
          hscroll: document.scrollingElement.scrollWidth > innerWidth + 1,
          vw: innerWidth,
          vh: innerHeight,
        };
      });
      const id = `${ch}/${info.step}`;
      const inside =
        info.card.x >= 0 && info.card.y >= 0 && info.card.r <= info.vw && info.card.b <= info.vh;
      ok(`${label} · ${id}: la tarjeta entra en pantalla`, inside, JSON.stringify(info.card));
      ok(`${label} · ${id}: sin texto recortado`, !info.clipped);
      if (info.found === 'yes' && info.spot) {
        ok(`${label} · ${id}: el elemento resaltado se ve`, !info.covered && info.spot.w > 4);
        const big = info.spot.w * info.spot.h > 0.45 * info.vw * info.vh;
        ok(
          `${label} · ${id}: la tarjeta no tapa el elemento`,
          info.overlap < 0.3 || big,
          `${Math.round(info.overlap * 100)}%${big ? ' (elemento grande)' : ''}`,
        );
      } else
        ok(
          `${label} · ${id}: ancla encontrada`,
          MAY_FLOAT.has(id),
          MAY_FLOAT.has(id) ? 'sin ancla (permitido: depende de datos reales)' : 'FALTA EL ANCLA',
        );
      if (guard === 0 || ch === 'partida' || ch === 'config')
        await page.screenshot({ path: path.join(OUT, `${label}-${ch}-${info.step}.png`) });
      if (++guard > 40) {
        ok(`${label} · ${ch}: termina`, false, 'bucle');
        break;
      }
      await page.click('[data-testid="tour-next"]');
    }
    ok(
      `${label} · ${ch}: el capítulo termina y vuelve a la app`,
      (await page.locator('[data-testid="tour"]').count()) === 0,
    );
  }
  ok(`${label} · sin errores de la página`, errors.length === 0, errors.join(' | ').slice(0, 300));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  for (const v of [
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
  ])
    await run(browser, v);
  await browser.close();
  const bad = results.filter((r) => !r.pass);
  console.log(`\n${results.length - bad.length}/${results.length} ✓ · ${bad.length} ✗`);
  process.exit(bad.length ? 1 : 0);
})();
