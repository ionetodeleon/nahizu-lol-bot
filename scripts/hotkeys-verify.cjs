/* eslint-disable */
// `node scripts/hotkeys-verify.cjs` — Configuración → Voz y atajos en el navegador real (Chromium de Playwright, con `pnpm dev:mock` corriendo):
// captura de teclas libres apretándolas (Ctrl+Espacio, Ctrl+< = IntlBackslash, Alt+X, F-teclas, botón lateral del mouse), nombre legible,
// conflictos (la misma combinación en dos funciones no se deja asignar) y el indicador en vivo «Tecla detectada ✓».
const { chromium } = require('playwright');
const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="10" fill="#2a3550"/></svg>';

(async () => {
  await fetch(`${SERVER}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ onboarded: true, tipsSeen: ['*'], newsSeen: ['*'] }),
  });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  for (const host of ['https://ddragon.leagueoflegends.com/**', 'https://raw.communitydragon.org/**'])
    await ctx.route(host, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }));
  const page = await ctx.newPage();
  await page.goto(WEB);
  await page.waitForSelector('[data-testid="nav-settings"]', { timeout: 30000 });
  await page.$eval('[data-testid="nav-settings"]', (e) => e.click());
  await page.waitForSelector('[data-testid="settings-tab-voice"]');
  await page.$eval('[data-testid="settings-tab-voice"]', (e) => e.click());
  await page.waitForSelector('[data-testid="hotkeys-section"]');
  const text = (id) => page.$eval(`[data-testid="${id}"]`, (e) => e.textContent.trim());

  // 1. captura libre
  const capture = async (which, press) => {
    await page.$eval(`[data-testid="hotkey-${which}"]`, (e) => e.click());
    await press();
    await page.waitForTimeout(80);
  };
  await capture('ptt', () => page.keyboard.press('Control+Space'));
  ok('Ctrl+Espacio se captura apretándolo y se ve con nombre legible', (await text('hotkey-ptt')) === 'Ctrl + Espacio', await text('hotkey-ptt'));
  // Playwright no conoce esa tecla: se manda el evento con el `code` que da un teclado español para «<».
  await capture('ptt', () =>
    page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'IntlBackslash', key: '<', ctrlKey: true, bubbles: true, cancelable: true })),
    ),
  );
  ok('Ctrl+< (IntlBackslash, teclado español) se captura', (await text('hotkey-ptt')) === 'Ctrl + <', await text('hotkey-ptt'));
  await capture('ptt', () => page.keyboard.press('Alt+KeyX'));
  ok('Alt+X se captura', (await text('hotkey-ptt')) === 'Alt + X', await text('hotkey-ptt'));
  await capture('ptt', () => page.keyboard.press('KeyV'));
  ok('una letra suelta también vale (con aviso de que se activa al escribir)', (await text('hotkey-ptt')) === 'V' && /también se activa cuando escribís/.test(await text('hotkey-warn')));
  await capture('ptt', async () => {
    await page.evaluate(() => window.dispatchEvent(new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true })));
  });
  ok('el botón lateral del mouse (Mouse4) se captura', (await text('hotkey-ptt')) === 'Mouse 4 (lateral atrás)', await text('hotkey-ptt'));
  await capture('ptt', async () => {
    await page.keyboard.down('Control');
    await page.keyboard.down('Alt');
    await page.keyboard.up('Alt');
    await page.keyboard.up('Control');
  });
  ok('solo modificadores (Ctrl + Alt) también valen', (await text('hotkey-ptt')) === 'Ctrl + Alt', await text('hotkey-ptt'));
  // Esc cancela sin cambiar nada
  await capture('ptt', () => page.keyboard.press('Escape'));
  ok('Esc cancela la captura y no cambia la tecla', (await text('hotkey-ptt')) === 'Ctrl + Alt');

  // 3. conflicto: F10 es la de «confirmar»
  await capture('ptt', () => page.keyboard.press('F10'));
  const warn = await text('hotkey-warn');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(80);
  ok('no deja asignar la misma combinación a dos funciones', (await text('hotkey-ptt')) === 'Ctrl + Alt' && /ya la usa «Confirmar/.test(warn), warn);

  // 5. indicador en vivo: dejamos la tecla de hablar en F7 y la apretamos
  await capture('ptt', () => page.keyboard.press('F7'));
  ok('F7 queda como tecla para hablar', (await text('hotkey-ptt')) === 'F7');
  await page.waitForTimeout(300);
  ok('el indicador arranca apagado («Esperando tu tecla…»)', (await text('hotkey-led-ptt')).startsWith('Esperando') );
  await page.keyboard.down('F7');
  await page.waitForTimeout(150);
  ok('al apretar el atajo se prende «Tecla detectada ✓»', (await text('hotkey-led-ptt')).startsWith('Tecla detectada ✓'), await text('hotkey-led-ptt'));
  ok('las otras funciones no se prenden', (await text('hotkey-led-confirm')).startsWith('Esperando'));
  await page.keyboard.up('F7');
  await page.keyboard.press('F10');
  await page.waitForTimeout(150);
  ok('apretar «confirmar» (F10) prende el suyo', (await text('hotkey-led-confirm')).startsWith('Tecla detectada ✓'));
  await page.waitForTimeout(3600);
  ok('el indicador se apaga solo unos segundos después', (await text('hotkey-led-ptt')).startsWith('Esperando'));
  await page.keyboard.down('F7');
  await page.waitForTimeout(120);
  await (await page.$('[data-testid="hotkeys-section"]')).screenshot({ path: 'docs/hotkeys-verify/voz.png' });
  await page.keyboard.up('F7');

  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} comprobaciones OK`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
