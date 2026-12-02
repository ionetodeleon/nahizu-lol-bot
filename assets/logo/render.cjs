// Rasteriza los SVG con Chromium (el mismo que trae Playwright): PNG a cada tamaño, .ico y .icns.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const dir = __dirname;
const root = path.resolve(dir, '..', '..');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

async function png(page, svg, size, file) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const A = read('icon-a.svg');
  const B = read('icon-b.svg');
  const pick = (s) => (s <= 32 ? B : A); // 16 y 32 px usan la variante B
  const out = path.join(root, 'apps', 'desktop', 'src-tauri', 'icons');
  const prev = path.join(dir, 'png');
  fs.mkdirSync(prev, { recursive: true });
  const jobs = [
    ['32x32.png', 32], ['128x128.png', 128], ['128x128@2x.png', 256], ['256x256.png', 256], ['512x512.png', 512],
    ['1024x1024.png', 1024], ['icon.png', 512], ['64x64.png', 64],
    ['Square30x30Logo.png', 30], ['Square44x44Logo.png', 44], ['Square71x71Logo.png', 71], ['Square89x89Logo.png', 89],
    ['Square107x107Logo.png', 107], ['Square142x142Logo.png', 142], ['Square150x150Logo.png', 150],
    ['Square284x284Logo.png', 284], ['Square310x310Logo.png', 310], ['StoreLogo.png', 50],
  ];
  for (const [name, size] of jobs) await png(page, pick(size), size, path.join(out, name));
  // Para el .ico (16, 32, 48, 64, 128, 256) y el favicon
  for (const s of [16, 32, 48, 64, 128, 256]) await png(page, pick(s), s, path.join(prev, `ico-${s}.png`));
  await png(page, B, 1024, path.join(prev, 'preview-b-1024.png'));
  await png(page, A, 1024, path.join(prev, 'preview-a-1024.png'));
  // Logo horizontal (vista previa sobre el fondo de la app)
  const H = read('logo-horizontal.svg');
  await page.setViewportSize({ width: 1200, height: 300 });
  await page.setContent(`<html><body style="margin:0;background:#0B0F17;display:flex;align-items:center;justify-content:center;height:300px">${H.replace('<svg ', '<svg height="200" ')}</body></html>`);
  await page.screenshot({ path: path.join(prev, 'preview-horizontal.png') });
  await browser.close();
})();
