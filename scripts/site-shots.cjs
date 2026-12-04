/* eslint-disable */
// `node scripts/site-shots.cjs` — capturas reales del simulador (con los íconos de Data Dragon de verdad) para la web pública
// y para adjuntar al formulario de Riot. Requiere `pnpm dev:mock` corriendo y salida a ddragon.leagueoflegends.com.
//   · apps/site/public/shots/*.webp   → la web (1600 px de ancho, WebP)
//   · docs/riot-screenshots/*.png     → el formulario de Riot (1920×1080 sin escalar)
// Sin rastros del simulador: se saca «MODO MOCK», «[IA simulada]» y el nombre «Simulador», y se pliega el panel de scouting (en el simulador no hay key de Riot).
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const ROOT = path.join(__dirname, '..');
const OUT_SITE = path.join(ROOT, 'apps', 'site', 'public', 'shots');
const OUT_RIOT = path.join(ROOT, 'docs', 'riot-screenshots');
fs.mkdirSync(OUT_SITE, { recursive: true });
fs.mkdirSync(OUT_RIOT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nahizu-shots-'));
const post = async (body) => {
  const res = await fetch(`${SERVER}/api/dev/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${JSON.stringify(body)} → ${res.status}`);
};
const wait = (p, ms) => p.waitForTimeout(ms);
const CLEAN = () => {
  const fix = (s) =>
    s
      .replace(/\s·\sMODO MOCK/g, '')
      .replace(/MODO MOCK/g, '')
      .replace(/\[IA simulada\]\s*/g, '')
      .replace(/\s·\s0\.0\ss\b/g, '')
      .replace(/Simulador#LAS/g, 'Invocador#LAS');
  const walk = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = fix(n.nodeValue || '');
      if (t !== n.nodeValue) n.nodeValue = t;
    }
  };
  new MutationObserver(walk).observe(document, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  document.addEventListener('DOMContentLoaded', walk);
  const style = document.createElement('style');
  style.textContent = 'nextjs-portal{display:none!important}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));
};
// Las rutas de íconos de runas del simulador son inventadas: para las capturas se usan las reales de Data Dragon (por la clave de la runa).
let RUNE_ICONS = {};
async function loadRuneIcons() {
  try {
    const v = (
      await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json()
    )[0];
    const t = await (
      await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/es_MX/runesReforged.json`)
    ).json();
    for (const tree of t) {
      RUNE_ICONS[tree.key] = tree.icon;
      for (const slot of tree.slots) for (const r of slot.runes) RUNE_ICONS[r.key] = r.icon;
    }
  } catch {
    /* sin red: quedan ocultas */
  }
}
const clean = async (page) => {
  await page.addInitScript(CLEAN);
};
const fold = async (page) => {
  const t = page.locator('[data-testid="side-toggle"]');
  if ((await t.count()) && (await t.getAttribute('aria-expanded')) === 'true') await t.click();
};
(async () => {
  await loadRuneIcons();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const p = await ctx.newPage();
  await clean(p);
  await p.goto(WEB);
  const shot = async (name, page = p, clip) => {
    await wait(page, 1600);
    await page.evaluate(async (icons) => {
      for (const i of [...document.images]) {
        const m = /perk-images\/(?:Styles\/)?(?:[\w]+\/)*(?:\d+_)?(\w+)\.png/.exec(i.src);
        if (m && i.complete && !i.naturalWidth && icons[m[1]]) {
          i.src = `https://ddragon.leagueoflegends.com/cdn/img/${icons[m[1]]}`;
          await new Promise((r) => {
            i.onload = i.onerror = r;
            setTimeout(r, 3000);
          });
        }
      }
    }, RUNE_ICONS);
    await page.evaluate(() =>
      Promise.all([...document.images].map((i) => i.decode().catch(() => {}))),
    );
    await page.evaluate(() =>
      [...document.images].forEach((i) => {
        if (i.complete && i.naturalWidth === 0) i.style.visibility = 'hidden';
      }),
    );
    await page.screenshot({ path: path.join(TMP, `${name}.png`), ...(clip ? { clip } : {}) });
    console.log('✓', name);
  };
  const full = { x: 0, y: 0, width: 1920, height: 1080 };
  // 1 · Lobby con el perfil.
  await post({ action: 'load', name: 'samira-champ-select' });
  await post({ action: 'phase', phase: 'Lobby' });
  await shot('1-lobby-perfil', p, { x: 0, y: 0, width: 1920, height: 710 });
  // 2 · Selección de campeones con «Importar todo».
  await post({ action: 'phase', phase: 'ChampSelect' });
  await post({ action: 'csStep', step: 3 });
  await shot('2-seleccion-de-campeones', p, { x: 0, y: 0, width: 1920, height: 870 });
  // 3 · En partida: próximo ítem y camino de build.
  await post({ action: 'load', name: 'samira-sin-saltos' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 900 });
  // HUD Completo con la zona de información abierta (el preset Simple deja la pantalla casi vacía).
  await fetch(`${SERVER}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hudPreset: 'full', hudCustom: {} }),
  });
  await wait(p, 1200);
  await fold(p);
  const dockToggle = p.locator('[data-testid="dock-toggle"]');
  if ((await dockToggle.count()) && (await dockToggle.getAttribute('aria-expanded')) === 'false')
    await dockToggle.click();
  await wait(p, 400);
  await shot('3-en-partida', p, { x: 0, y: 0, width: 1920, height: 940 });
  // 4 · Aumentos de Arena (sin winrate).
  await post({ action: 'load', name: 'arena-aumentos-tier-list' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 300 });
  await wait(p, 600);
  await fold(p);
  await shot('4-aumentos-arena', p, { x: 0, y: 140, width: 1920, height: 400 });
  // 5 · Post-partida.
  await post({ action: 'load', name: 'samira-botas-reconocidas' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 1500 });
  await post({ action: 'phase', phase: 'EndOfGame' });
  await shot('5-post-partida', p, { x: 0, y: 0, width: 1920, height: 960 });
  // 6 · Celular como segundo monitor.
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const q = await phone.newPage();
  await clean(q);
  await q.goto(WEB);
  await post({ action: 'load', name: 'samira-ranuras-meta' });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t: 1500 });
  await shot('6-celular', q);
  await browser.close();

  // PNG → carpeta de Riot; WebP (≤1600 px de ancho) → web. Requiere Pillow (`pip install pillow`).
  const py = `
import glob, os, shutil, sys
from PIL import Image
tmp, site, riot = sys.argv[1:4]
web = {'1-lobby-perfil': 'lobby', '2-seleccion-de-campeones': 'champ-select', '3-en-partida': 'en-partida', '4-aumentos-arena': 'aumentos-arena', '5-post-partida': 'post-partida', '6-celular': 'telefono'}
for f in glob.glob(os.path.join(tmp, '*.png')):
    base = os.path.basename(f)[:-4]
    shutil.copy(f, os.path.join(riot, base + '.png'))
    im = Image.open(f).convert('RGB')
    if im.width > 1400: im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
    im.save(os.path.join(site, web[base] + '.webp'), quality=82)
`;
  const r = require('node:child_process').spawnSync(
    'python3',
    ['-c', py, TMP, OUT_SITE, OUT_RIOT],
    { stdio: 'inherit' },
  );
  if (r.status !== 0) process.exitCode = 1;
  fs.rmSync(TMP, { recursive: true, force: true });
})();
