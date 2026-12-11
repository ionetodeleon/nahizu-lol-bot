/**
 * QA visual del pulido estilo U.GG (v0.11.0): capturas de cada pantalla a 1280×720, 1920×1080, 2560×1440 y 390×844 en
 * `docs/redesign-shots/ugg/`, y verificación de 0 imágenes rotas, 0 ids sueltos («#123», «Campeón 123») y 0 errores de consola.
 * Requiere el simulador (`pnpm dev:mock`). Uso: `node scripts/ugg-qa.cjs`.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const OUT = path.join(__dirname, '..', 'docs', 'redesign-shots', 'ugg');
fs.mkdirSync(OUT, { recursive: true });
const SIZES = [
  [1280, 720],
  [1920, 1080],
  [2560, 1440],
  [390, 844],
];
const post = (b) =>
  fetch('http://localhost:4000/api/dev/control', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(b),
  });
const T = (p, id) => p.locator(`[data-testid="${id}"]`);

/** Baja por toda la página (y por el contenedor con scroll) para que las imágenes diferidas se carguen. */
async function scrollAll(p) {
  await p.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const targets = [
      document.scrollingElement,
      ...[...document.querySelectorAll('*')].filter(
        (e) =>
          e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY),
      ),
    ];
    for (const el of targets) {
      for (let y = 0; y < el.scrollHeight; y += 350) {
        el.scrollTo(0, y);
        await wait(40);
      }
      el.scrollTo(0, 0);
    }
  });
}

async function bad(p) {
  // Reintenta: una imagen puede estar todavía en camino.
  let broken = [];
  for (let i = 0; i < 6; i++) {
    broken = await p.evaluate(() =>
      [...document.images]
        // Las ocultas con display:none (p. ej. los ítems del historial en el teléfono) no se descargan (carga diferida): no cuentan.
        .filter((im) => im.getClientRects().length > 0 && (!im.complete || im.naturalWidth === 0))
        .map((im) => im.src.slice(-70)),
    );
    if (broken.length === 0) break;
    await p.waitForTimeout(700);
  }
  const text = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const ids = text.match(/Campe[oó]n \d+|(^|\s)#\d{2,}\b/g) ?? [];
  const fallback = await p
    .locator('[data-fallback="true"], [data-img-fallback]')
    .count()
    .catch(() => 0);
  return { broken, ids, fallback };
}

const SCREENS = {
  tierlist: async (p) => {
    await post({ action: 'phase', phase: 'Lobby' });
    await p.goto('http://localhost:3000');
    await p.waitForTimeout(1500);
    await p
      .getByRole('button', { name: 'Ahora no' })
      .click({ timeout: 1500 })
      .catch(() => {});
    await T(p, 'tab-champions').click({ force: true });
    await p.waitForSelector('[data-testid="exp-table"], [data-testid="exp-grid"]');
  },
  ficha: async (p) => {
    await SCREENS.tierlist(p);
    await p.locator('[data-testid="exp-champ"]').first().click();
    await p.waitForSelector('[data-testid="skill-path"]');
  },
  champselect: async (p) => {
    await post({ action: 'load', name: 'samira-champ-select' });
    await post({ action: 'phase', phase: 'ChampSelect' });
    await post({ action: 'csStep', step: 3 });
    await p.goto('http://localhost:3000');
    await p.waitForTimeout(1500);
    await p
      .getByRole('tab', { name: /Equipamiento/ })
      .click()
      .catch(() => {});
    await p.waitForTimeout(800);
  },
  perfil: async (p) => {
    await post({ action: 'phase', phase: 'Lobby' });
    await p.goto('http://localhost:3000');
    await p.waitForSelector('[data-testid="profile"]');
    await p.locator('[data-testid="history-row"] button').first().click();
    await p.waitForSelector('[data-testid="match-player"]');
  },
  perfil_otro: async (p) => {
    await post({ action: 'phase', phase: 'Lobby' });
    await p.goto('http://localhost:3000');
    await p.waitForSelector('[data-testid="profile"]');
    await T(p, 'global-search').fill('Hide on bush#KR1');
    await T(p, 'search-player').locator('button').click();
    await p.waitForSelector('[data-testid="profile-rank"]');
    await p.locator('[data-testid="history-row"] button').first().click();
    await p.waitForSelector('[data-testid="match-player"]');
  },
  enjuego: async (p) => {
    await post({ action: 'load', name: 'samira-ranuras-meta' });
    await post({ action: 'phase', phase: 'InProgress' });
    await p.goto('http://localhost:3000');
    await p.waitForTimeout(2500);
  },
};

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  for (const [name, setup] of Object.entries(SCREENS)) {
    for (const [w, h] of SIZES) {
      const ctx = await browser.newContext({
        viewport: { width: w, height: h },
        deviceScaleFactor: 1,
      });
      const p = await ctx.newPage();
      const errors = [];
      p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 120)));
      p.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));
      try {
        await setup(p);
        await p.waitForTimeout(800);
        await scrollAll(p);
        const r = await bad(p);
        if (r.broken.length || r.ids.length || errors.length)
          problems.push({
            name,
            size: `${w}x${h}`,
            broken: r.broken.slice(0, 4),
            ids: r.ids.slice(0, 3),
            errors: errors.slice(0, 2),
          });
        await p.screenshot({ path: path.join(OUT, `qa-${name}-${w}x${h}.png`) });
      } catch (e) {
        problems.push({ name, size: `${w}x${h}`, error: String(e).slice(0, 160) });
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(
    problems.length
      ? JSON.stringify(problems, null, 1)
      : `QA OK: ${Object.keys(SCREENS).length * SIZES.length} capturas, 0 imágenes rotas, 0 ids sueltos, 0 errores de consola`,
  );
  process.exit(problems.length ? 1 : 0);
})();
