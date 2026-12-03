/* eslint-disable */
// `node scripts/ux-audit.cjs [antes|despues]` — capturas de cada pantalla en 4 tamaños + chequeos de UX (consola, scroll, área de click, cursor, teclado).
// Requiere `pnpm dev:mock` corriendo. Escribe en docs/ux-audit/<fase>/ y un REPORT.md.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const PHASE = process.argv[2] || 'despues';
const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'ux-audit', PHASE);
fs.mkdirSync(OUT, { recursive: true });
const SIZES = [
  ['1280x720', 1280, 720],
  ['1920x1080', 1920, 1080],
  ['2560x1440', 2560, 1440],
  ['390x844', 390, 844],
];
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="10" fill="#2a3550"/></svg>';
const post = async (body) => {
  const res = await fetch(`${SERVER}/api/dev/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${JSON.stringify(body)} → ${res.status}`);
};
const findings = [];
const note = (screen, size, kind, detail) => findings.push({ screen, size, kind, detail });

async function checks(page, screen, size, mobile) {
  const r = await page.evaluate((mobile) => {
    const el = document.scrollingElement;
    const min = mobile ? 44 : 32;
    const small = [];
    const noPointer = [];
    const noLabel = [];
    const vis = (e) => {
      const b = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const sel =
      'button, a[href], [role=button], summary, select, input:not([type=hidden]), textarea, [role=tab]';
    for (const e of document.querySelectorAll(sel)) {
      if (!vis(e)) continue;
      const b = e.getBoundingClientRect();
      const name = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || '')
        .trim()
        .slice(0, 30);
      if (b.width < min - 0.5 || b.height < min - 0.5)
        small.push(
          `${e.tagName.toLowerCase()}[${name}] ${Math.round(b.width)}x${Math.round(b.height)}`,
        );
      const cs = getComputedStyle(e);
      const isText = e.matches(
        'input[type=text],input[type=password],input[type=search],input:not([type]),textarea',
      );
      if (!isText && !e.disabled && cs.cursor !== 'pointer')
        noPointer.push(`${e.tagName.toLowerCase()}[${name}]`);
      if (!name && !e.labels?.length) noLabel.push(e.tagName.toLowerCase());
    }
    const ellipsis = [...document.querySelectorAll('*')]
      .filter((e) => {
        const cs = getComputedStyle(e);
        return (
          cs.textOverflow === 'ellipsis' &&
          e.scrollWidth > e.clientWidth + 1 &&
          !e.title &&
          !e.dataset.tip &&
          !e.closest('[title],[data-tip]')
        );
      })
      .map((e) => e.textContent.trim().slice(0, 30));
    return { sw: el.scrollWidth, cw: el.clientWidth, small, noPointer, noLabel, ellipsis };
  }, mobile);
  if (r.sw > r.cw + 1) note(screen, size, 'scroll-x', `${r.sw}>${r.cw}`);
  if (r.small.length)
    note(
      screen,
      size,
      'click<min',
      r.small.slice(0, 8).join('; ') + (r.small.length > 8 ? ` (+${r.small.length - 8})` : ''),
    );
  if (r.noPointer.length)
    note(screen, size, 'sin-cursor-pointer', [...new Set(r.noPointer)].slice(0, 8).join('; '));
  if (r.noLabel.length) note(screen, size, 'sin-nombre', r.noLabel.length + ' controles');
  if (r.ellipsis.length)
    note(screen, size, 'ellipsis-sin-tooltip', r.ellipsis.slice(0, 5).join('; '));
}

const SCREENS = [
  {
    id: '01-cliente-cerrado',
    setup: async () => {},
    prep: async (page) => {
      await page.route('**/api/state*', (r) => r.continue());
    },
    skip: true,
  },
  { id: '02-lobby-perfil', phase: 'Lobby' },
  { id: '03-champ-select', phase: 'ChampSelect', scenario: 'samira-champ-select' },
  { id: '04-en-partida', phase: 'InProgress', scenario: 'samira-sin-saltos', t: 900 },
  { id: '05-fin-de-partida', phase: 'EndOfGame', scenario: 'samira-sin-saltos', t: 900 },
  {
    id: '06-configuracion',
    phase: 'InProgress',
    scenario: 'samira-sin-saltos',
    t: 900,
    open: 'Configuración',
  },
  {
    id: '07-acerca-de',
    phase: 'InProgress',
    scenario: 'samira-sin-saltos',
    t: 900,
    open: 'Acerca de',
  },
  {
    id: '08-bienvenida',
    access: {
      mode: 'proxy',
      signedIn: false,
      name: null,
      proxyUrl: 'https://x.test',
      appVersion: '0.3.1',
    },
  },
  {
    id: '09-actualizar',
    access: {
      mode: 'proxy',
      signedIn: true,
      name: 'Test',
      proxyUrl: 'https://x.test',
      appVersion: '0.3.0',
      minVersion: '9.9.9',
      blocked: true,
    },
  },
  { id: '10-dev', path: '/dev' },
];

(async () => {
  const browser = await chromium.launch();
  const consoleErrors = [];
  for (const [sizeName, width, height] of SIZES) {
    for (const s of SCREENS) {
      if (s.skip) continue;
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      await ctx.route('https://ddragon.leagueoflegends.com/**', (r) =>
        r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }),
      );
      const page = await ctx.newPage();
      page.on(
        'console',
        (m) =>
          m.type() === 'error' &&
          consoleErrors.push(`${s.id}@${sizeName}: ${m.text().slice(0, 160)}`),
      );
      page.on('pageerror', (e) =>
        consoleErrors.push(`${s.id}@${sizeName}: ${String(e).slice(0, 160)}`),
      );
      if (s.access)
        await page.route('**/api/access', (r) =>
          r.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(s.access),
          }),
        );
      if (s.scenario) await post({ action: 'load', name: s.scenario });
      if (s.phase) await post({ action: 'phase', phase: s.phase });
      if (s.t) await post({ action: 'advance', t: s.t });
      await page.goto(WEB + (s.path || ''));
      await page.waitForTimeout(1500);
      if (s.open) {
        await page.getByRole('button', { name: s.open }).click();
        await page.waitForTimeout(400);
      }
      await page.screenshot({ path: path.join(OUT, `${s.id}-${sizeName}.png`) });
      await checks(page, s.id, sizeName, width < 600);
      await ctx.close();
    }
  }
  // Teclado: Tab recorre todo, Esc cierra el diálogo, el foco es visible.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('https://ddragon.leagueoflegends.com/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }),
  );
  const page = await ctx.newPage();
  page.on(
    'console',
    (m) => m.type() === 'error' && consoleErrors.push(`teclado: ${m.text().slice(0, 160)}`),
  );
  await post({ action: 'load', name: 'samira-sin-saltos' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 900 });
  await page.goto(WEB);
  await page.waitForTimeout(1500);
  let noRing = 0,
    stops = 0;
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      const ring =
        (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
      return {
        ring,
        name: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 20),
      };
    });
    if (r) {
      stops++;
      if (!r.ring) {
        noRing++;
        note('teclado', '1280x720', 'sin-foco-visible', r.name);
      }
    }
  }
  console.log(`teclado: ${stops} paradas, ${noRing} sin foco visible`);
  await page.getByRole('button', { name: 'Configuración' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const opened = await page.locator('[role=dialog]').count();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const closed = (await page.locator('[role=dialog]').count()) === 0;
  const focusBack = await page.evaluate(
    () => document.activeElement?.getAttribute('aria-label') || '',
  );
  console.log(
    `diálogo: abre con Enter=${opened === 1}, cierra con Esc=${closed}, foco vuelve a="${focusBack}"`,
  );
  if (!(opened === 1 && closed)) note('teclado', '1280x720', 'dialogo', 'Enter/Esc no abre/cierra');
  if (focusBack !== 'Configuración')
    note('teclado', '1280x720', 'foco-al-cerrar', `el foco quedó en "${focusBack}"`);
  await browser.close();

  const lines = [
    `# Auditoría UX (${PHASE})`,
    '',
    `Consola: ${consoleErrors.length} errores`,
    ...consoleErrors.map((e) => `- ${e}`),
    '',
    '## Hallazgos',
    '',
  ];
  const by = {};
  for (const f of findings) (by[`${f.screen} · ${f.kind}`] ??= []).push(`${f.size}: ${f.detail}`);
  for (const [k, v] of Object.entries(by))
    lines.push(`- **${k}** — ${[...new Set(v)].slice(0, 4).join(' | ')}`);
  fs.writeFileSync(path.join(OUT, 'REPORT.md'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
})();
