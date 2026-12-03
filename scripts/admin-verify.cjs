/**
 * Escenario del panel de admin: levanta `next start` con datos de mentira (ADMIN_DEMO=1), entra con una cookie firmada y recorre
 * las 7 secciones + auditoría. Comprueba: sin sesión → login; usuario ajeno rechazado; textos clave; acciones destructivas con confirmación
 * y registro en la auditoría; sin errores de consola. Capturas en docs/admin-shots/.
 * Uso: `pnpm --filter @lolcoach/admin build && node scripts/admin-verify.cjs`
 */
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const PORT = 3299;
const SECRET = 'verificacion-secreto-largo-1234';
const base = `http://127.0.0.1:${PORT}`;
const out = path.join(__dirname, '..', 'docs', 'admin-shots');
fs.mkdirSync(out, { recursive: true });

const b64 = (b) => Buffer.from(b).toString('base64url');
const cookie = (user, exp = Date.now() + 3600_000) => {
  const p = b64(JSON.stringify({ user, exp }));
  return `${p}.${crypto.createHmac('sha256', SECRET).update(p).digest('base64url')}`;
};

let bad = 0;
const check = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`);
  if (!ok) bad++;
};

(async () => {
  const srv = spawn(
    'pnpm',
    ['--filter', '@lolcoach/admin', 'exec', 'next', 'start', '-p', String(PORT)],
    {
      env: {
        ...process.env,
        ADMIN_DEMO: '1',
        ADMIN_SESSION_SECRET: SECRET,
        ADMIN_GITHUB_USER: 'ionetodeleon',
        UPSTASH_REDIS_REST_URL: '',
      },
      stdio: 'ignore',
    },
  );
  try {
    for (let i = 0; i < 60; i++) {
      if (
        await fetch(`${base}/login`)
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const noAuth = await fetch(`${base}/codigos`, { redirect: 'manual' });
    check(
      noAuth.status >= 300 &&
        noAuth.status < 400 &&
        noAuth.headers.get('location').includes('/login'),
      'sin sesión → login',
    );
    const api = await fetch(`${base}/api/shot/x`, { redirect: 'manual' });
    check(api.status === 401, 'la captura de un ticket pide sesión');

    const browser = await chromium.launch();
    const ctxBad = await browser.newContext();
    await ctxBad.addCookies([{ name: 'nz_admin', value: cookie('intruso'), url: base }]);
    const pb = await ctxBad.newPage();
    await pb.goto(`${base}/`);
    check(pb.url().includes('/login'), 'un usuario que no es el dueño vuelve al login');
    await ctxBad.close();

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addCookies([{ name: 'nz_admin', value: cookie('ionetodeleon'), url: base }]);
    const page = await ctx.newPage();
    const errors = [];
    page.on(
      'console',
      (m) =>
        m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()),
    );
    page.on('pageerror', (e) => errors.push(String(e)));
    const sections = [
      ['/', 'inicio', 'Usuarios activos hoy'],
      ['/codigos', 'codigos', 'Juan'],
      ['/proxy', 'proxy', 'Kill switch'],
      ['/meta', 'meta', 'Lanzar corrida'],
      ['/releases', 'releases', 'Versión mínima obligatoria'],
      ['/feedback', 'feedback', 'No me importa las runas'],
      ['/metricas', 'metricas', 'Usuarios activos por día'],
      ['/auditoria', 'auditoria', 'invite.create'],
    ];
    for (const [url, name, text] of sections) {
      await page.goto(base + url); // calentamiento: la primera visita paga el arranque del servidor
      const t0 = Date.now();
      await page.goto(base + url);
      await page.locator('nav').first().waitFor();
      const tLayout = Date.now() - t0;
      await page.waitForLoadState('networkidle');
      const tFull = Date.now() - t0;
      console.log(`  ⏱ ${name}: menú ${tLayout} ms · completa ${tFull} ms`);
      check(tLayout < 300 && tFull < 1500, `${name}: layout <300 ms y sección <1,5 s (datos de mentira)`);
      check((await page.getByText(text).first().count()) > 0, `${name}: muestra «${text}»`);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
    }
    // Acción destructiva: sin aceptar no pasa nada; aceptando queda en la auditoría.
    await page.goto(`${base}/proxy`);
    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('button', { name: 'Apagar proxy' }).click();
    await page.waitForTimeout(500);
    check((await page.getByText('Encendido').count()) > 0, 'kill switch: cancelar no lo apaga');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Apagar proxy' }).click();
    await page.getByText('APAGADO').first().waitFor();
    check(true, 'kill switch: aceptar lo apaga');
    await page.goto(`${base}/auditoria`);
    check(
      (await page.getByText('proxy.disable').count()) > 0,
      'la auditoría registra quién/qué/cuándo del kill switch',
    );
    check((await page.getByText('ionetodeleon').count()) > 0, 'la auditoría muestra quién');
    await page.goto(`${base}/proxy`);
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Encender proxy' }).click();
    await page.getByText('Encendido').first().waitFor();
    // Crear código.
    await page.goto(`${base}/codigos`);
    await page.fill('input[name=name]', 'Prueba');
    await page.getByRole('button', { name: 'Crear código' }).click();
    await page.getByText(/Código creado: NAHIZU-/).waitFor();
    check(true, 'crear código muestra el código nuevo');
    // Móvil.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${base}/codigos`);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w <= 391, `móvil sin scroll horizontal (ancho ${w})`);
    check(errors.length === 0, `sin errores de consola${errors.length ? `: ${errors[0]}` : ''}`);
    await browser.close();
  } finally {
    srv.kill();
  }
  console.log(bad ? `\n${bad} ✗` : '\n0 ✗');
  process.exit(bad ? 1 : 0);
})();
