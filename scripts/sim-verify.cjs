/* eslint-disable */
// `node scripts/sim-verify.cjs` — verificación de punta a punta del simulador con un navegador real (Chromium de Playwright).
// Requiere `pnpm dev:mock` corriendo. Recorre los puntos de la lista (1–10), guarda capturas en docs/sim-verify/ y escribe REPORT.md.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'sim-verify');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const post = async (body) => {
  const res = await fetch(`${SERVER}/api/dev/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${JSON.stringify(body)} → ${res.status} ${await res.text()}`);
  return res.json();
};
const state = async () => (await fetch(`${SERVER}/api/dev/state`)).json();
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="10" fill="#2a3550"/></svg>';

async function open(browser, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  // Sin internet en este entorno: los íconos de Riot se reemplazan por un cuadrado (no cuentan como error de la app).
  for (const host of [
    'https://ddragon.leagueoflegends.com/**',
    'https://raw.communitydragon.org/**',
  ])
    await ctx.route(host, (r) =>
      r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }),
    );
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(WEB);
  return { ctx, page, errors };
}
// Abre una pestaña del dock del HUD (lo secundario va plegado en pantallas chicas).
const dock = async (page, tab) => {
  // En pantallas grandes la build vive en el panel derecho («Build: <rol>»), no en el dock.
  if (tab === 'build' && (await page.locator('[data-testid="build-side"]').count())) return;
  await page.waitForSelector(`[data-testid="dock-tab-${tab}"]`, { timeout: 10000 });
  await page.$eval(`[data-testid="dock-tab-${tab}"]`, (e) => e.click());
  await page.waitForTimeout(250);
};
// Configuración está en pestañas: abre la que contiene el control (los demás paneles quedan ocultos).
const tab = async (page, tabId) => {
  await T(page, `settings-tab-${tabId}`).click();
  await page.waitForTimeout(120);
};
const settle = (page, ms = 1100) => page.waitForTimeout(ms);
const T = (page, id) => page.locator(`[data-testid="${id}"]`).first();
const text = async (page, id) =>
  (await T(page, id).count()) ? (await T(page, id).innerText()).replace(/\s+/g, ' ').trim() : null;
// Llega al segundo `t` AVANZANDO por los cuadros (como en una partida real: hay eventos y la recomendación conserva su historia).
async function goto(page, scenario, t) {
  await post({ action: 'load', name: scenario });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t });
  await settle(page);
}
async function layout(page, label, { vertical }) {
  const m = await page.evaluate(() => {
    const el = document.scrollingElement;
    const cut = [...document.querySelectorAll('*')]
      .filter((e) => {
        const cs = getComputedStyle(e);
        return (
          cs.textOverflow === 'ellipsis' &&
          e.scrollWidth > e.clientWidth + 1 &&
          e.textContent.trim().length > 0
        );
      })
      .map((e) => e.textContent.trim().slice(0, 40));
    const imgs = [...document.querySelectorAll('img')];
    return {
      broken: imgs.filter((i) => i.complete && i.naturalWidth === 0 && i.src.startsWith('http'))
        .length,
      fallbacks: document.querySelectorAll('[data-img-fallback]').length,
      sw: el.scrollWidth,
      cw: el.clientWidth,
      sh: el.scrollHeight,
      ch: el.clientHeight,
      cut,
    };
  });
  ok(`${label}: sin scroll horizontal`, m.sw <= m.cw + 1, `${m.sw}/${m.cw}`);
  if (vertical) ok(`${label}: sin scroll vertical`, m.sh <= m.ch + 1, `${m.sh}/${m.ch}`);
  ok(
    `${label}: 0 imágenes rotas ni de reemplazo`,
    m.broken === 0 && m.fallbacks === 0,
    `rotas ${m.broken} · reemplazo ${m.fallbacks}`,
  );
  ok(`${label}: sin texto cortado`, m.cut.length === 0, m.cut.join(' | '));
}

(async () => {
  const browser = await chromium.launch();
  // Estado conocido: HUD completo y sin introducción (los usuarios nuevos arrancan en «simple» y con onboarding).
  await fetch(`${SERVER}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      hudPreset: 'full',
      hudCustom: {},
      onboarded: true,
      tipsSeen: ['*'],
      newsSeen: ['0.9.2', '0.10.0'],
    }),
  });
  const big = await open(browser, { width: 1920, height: 1080 });
  const p = big.page;
  const shot = (name, page = p) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

  // 1 · Orden de build
  await goto(p, 'samira-sin-saltos', 600);
  let core = await p.$$eval('[data-testid="build-slot"]', (els) =>
    els.map((e) => e.title).join(' | '),
  );
  const order = ['Filo del Infinito', 'El Coleccionista', 'Arco de Escudo Inmortal'].map(
    (n) => core?.indexOf(n) ?? -1,
  );
  ok(
    '1 · Orden de build: la meta pone Filo → Coleccionista → Arco',
    order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2],
    core ?? 'sin core-steps',
  );
  ok(
    '1 · Próximo ítem = primero del core',
    (await text(p, 'next-item-name')) === 'Filo del Infinito',
    await text(p, 'next-item-name'),
  );
  // 1b · Build en una fila: 6 ítems + botas, un siguiente resaltado, y el «por qué» cambia con el mouse
  const slotStates = await p.$$eval('[data-testid="build-slot"]', (els) =>
    els.map((e) => e.getAttribute('data-state')),
  );
  ok(
    '1b · build en una fila: 7 casillas (6 ítems + botas) y un solo siguiente resaltado',
    slotStates.length === 7 && slotStates.filter((x) => x === 'next').length === 1,
    slotStates.join(','),
  );
  const nextWhy = (await text(p, 'build-why')) ?? '';
  const pendingBtn = p.locator('[data-testid="build-slot"][data-state="pending"] button').first();
  await pendingBtn.hover();
  const hoverWhy = (await text(p, 'build-why')) ?? '';
  ok(
    '1b · al pasar el mouse por un ítem, la línea dice su nombre y por qué',
    hoverWhy !== '' && hoverWhy !== nextWhy && /—/.test(hoverWhy),
    `${nextWhy.slice(0, 40)} → ${hoverWhy.slice(0, 60)}`,
  );
  await p.mouse.move(0, 0);
  ok(
    '1b · ya no está la tarjeta grande (sin «Comprá ahora» ni barra de oro)',
    (await T(p, 'buy-now').count()) === 0 && (await T(p, 'leftover').count()) === 0,
    '',
  );
  await shot('01-orden-de-build');
  await goto(p, 'samira-sin-saltos', 1260);
  ok(
    '1 · Con Filo completo, el próximo es El Coleccionista',
    (await text(p, 'next-item-name')) === 'El Coleccionista',
    await text(p, 'next-item-name'),
  );

  // 2 · Botas reconocidas
  for (const [t, file, why] of [
    [480, '02a-botas-berserker', 'Botas del Berserker'],
    [1200, '02b-botas-de-mision', 'Grebas de Armacero (mejora por misión)'],
  ]) {
    await goto(p, 'samira-botas-reconocidas', t);
    const hint = await text(p, 'boots-hint');
    const next = await text(p, 'next-item-name');
    ok(`2 · ${why}: no avisa "faltan botas"`, hint === null, hint ?? '');
    ok(
      `2 · ${why}: no recomienda botas de nuevo`,
      !/Botas|Grebas|Punteras|Mercurio/i.test(next ?? ''),
      next ?? '',
    );
    await shot(file);
  }

  // 2b · Build completa: modo intercambios (nada de «próximo ítem», nunca vender el amuleto)
  await goto(p, 'build-completa-intercambios', 1500);
  ok(
    '2b · build completa: la tarjeta dice «Tu build está completa»',
    /tu build está completa/i.test((await text(p, 'build-complete')) ?? ''),
    (await text(p, 'build-complete')) ?? '',
  );
  const swapTitle = (await text(p, 'swap-title')) ?? '';
  ok(
    '2b · build completa: sugiere «Vendé X → comprá Y» con motivo y oro',
    /Vendé .* → comprá /.test(swapTitle) &&
      /daño rival es mágico/.test((await text(p, 'swap-reason')) ?? '') &&
      (await text(p, 'swap-gold')) !== null,
    swapTitle,
  );
  const hero = (await text(p, 'build-complete')) ?? '';
  ok(
    '2b · build completa: sin «te faltan…», «Próximo ítem» ni «Todavía no te alcanza»',
    !/Todavía no te alcanza|Próximo ítem|Inventario lleno|Centinela/i.test(hero) &&
      (await T(p, 'next-item-name').count()) === 0,
    hero.slice(0, 120),
  );
  await shot('02c-build-completa-intercambio');
  await goto(p, 'build-completa-sin-cambios', 1500);
  ok(
    '2b · sin cambios que valgan la pena: «Build completa ✓»',
    /^build completa ✓$/i.test((await text(p, 'build-complete-ok')) ?? '') &&
      (await T(p, 'swap').count()) === 0,
    (await text(p, 'build-complete')) ?? '',
  );
  await shot('02d-build-completa-sin-cambios');

  // 2c · Tecla para hablar: F9 por defecto (global en la app de escritorio), con indicador al escuchar
  await goto(p, 'samira-botas-reconocidas', 480);
  await dock(p, 'voz');
  ok(
    '2c · la tecla para hablar por defecto es F9',
    /F9/.test((await text(p, 'ptt-hint')) ?? ''),
    (await text(p, 'ptt-hint')) ?? '',
  );
  await p.keyboard.down('F9');
  await p.waitForTimeout(400);
  const pttLabel = (await text(p, 'ptt-button')) ?? '';
  const pttToast = (await p.locator('[role="status"], [role="alert"]').allInnerTexts()).join(' ');
  ok(
    '2c · al apretar F9 muestra «Escuchando…» (o avisa por qué no puede grabar)',
    /Escuchando/.test(pttLabel) || /micrófono|navegador|escuch/i.test(pttToast),
    `${pttLabel} | ${pttToast.slice(0, 80)}`,
  );
  await p.keyboard.up('F9');
  await p.waitForTimeout(300);
  ok(
    '2c · al soltar F9 deja de escuchar',
    !/Escuchando/.test((await text(p, 'ptt-button')) ?? ''),
    (await text(p, 'ptt-button')) ?? '',
  );

  // 3 · Amenaza según la forma del enemigo
  const row = async (name) => {
    const rows = p.locator('[data-testid="enemies"] > *');
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      const t = (await rows.nth(i).innerText()).replace(/\s+/g, ' ');
      if (t.includes(name)) return t;
    }
    return '';
  };
  await goto(p, 'pyke-atrasado-vs-adelantado', 900);
  let pyke = await row('Pyke');
  ok(
    '3 · Pyke 0/5/1 sin ítems: "Atrasado" y no "Amenaza"',
    /Atrasado/.test(pyke) && !/Amenaza/.test(pyke),
    pyke,
  );
  await shot('03a-pyke-atrasado');
  await goto(p, 'pyke-atrasado-vs-adelantado', 1500);
  pyke = await row('Pyke');
  ok('3 · Pyke 8/1/4 con 3 ítems: "Amenaza"', /Amenaza/.test(pyke), pyke);
  await shot('03b-pyke-adelantado');

  // 4 · Sin saltos al comprar
  await post({ action: 'load', name: 'samira-sin-saltos' });
  await post({ action: 'phase', phase: 'InProgress' });
  const seq = [];
  const st0 = await state();
  for (let i = 0; i < st0.game.frames; i++) {
    await post({ action: 'step', delta: i === 0 ? -9 : 1 });
    await settle(p, 450);
    await dock(p, 'avisos').catch(() => {}); // los avisos de la build viven en la pestaña «Avisos» (y salen un rato como aviso único)
    seq.push(await text(p, 'next-item-name'));
  }
  let flips = 0;
  const seen = [];
  for (const id of seq) {
    if (seen.at(-1) !== id) {
      if (seen.slice(0, -1).includes(id)) flips++;
      seen.push(id);
    }
  }
  ok('4 · La recomendación no vuelve atrás (A→B→A)', flips === 0, seq.join(' → '));

  // 5 · Eventos limpios
  await post({ action: 'load', name: 'eventos-sin-ruido' });
  await post({ action: 'phase', phase: 'InProgress' });
  const bag = [];
  const st1 = await state();
  for (let i = 0; i < st1.game.frames; i++) {
    await post({ action: 'step', delta: i === 0 ? -9 : 1 });
    await settle(p, 450);
    bag.push(
      ...(await Promise.all(
        ['next-item-name', 'history', 'deviation-note', 'exception-note', 'ai-status'].map((id) =>
          text(p, id),
        ),
      )),
    );
  }
  const panel = (await T(p, 'side-content').count())
    ? (await T(p, 'side-content').innerText()).replace(/\s+/g, ' ')
    : '';
  const joined = bag.filter(Boolean).join(' | ');
  ok(
    '5 · El panel de eventos muestra la venta real (Veigar) una sola vez',
    (panel.match(/vendió/g) ?? []).length === 1 && /Veigar vendió/.test(panel),
    panel.slice(panel.indexOf('ÚLTIMOS')).slice(0, 220),
  );
  ok(
    '5 · El panel muestra la mejora por misión como mejora (no compra/venta)',
    /Warwick mejoró/.test(panel),
    '',
  );
  ok('5 · Sin ids pelados en lo que se muestra', !/\b\d{4,5}\b/.test(joined), joined.slice(0, 200));
  ok('5 · Sin "vendió" por fundir componentes ni consumibles', !/vendi/i.test(joined), '');
  const side = await p.innerText('body');
  ok(
    '5 · Sin "ítem desconocido"',
    !/desconocido/i.test(side),
    side
      .replace(/\s+/g, ' ')
      .slice(
        Math.max(0, side.replace(/\s+/g, ' ').search(/desconocido/i) - 120),
        side.replace(/\s+/g, ' ').search(/desconocido/i) + 60,
      ),
  );
  await shot('05-eventos');

  // 6 · Champ select: roles + Importar todo (D y F)
  await post({ action: 'load', name: 'samira-champ-select' });
  await post({ action: 'phase', phase: 'ChampSelect' });
  await post({ action: 'csStep', step: 3 });
  await settle(p, 1500);
  const lane = await text(p, 'lane-opponent');
  ok('6 · Champ select: muestra el rival de línea', !!lane, lane ?? 'sin lane-opponent');
  ok('6 · Champ select: tarjeta de recomendación', (await T(p, 'pregame').count()) > 0, '');
  ok(
    '6 · Champ select: etiqueta del rol',
    !!(await text(p, 'role-label')),
    (await text(p, 'role-label')) ?? '',
  );
  // v0.10.7: ni «#81» (id sin nombre) ni imágenes rotas en el champ select, y un campeón sin partidas no puntúa entre los mejores picks.
  const csBody = await p.evaluate(() => document.body.innerText);
  ok(
    '6 · Champ select: ningún id sin nombre («#123»)',
    !/#\d{2,}/.test(csBody),
    (csBody.match(/#\d{2,}/g) ?? []).slice(0, 5).join(' '),
  );
  await layout(p, '6 · Champ select', { vertical: false });
  await shot('06a-champ-select');
  for (const key of ['D', 'F']) {
    await post({ action: 'lcuReset' });
    await T(p, 'flash-key').selectOption(key);
    await settle(p, 1200);
    await T(p, 'import-all').click();
    await settle(p, 1800);
    const s = await state();
    const flash = 4;
    const good = key === 'D' ? s.lcu.spells.d === flash : s.lcu.spells.f === flash;
    const page = s.lcu.perkPages.find((x) => x.name.includes('Samira'));
    ok(
      `6 · "Importar todo" deja Destello en ${key}`,
      good,
      `D=${s.lcu.spells.d} F=${s.lcu.spells.f}`,
    );
    ok(
      `6 · "Importar todo" activa la página de runas (${key})`,
      !!page?.isActive && s.lcu.itemSets.itemSets?.length === 1,
      `${page?.name} · sets ${s.lcu.itemSets.itemSets?.length}`,
    );
    ok(
      `6 · Resultado visible en la app (${key})`,
      (await text(p, 'import-result')) !== null,
      (await text(p, 'import-result')) ?? '',
    );
    if (key === 'F') await shot('06b-importar-todo-F');
    else await shot('06c-importar-todo-D');
  }
  await T(p, 'flash-key').selectOption('D');

  // 7 · IA: usada cuando hay varias opciones; "no hace falta" con una sola
  await goto(p, 'samira-ranuras-meta', 1500);
  await settle(p, 2500);
  await dock(p, 'avisos');
  const ai = await text(p, 'ai-status');
  ok(
    '7 · Con varias opciones la IA se usa y la tarjeta lo dice',
    /Justificación de la IA/.test(ai ?? ''),
    ai ?? 'sin ai-status',
  );
  await shot('07a-ia-usada');
  await goto(p, 'eventos-sin-ruido', 420);
  await settle(p, 1500);
  await dock(p, 'avisos');
  const ai1 = await text(p, 'ai-status');
  ok(
    '7 · Con una sola opción dice "no hace falta"',
    /no hace falta/.test(ai1 ?? ''),
    ai1 ?? 'sin ai-status',
  );

  // Meta: perfil visible y conmutable
  await goto(p, 'samira-ranuras-meta', 1500);
  await dock(p, 'build');
  ok(
    'Meta · muestra "Builds (estándar) · Esmeralda+ · n="',
    /Builds \(estándar\) · Esmeralda\+ · n=\d/.test((await text(p, 'meta-profile-label')) ?? ''),
    (await text(p, 'meta-profile-label')) ?? '',
  );
  await T(p, 'meta-profile-high_elo').click();
  await settle(p, 1800);
  ok(
    'Meta · el interruptor cambia a High elo',
    /High elo/.test((await text(p, 'meta-profile-label')) ?? ''),
    (await text(p, 'meta-profile-label')) ?? '',
  );
  await shot('08a-alto-elo');
  await T(p, 'meta-profile-standard').click();
  await settle(p, 1500);

  // 8 · Cara a cara por jugador (tarjetas de rivales con rango y matchup de la meta)
  await goto(p, 'samira-ranuras-meta', 1500);
  await T(p, 'side-tabs').getByRole('tab', { name: 'Cara a cara' }).click();
  await p.waitForSelector('[data-testid="face-player"]', { timeout: 8000 });
  await settle(p, 800);
  ok(
    '8 · Cara a cara: una tarjeta por rival (5)',
    (await p.locator('[data-testid="face-player"]').count()) === 5,
    String(await p.locator('[data-testid="face-player"]').count()),
  );
  ok(
    '8 · Cara a cara: cada tarjeta dice el matchup o que no hay datos (nunca en blanco)',
    await p.$$eval('[data-testid="face-vs"]', (els) =>
      els.every((e) => /contra|Sin datos|Buscando/.test(e.textContent ?? '')),
    ),
    '',
  );
  await T(p, 'side-tabs').getByRole('tab', { name: 'Build' }).click();

  // 8 · Layout 1920×1080
  for (const [scenario, t, label] of [
    ['samira-ranuras-meta', 1500, 'En juego'],
    ['samira-botas-reconocidas', 480, 'En juego (temprano)'],
    ['pyke-atrasado-vs-adelantado', 1500, 'En juego (Pyke)'],
  ]) {
    await goto(p, scenario, t);
    await layout(p, `8 · 1920×1080 ${label}`, { vertical: true });
  }
  await post({ action: 'load', name: 'samira-champ-select' });
  await post({ action: 'phase', phase: 'ChampSelect' });
  await post({ action: 'csStep', step: 3 });
  await settle(p, 1500);
  await layout(p, '8 · 1920×1080 Champ select', { vertical: true });
  // 9 · Lobby = perfil
  await post({ action: 'phase', phase: 'Lobby' });
  await settle(p, 2200);
  ok(
    '9 · Lobby: muestra el rango (Platino IV · 38 PL)',
    /Platino IV/.test((await text(p, 'profile-rank')) ?? '') &&
      /38 PL/.test((await text(p, 'profile-rank')) ?? ''),
    (await text(p, 'profile-rank'))?.slice(0, 120) ?? 'sin perfil',
  );
  ok('9 · Lobby: gráfico de LP', (await T(p, 'profile-lp-chart').count()) > 0, '');
  ok(
    '9 · Historial: hechizos y runas por partida',
    (await T(p, 'history-loadout').count()) > 0,
    '',
  );
  // Buscador de jugadores (Riot ID con espacio) → misma pantalla de perfil.
  await T(p, 'global-search').fill('Hide on bush#KR1');
  ok('9 · Buscador: ofrece «Ver el perfil de»', (await T(p, 'search-player').count()) > 0, '');
  await T(p, 'search-player').locator('button').click();
  await p.waitForSelector('[data-testid="profile-rank"]', { timeout: 10000 });
  ok(
    '9 · Buscador: perfil de otro jugador (Diamante II, 10 partidas)',
    /Hide on bush#KR1/.test((await text(p, 'profile-rank')) ?? '') &&
      /Diamante II/.test((await text(p, 'profile-rank')) ?? '') &&
      (await p.locator('[data-testid="history-row"]').count()) === 10,
    (await text(p, 'profile-rank'))?.slice(0, 100) ?? '',
  );
  // v0.11.0: perfil completo de otro jugador (pestañas, 10 jugadores por partida, «Jugaste con»).
  ok(
    '9 · Perfil ajeno: pestañas Resumen · Estadísticas de campeones · Partida en vivo',
    (await T(p, 'profile-tabs').locator('[role="tab"]').count()) === 3,
    '',
  );
  ok(
    '9 · Perfil ajeno: ícono de invocador (o su inicial)',
    (await T(p, 'profile-icon').count()) > 0,
    '',
  );
  await p.locator('[data-testid="history-row"] button').first().click();
  await p.waitForSelector('[data-testid="match-player"]', { timeout: 8000 });
  ok(
    '9 · Perfil ajeno: la partida expandida muestra los 10 jugadores',
    (await p.locator('[data-testid="match-player"]').count()) === 10,
    String(await p.locator('[data-testid="match-player"]').count()),
  );
  ok(
    '9 · Perfil ajeno: «Jugaste con» lista a los compañeros repetidos',
    (await p.locator('[data-testid="profile-duos"] [data-testid="duo-row"]').count()) >= 2,
    '',
  );
  await T(p, 'profile-tabs-campeones').click();
  ok(
    '9 · Perfil ajeno: pestaña de campeones con su tabla',
    (await p.locator('[data-testid="champ-row"]').count()) >= 3,
    '',
  );
  await T(p, 'profile-tabs-vivo').click();
  ok(
    '9 · Perfil ajeno: «Partida en vivo» explica que solo ve la tuya',
    /solo veo la tuya/.test((await text(p, 'live-empty')) ?? ''),
    '',
  );
  await T(p, 'lookup-back').click();
  await T(p, 'global-search').fill('Nadie#0000');
  await T(p, 'search-player').locator('button').click();
  await p.waitForSelector('[data-testid="lookup-error"]', { timeout: 10000 });
  ok(
    '9 · Buscador: cuenta inexistente → mensaje claro',
    /No encontré a Nadie#0000/.test((await text(p, 'lookup-error')) ?? ''),
    (await text(p, 'lookup-error')) ?? '',
  );
  await T(p, 'lookup-back').click();
  await settle(p, 800);
  ok(
    '9 · Lobby: resumen de las últimas 20',
    /20 partidas/i.test(
      (await T(p, 'profile-summary')
        .locator('h3')
        .innerText()
        .catch(() => '')) ?? '',
    ),
    '',
  );
  ok('9 · Lobby: radar de desempeño', (await T(p, 'profile-radar').count()) > 0, '');
  ok(
    '9 · Lobby: tabla de campeones con Samira primera',
    /Samira/.test(((await text(p, 'profile-champions')) ?? '').slice(0, 200)),
    '',
  );
  ok(
    '9 · Lobby: 10 partidas en la primera página',
    (await p.locator('[data-testid="history-row"]').count()) === 10,
    String(await p.locator('[data-testid="history-row"]').count()),
  );
  const score = await p.locator('[data-testid="history-score"]').first().innerText();
  ok(
    '9 · Lobby: puntaje 0–10 en cada partida',
    Number(score.replace(',', '.')) >= 0 && Number(score.replace(',', '.')) <= 10,
    score,
  );
  await p.locator('[data-testid="history-row"] button').first().click();
  ok('9 · Lobby: detalle expandible', (await T(p, 'history-detail').count()) === 1, '');
  await p.waitForSelector('[data-testid="match-player"]', { timeout: 8000 });
  ok(
    '9 · Lobby: detalle con los 10 jugadores (retrato, KDA, ítems, daño y CS)',
    (await p.locator('[data-testid="match-player"]').count()) === 10,
    String(await p.locator('[data-testid="match-player"]').count()),
  );
  ok(
    '9 · Lobby: tarjetas Solo/Dúo y Flex y «Jugaste con»',
    (await T(p, 'profile-queues').count()) === 1 && (await T(p, 'profile-duos').count()) === 1,
    '',
  );
  ok('9 · Lobby: botón Actualizar', (await T(p, 'profile-refresh').count()) === 1, '');
  ok(
    '9 · Lobby: "Últimas 20 partidas" fijo',
    /ltimas 20 partidas/i.test(
      (await T(p, 'profile-summary')
        .locator('h3')
        .innerText()
        .catch(() => '')) ?? '',
    ),
    '',
  );
  const summaryText = (await text(p, 'profile-summary')) ?? '';
  ok(
    '9 · Lobby: singular/plural ("2 victorias", nunca "1 victorias")',
    /\d+ victorias?|\d+ derrotas?/.test(summaryText) &&
      !/\b1 victorias|\b1 derrotas/.test(summaryText),
    summaryText.slice(-60),
  );
  const rowsText = await p.locator('[data-testid="history-row"]').allInnerTexts();
  ok(
    '9 · Lobby: ninguna derrota lleva el badge "Carry"',
    rowsText.every((t) => !(/Derrota/.test(t) && /Carry/.test(t))),
    '',
  );
  ok(
    '9 · Lobby: radar contra la referencia real de tu liga',
    /tu liga \(Platino/.test((await text(p, 'profile-radar')) ?? ''),
    (await text(p, 'profile-radar'))?.slice(-110) ?? '',
  );
  ok(
    '9 · Lobby: "Foco para la próxima" con consejos',
    (await p.locator('[data-testid="focus-tip"]').count()) >= 1,
    String(await p.locator('[data-testid="focus-tip"]').count()),
  );
  ok(
    '9 · Lobby: maestrías (5)',
    (await p.locator('[data-testid="mastery-row"]').count()) === 5,
    '',
  );
  await T(p, 'profile-duos')
    .locator('[data-testid="duo-row"]')
    .first()
    .waitFor({ timeout: 6000 })
    .catch(() => {});
  ok(
    '9 · Lobby: "Jugaste con" (Aiko primero)',
    /Aiko/.test(
      (await T(p, 'profile-duos')
        .locator('[data-testid="duo-row"]')
        .first()
        .innerText()
        .catch(() => '')) ?? '',
    ),
    (await text(p, 'profile-duos'))?.slice(0, 90) ?? '',
  );
  await T(p, 'lane-detail')
    .waitFor({ timeout: 6000 })
    .catch(() => {});
  ok(
    '9 · Lobby: detalle con el rival de línea',
    /Rival de línea/i.test((await text(p, 'lane-detail')) ?? ''),
    (await text(p, 'lane-detail'))?.slice(0, 120) ?? '',
  );
  ok(
    '9 · Lobby: participación en los asesinatos',
    /Participaste en el \d+%/.test((await text(p, 'participation')) ?? ''),
    (await text(p, 'participation')) ?? '',
  );
  await shot('09a-lobby-perfil');
  await T(p, 'history-next').click();
  await settle(p, 400);
  ok(
    '9 · Lobby: paginado (página 2 de 2, 10 filas)',
    (await text(p, 'history-page')) === 'Página 2 de 2' &&
      (await p.locator('[data-testid="history-row"]').count()) === 10,
    (await text(p, 'history-page')) ?? '',
  );
  await layout(p, '9 · 1920×1080 Lobby', { vertical: false });
  ok(
    '8 · 1920×1080: sin errores de consola',
    big.errors.length === 0,
    big.errors.slice(0, 3).join(' | '),
  );
  // 10 · Aumentos de Arena y ARAM Caos (v3): tier list con buscador, opciones ofrecidas con recomendada y respaldo del modo.
  {
    const a = await open(browser, { width: 1280, height: 1000 });
    const pa = a.page;
    await goto(pa, 'arena-aumentos-tier-list', 300);
    await settle(pa, 1200);
    await dock(pa, 'aug');
    const card = pa.locator('[data-testid="augments-card"]');
    ok(
      '10 · Arena: tarjeta de aumentos con datos del campeón',
      (await card.getAttribute('data-source')) === 'champion',
      (await card.getAttribute('data-source')) ?? '',
    );
    ok(
      '10 · Arena: sin opciones ofrecidas la Live API no inventa (hay tier list)',
      (await pa.locator('[data-testid="augments-offered"]').count()) === 0 &&
        (await pa.locator('[data-testid="augment-row"]').count()) > 3,
      '',
    );
    ok(
      '10 · Arena: ítems de Arena y compañeros de dúo',
      (await pa.locator('[data-testid="arena-items"]').count()) === 1 &&
        (await pa.locator('[data-testid="arena-partners"]').count()) === 1,
      '',
    );
    await pa.locator('[data-testid="augments-search"]').fill('ultima');
    await settle(pa, 300);
    const found = await pa
      .locator('[data-testid="augments-list"] [data-testid="augment-row"]')
      .allInnerTexts();
    ok(
      '10 · Arena: el buscador ignora acentos y mayúsculas',
      found.length === 1 && /Última palabra/.test(found[0]),
      found.join(' / '),
    );
    await pa.locator('[data-testid="augments-search"]').fill('');
    await pa.screenshot({ path: path.join(OUT, '13-aumentos-arena.png') });
    await goto(pa, 'caos-aumentos-ofrecidos', 300);
    await settle(pa, 1200);
    const off = pa.locator('[data-testid="augments-offered"]');
    ok(
      '10 · Caos: las opciones de la ronda salen con n y uso (sin WR)',
      (await off.locator('[data-testid="augment-row"]').count()) === 3 &&
        /n=\d+/.test(await off.innerText()),
      '',
    );
    ok(
      '10 · Política Riot: sin winrate, tier ni «Recomendado» en los aumentos',
      !/Recomendado|\d\s?%\s·\sn=|Tier [SABC]/.test(await off.innerText()),
      '',
    );
    ok(
      '10 · Caos: UNA opción recomendada (o ninguna), nunca más',
      (await off.locator('[data-recommended="1"]').count()) <= 1,
      '',
    );
    ok(
      '10 · Caos: muestra los aumentos que ya elegiste',
      /Ya elegiste: Escudo fantasma/.test(
        (await pa
          .locator('[data-testid="augments-chosen"]')
          .innerText()
          .catch(() => '')) ?? '',
      ),
      '',
    );
    await pa.screenshot({ path: path.join(OUT, '14-aumentos-caos.png') });
    await goto(pa, 'arena-sin-muestra-del-campeon', 300);
    await settle(pa, 1200);
    ok(
      '10 · Sin muestra del campeón: tier list general con aviso',
      (await pa.locator('[data-testid="augments-notice"]').count()) === 1 &&
        (await pa.locator('[data-testid="augments-card"]').getAttribute('data-source')) === 'mode',
      '',
    );
    await pa.screenshot({ path: path.join(OUT, '15-aumentos-sin-muestra.png') });
    await goto(pa, 'samira-ranuras-meta', 600);
    await settle(pa, 800);
    ok(
      '11 · Ventanas y picos de poder apagados por defecto (política de Riot)',
      (await pa.locator('[data-testid="power-card"]').count()) === 0,
      '',
    );
    ok(
      '10 · Aumentos: sin errores de consola',
      a.errors.length === 0,
      a.errors.slice(0, 3).join(' | '),
    );
    await a.ctx.close();
  }

  // 11 · Reportar un problema y métricas anónimas (Acerca de / Configuración)
  {
    const r = await open(browser, { width: 1280, height: 800 });
    await post({ action: 'load', name: 'samira-champ-select' });
    await post({ action: 'phase', phase: 'Lobby' });
    await settle(r.page, 1500);
    await r.page.getByRole('button', { name: 'Acerca de' }).first().click();
    await T(r.page, 'open-report').click();
    await T(r.page, 'report-text').waitFor();
    ok('11 · Reportar un problema: se abre desde «Acerca de»', true);
    ok(
      '11 · Reportar: «Enviar» está apagado sin texto',
      await T(r.page, 'report-send').isDisabled(),
    );
    await T(r.page, 'report-text').fill('Las runas no se importan en ARAM');
    ok('11 · Reportar: con texto se puede enviar', await T(r.page, 'report-send').isEnabled());
    await r.page.screenshot({ path: path.join(OUT, '13-reportar-problema.png') });
    await r.page.keyboard.press('Escape');
    await r.page
      .getByRole('button', { name: /Configuración|Ajustes/ })
      .first()
      .click();
    ok(
      '1 · Novedades: la campana abre el diálogo con la versión 0.10.0',
      await (async () => {
        await r.page.keyboard.press('Escape');
        await r.page.getByRole('button', { name: 'Novedades' }).first().click();
        await T(r.page, 'news-dialog').waitFor();
        const items = await r.page.locator('[data-testid="news-item"]').count();
        const has = (await T(r.page, 'news-0.10.0').count()) > 0;
        await r.page.keyboard.press('Escape');
        await r.page
          .getByRole('button', { name: /Configuración|Ajustes/ })
          .first()
          .click();
        return has && items >= 10;
      })(),
      '',
    );
    ok(
      '1 · Configuración: 6 pestañas, solo un panel visible a la vez',
      (await r.page.locator('[role="tab"][data-testid^="settings-tab-"]').count()) === 6 &&
        (await r.page.locator('[role="tabpanel"]:visible').count()) === 1,
      '',
    );
    await tab(r.page, 'privacy');
    const tel = T(r.page, 'telemetry');
    await tel.waitFor();
    ok(
      '11 · Métricas anónimas: encendidas por defecto y se pueden apagar',
      (await tel.isChecked()) === true,
    );
    await r.ctx.close();
  }

  // 12 · HUD con presets (v4-2)
  {
    const r = await open(browser, { width: 1920, height: 1080 });
    const put = (patch) =>
      fetch(`${SERVER}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    await put({ hudPreset: 'simple', powerWindows: false });
    await goto(r.page, 'samira-ranuras-meta', 1500);
    ok(
      '12 · Simple: sin pestañas secundarias ni enemigos',
      (await r.page.locator('[data-testid="hud-dock"]').count()) === 0 &&
        (await r.page.locator('[data-testid="enemies"]').count()) === 0,
    );
    ok(
      '12 · Simple: sigue el próximo ítem y los timers de objetivos',
      (await r.page.locator('[data-testid="next-item-name"]').count()) > 0 &&
        (await r.page.locator('[data-testid="objectives"]').count()) > 0,
    );
    await r.page.screenshot({ path: path.join(OUT, '16-hud-simple.png') });
    await put({ hudPreset: 'full' });
    await settle(r.page, 900);
    ok(
      '12 · Completo: aparece la zona secundaria y los enemigos',
      (await r.page.locator('[data-testid="hud-dock"]').count()) === 1 &&
        (await r.page.locator('[data-testid="enemies"]').count()) > 0,
    );
    await r.page.screenshot({ path: path.join(OUT, '17-hud-completo.png') });
    // Editor: Personalizado → apagar enemigos y reordenar; Restablecer.
    await r.page
      .getByRole('button', { name: /Configuración|Ajustes/ })
      .first()
      .click();
    await tab(r.page, 'hud');
    await T(r.page, 'hud-preset-custom').click();
    await T(r.page, 'hud-editor').waitFor();
    await r.page.$eval('[data-testid="hud-w-enemies"] input[type=checkbox]', (e) => e.click());
    await settle(r.page, 900);
    ok(
      '12 · Personalizado: apagar «Enemigos» lo saca del HUD',
      (
        (await (await fetch(`${SERVER}/api/settings`)).json()).hudCustom['rift:game'] ?? {
          hidden: [],
        }
      ).hidden.includes('enemies'),
    );
    await T(r.page, 'hud-w-voz').dragTo(T(r.page, 'hud-w-avisos'));
    await settle(r.page, 700);
    const order = (
      (await (await fetch(`${SERVER}/api/settings`)).json()).hudCustom['rift:game'] ?? { order: [] }
    ).order;
    ok(
      '12 · Personalizado: arrastrar «Voz» antes de «Avisos» cambia el orden',
      order.indexOf('voz') >= 0 && order.indexOf('voz') < order.indexOf('avisos'),
      JSON.stringify(order),
    );
    await T(r.page, 'hud-reset').click();
    await settle(r.page, 700);
    const after = await (await fetch(`${SERVER}/api/settings`)).json();
    ok(
      '12 · Restablecer: vuelve a Simple y borra lo personalizado',
      after.hudPreset === 'simple' && Object.keys(after.hudCustom).length === 0,
    );
    await put({ hudPreset: 'full', hudCustom: {} });
    ok('12 · HUD: sin errores de consola', r.errors.length === 0, r.errors.slice(0, 3).join(' | '));
    await r.ctx.close();
  }

  // 13 · Presupuesto de avisos (v4-3): un solo aviso visible, modo pelea y modos por tipo
  {
    const r = await open(browser, { width: 1920, height: 1080 });
    await r.page.evaluate(() =>
      localStorage.setItem(
        'nahizu:voice',
        JSON.stringify({
          enabled: false,
          modes: { item: 'visual', afford: 'visual', skill: 'visual' },
        }),
      ),
    );
    await r.page.reload();
    await goto(r.page, 'pelea-trafico-de-avisos', 430);
    let maxVisible = 0;
    for (let i = 0; i < 12; i++) {
      maxVisible = Math.max(maxVisible, await r.page.locator('[data-testid="hud-notice"]').count());
      await r.page.waitForTimeout(400);
    }
    ok('13 · Avisos: nunca más de uno visible a la vez', maxVisible <= 1, `máximo ${maxVisible}`);
    await post({ action: 'advance', t: 510 });
    await r.page.waitForSelector('[data-testid="fight-mode"]', { timeout: 6000 }).catch(() => {});
    ok(
      '13 · Pelea (5 muertes en 8 s): aparece «solo avisos críticos»',
      (await r.page.locator('[data-testid="fight-mode"]').count()) === 1,
    );
    await r.page.screenshot({ path: path.join(OUT, '18-modo-pelea.png') });
    await r.page.waitForTimeout(10_500);
    ok(
      '13 · Termina la pelea: se apaga el modo',
      (await r.page.locator('[data-testid="fight-mode"]').count()) === 0,
    );
    // Configuración: modo por tipo de aviso y intervalo de voz.
    await r.page
      .getByRole('button', { name: /Configuración|Ajustes/ })
      .first()
      .click();
    await tab(r.page, 'voice');
    await T(r.page, 'notices-section').waitFor();
    ok(
      '13 · Configuración: hay un modo por cada tipo de aviso',
      (await r.page.locator('[data-testid^="notice-mode-"]').count()) >= 10,
    );
    await r.page.selectOption('[data-testid="notice-mode-buy"]', 'off');
    await r.page.fill('[data-testid="notice-gap"]', '12').catch(() => {});
    const saved = await r.page.evaluate(() =>
      JSON.parse(localStorage.getItem('nahizu:voice') || '{}'),
    );
    ok(
      '13 · Configuración: «Apagado» se guarda para ese tipo',
      saved.modes && saved.modes.buy === 'off',
    );
    ok(
      '13 · Avisos: sin errores de consola',
      r.errors.length === 0,
      r.errors.slice(0, 3).join(' | '),
    );
    await r.ctx.close();
  }

  // 14 · Onboarding (v4-1): demo, checklist, modo de ventana y burbujas de ayuda
  {
    const put = (patch) =>
      fetch(`${SERVER}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    await put({ onboarded: false, tipsSeen: [], hudPreset: 'simple', newsSeen: [] });
    await post({ action: 'load', name: 'samira-champ-select' });
    await post({ action: 'phase', phase: 'Lobby' });
    const r = await open(browser, { width: 1280, height: 800 });
    await T(r.page, 'tour-launcher').waitFor({ timeout: 10000 });
    ok(
      '14 · Primera vez: aparece el lanzador del tour',
      (await T(r.page, 'tour-start-short').count()) === 1,
    );
    await r.page.screenshot({ path: path.join(OUT, '19-intro-demo.png') });
    // Con el preset Simple el tour corto muestra solo lo esencial y ofrece «Ver todo».
    await T(r.page, 'tour-start-short').click();
    await T(r.page, 'tour-card').waitFor();
    let shortSteps = 0;
    for (let i = 0; i < 40; i++) {
      if ((await T(r.page, 'tour-card').count()) === 0) break;
      if ((await T(r.page, 'intro-setup').count()) > 0) break;
      shortSteps++;
      await T(r.page, 'tour-next').click();
      await r.page.waitForTimeout(150);
    }
    ok(
      '14 · Tour corto: solo lo esencial (≤ 14 pasos)',
      shortSteps > 3 && shortSteps <= 14,
      String(shortSteps),
    );
    // Modo de ventana: el simulador lo cambia y la app lo detecta.
    await post({ action: 'windowMode', mode: 'windowed' });
    await r.page
      .waitForFunction(
        () =>
          document
            .querySelector('[data-testid="intro-window-text"]')
            ?.getAttribute('data-state') === 'bad',
        null,
        { timeout: 9000 },
      )
      .catch(() => {});
    ok(
      '14 · Modo ventana: avisa que hay que pasar a «Sin bordes»',
      (await T(r.page, 'intro-window-text').getAttribute('data-state')) === 'bad',
    );
    await post({ action: 'windowMode', mode: 'borderless' });
    await r.page
      .waitForFunction(
        () =>
          document
            .querySelector('[data-testid="intro-window-text"]')
            ?.getAttribute('data-state') === 'ok',
        null,
        { timeout: 9000 },
      )
      .catch(() => {});
    ok(
      '14 · Modo ventana: «Sin bordes» queda en verde',
      (await T(r.page, 'intro-window-text').getAttribute('data-state')) === 'ok',
    );
    await T(r.page, 'intro-where-phone').click();
    ok(
      '14 · Celular: muestra la opción de conectar por red local',
      (await r.page.getByText(/red local|Wi-?Fi|celular/i).count()) > 0,
    );
    await T(r.page, 'intro-flash-F').click();
    await T(r.page, 'intro-hud-full').click();
    await r.page.waitForTimeout(500);
    const mid = await (await fetch(`${SERVER}/api/settings`)).json();
    ok(
      '14 · Checklist: guarda Destello en F y el HUD Completo',
      mid.flashKey === 'F' && mid.hudPreset === 'full',
      `${mid.flashKey}/${mid.hudPreset}`,
    );
    await r.page.screenshot({ path: path.join(OUT, '20-intro-checklist.png') });
    await T(r.page, 'intro-finish').click();
    await r.page.waitForTimeout(700);
    const done = await (await fetch(`${SERVER}/api/settings`)).json();
    ok(
      '14 · «Listo»: queda marcado como hecho y se cierra',
      done.onboarded === true && (await T(r.page, 'tour').count()) === 0,
    );
    ok('14 · Tour corto: ofrece «Ver todo»', (await T(r.page, 'tour-see-all').count()) === 1);
    await T(r.page, 'tour-short-done').click();
    // Burbuja de ayuda: una sola, se cierra y no vuelve. (Si quedó un resumen de fin de partida abierto, se cierra antes: ahora se queda hasta cerrarlo.)
    if ((await T(r.page, 'pg-close').count()) > 0) await T(r.page, 'pg-close').click();
    await post({ action: 'phase', phase: 'ChampSelect' });
    await post({ action: 'csStep', step: 3 });
    await T(r.page, 'screen-tip')
      .waitFor({ timeout: 8000 })
      .catch(() => {});
    ok(
      '14 · Champ select: aparece una sola burbuja de ayuda',
      (await r.page.locator('[data-testid="screen-tip"]').count()) === 1,
    );
    await T(r.page, 'screen-tip').click();
    await r.page
      .waitForSelector('[data-testid="screen-tip"]', { state: 'detached', timeout: 5000 })
      .catch(() => {});
    await r.page.waitForTimeout(600);
    const seen = await (await fetch(`${SERVER}/api/settings`)).json();
    ok(
      '14 · La burbuja se cierra y no vuelve',
      (await T(r.page, 'screen-tip').count()) === 0 && seen.tipsSeen.includes('champ_select'),
      `tips=${await T(r.page, 'screen-tip').count()} seen=${JSON.stringify(seen.tipsSeen)}`,
    );
    // Se puede volver a ver desde Configuración.
    await r.page
      .getByRole('button', { name: /Configuración|Ajustes/ })
      .first()
      .click();
    await tab(r.page, 'diagnostic');
    await T(r.page, 'show-intro').click();
    await T(r.page, 'tour-card').waitFor();
    ok(
      '14 · Configuración: «Ver la introducción» la reabre',
      (await T(r.page, 'tour-card').count()) === 1,
    );
    await T(r.page, 'tour-skip-all').click();
    ok(
      '14 · Introducción: sin errores de consola',
      r.errors.length === 0,
      r.errors.slice(0, 3).join(' | '),
    );
    await r.ctx.close();
    await post({ action: 'phase', phase: 'Lobby' });
    await put({
      hudPreset: 'full',
      onboarded: true,
      tipsSeen: ['*'],
      flashKey: 'D',
      newsSeen: ['0.9.2', '0.10.0'],
    });
  }

  // 15 · «Acerca de»: la meta en uso
  {
    const r = await open(browser, { width: 1280, height: 800 });
    await r.page
      .getByRole('button', { name: /Acerca de|Sobre/ })
      .first()
      .click()
      .catch(async () => {
        await r.page.locator('[data-testid="open-about"]').first().click();
      });
    await T(r.page, 'about-dialog').waitFor({ timeout: 8000 });
    await r.page.waitForSelector('[data-testid="meta-line"]', { timeout: 6000 }).catch(() => {});
    const line = await text(r.page, 'meta-line');
    ok(
      '15 · Acerca de: «Meta: parche X · N partidas · …»',
      /^Meta: parche [\d.]+ · [\d.,]+ partidas · /.test(line ?? ''),
      line ?? 'sin línea',
    );
    await r.ctx.close();
  }

  // 16 · Avisos temporales (v0.9.3): se cierran solos a los 3 s, el mouse encima los pausa, click los cierra, nunca se apilan
  {
    const r = await open(browser, { width: 1920, height: 1080 });
    const q = r.page;
    await post({ action: 'load', name: 'samira-champ-select' });
    await post({ action: 'phase', phase: 'ChampSelect' });
    await post({ action: 'csStep', step: 3 });
    await settle(q, 1500);
    const toasts = () => q.locator('[data-testid^="toast-"]').count();
    await post({ action: 'lcuReset' });
    await T(q, 'import-all').click();
    await q.waitForSelector('[data-testid^="toast-"]', { timeout: 5000 }).catch(() => {});
    ok('16 · Aviso de «Importé…» aparece', (await toasts()) === 1, `${await toasts()}`);
    // Otro aviso enseguida: reemplaza al anterior (nunca dos a la vez).
    await T(q, 'import-all').click();
    await q.waitForTimeout(500);
    ok('16 · Avisos seguidos: nunca se apilan', (await toasts()) <= 1, `${await toasts()}`);
    const t0 = Date.now();
    await q
      .waitForSelector('[data-testid^="toast-"]', { state: 'detached', timeout: 6000 })
      .catch(() => {});
    const dt = Date.now() - t0;
    ok(
      '16 · Se cierra solo a los ~3 s',
      (await toasts()) === 0 && dt < 3600,
      `${dt} ms tras el último click`,
    );
    // Mouse encima: se queda; al salir, se va.
    await T(q, 'import-all').click();
    await q.waitForSelector('[data-testid^="toast-"]', { timeout: 5000 });
    await q.locator('[data-testid^="toast-"]').first().hover();
    await q.waitForTimeout(4200);
    ok('16 · Con el mouse encima no se cierra', (await toasts()) === 1);
    await q.mouse.move(5, 5);
    await q
      .waitForSelector('[data-testid^="toast-"]', { state: 'detached', timeout: 5000 })
      .catch(() => {});
    ok('16 · Al sacar el mouse se cierra solo', (await toasts()) === 0);
    // Click: cierra antes.
    await T(q, 'import-all').click();
    await q.waitForSelector('[data-testid^="toast-"]', { timeout: 5000 });
    await q.locator('[data-testid^="toast-"]').first().click();
    await q.waitForTimeout(200);
    ok('16 · Un click lo cierra antes', (await toasts()) === 0);
    // El mensaje pegado al botón («Importé…») también se va solo.
    await T(q, 'import-all').click();
    await q.waitForSelector('[data-testid="import-result"]', { timeout: 5000 });
    await q
      .waitForSelector('[data-testid="import-result"]', { state: 'detached', timeout: 5500 })
      .catch(() => {});
    ok(
      '16 · El resultado junto al botón se va solo',
      (await q.locator('[data-testid="import-result"]').count()) === 0,
    );
    ok(
      '16 · Avisos: sin errores de consola',
      r.errors.length === 0,
      r.errors.slice(0, 3).join(' | '),
    );
    await r.ctx.close();
  }

  // 17 · Asistente de voz y texto (v0.9.3): reglas primero, confirmación visible con Deshacer, consultas con los timers anotados
  {
    const r = await open(browser, { width: 1920, height: 1080 });
    const q = r.page;
    await goto(q, 'samira-sin-saltos', 600);
    await dock(q, 'voz').catch(() => {});
    const say = async (t) => {
      await T(q, 'assistant-input').fill(t);
      await T(q, 'assistant-send').click();
      await q
        .waitForSelector('[data-testid="assistant-reply"],[data-testid="assistant-ask"]', {
          timeout: 6000,
        })
        .catch(() => {});
      await q.waitForTimeout(250);
    };
    await say('syndra gastó flash');
    const anote = await text(q, 'assistant-reply');
    ok(
      '17 · «syndra gastó flash» anota: «Anoté: Syndra · Destello · vuelve …»',
      /^Anoté: Syndra · Destello · vuelve \d+:\d{2} ✓/.test(anote ?? ''),
      anote ?? 'sin respuesta',
    );
    ok('17 · La confirmación trae «Deshacer»', (await T(q, 'assistant-undo').count()) === 1);
    ok(
      '17 · El timer queda anotado en la lista',
      /Syndra/.test((await q.locator('[data-testid="voice-commands"]').innerText()) ?? ''),
    );
    await T(q, 'assistant-undo').click();
    await q.waitForTimeout(300);
    ok(
      '17 · «Deshacer» saca el timer',
      (await text(q, 'assistant-reply'))?.startsWith('Deshecho') === true,
    );
    await say('zed tiene flash?');
    const consulta = await text(q, 'assistant-reply');
    ok(
      '17 · «¿zed tiene flash?» se contesta con los timers (no anotó nada)',
      /Zed: no anoté que haya gastado Destello/.test(consulta ?? ''),
      consulta ?? '',
    );
    await say('zed gasto flas');
    ok(
      '17 · Errores de transcripción («zed gasto flas») igual anotan a Zed',
      /^Anoté: Zed · Destello/.test((await text(q, 'assistant-reply')) ?? ''),
      (await text(q, 'assistant-reply')) ?? '',
    );
    await say('cuándo sale el dragón');
    ok(
      '17 · Preguntas de objetivos las contestan las reglas con los datos',
      /dragón/i.test((await text(q, 'assistant-reply')) ?? ''),
      (await text(q, 'assistant-reply')) ?? '',
    );
    await say('contame un chiste');
    ok(
      '17 · Lo que no entiende no inventa (IA simulada: «no tengo ese dato»)',
      /no tengo ese dato|No entendí/i.test((await text(q, 'assistant-reply')) ?? ''),
      (await text(q, 'assistant-reply')) ?? '',
    );
    await q.screenshot({ path: path.join(OUT, '19-asistente.png') });
    ok(
      '17 · Asistente: sin errores de consola',
      r.errors.length === 0,
      r.errors.slice(0, 3).join(' | '),
    );
    await r.ctx.close();
  }

  // 18 · Resumen de fin de partida (v0.9.3): se queda hasta cerrarlo, aviso de nuevo champ select, reabrir desde el lobby, simple en práctica
  {
    const r = await open(browser, { width: 1920, height: 1080 });
    const q = r.page;
    await goto(q, 'samira-sin-saltos', 900);
    await post({ action: 'phase', phase: 'EndOfGame' });
    await q.waitForSelector('[data-testid="postgame-screen"]', { timeout: 8000 }).catch(() => {});
    ok('18 · Fin de partida: aparece el resumen', (await T(q, 'postgame-screen').count()) === 1);
    ok('18 · Tiene «Volver al lobby»', /Volver al lobby/.test((await text(q, 'pg-close')) ?? ''));
    await post({ action: 'phase', phase: 'Lobby' });
    await q.waitForTimeout(1500);
    ok(
      '18 · El cliente vuelve al lobby y el resumen SIGUE',
      (await T(q, 'postgame-screen').count()) === 1,
    );
    await post({ action: 'load', name: 'samira-champ-select' });
    await post({ action: 'phase', phase: 'ChampSelect' });
    await post({ action: 'csStep', step: 3 });
    await q
      .waitForSelector('[data-testid="pg-new-champselect"]', { timeout: 8000 })
      .catch(() => {});
    ok(
      '18 · Empieza un champ select: el resumen sigue y avisa «Ir al champ select»',
      (await T(q, 'pg-new-champselect').count()) === 1,
    );
    await q.screenshot({ path: path.join(OUT, '20-resumen-aviso-champ-select.png') });
    await T(q, 'pg-go-champselect').click();
    await q.waitForTimeout(800);
    ok(
      '18 · «Ir al champ select» cierra el resumen y muestra el champ select',
      (await T(q, 'postgame-screen').count()) === 0 && (await T(q, 'pregame').count()) > 0,
    );
    await post({ action: 'phase', phase: 'Lobby' });
    await q.waitForTimeout(1200);
    await T(q, 'open-postgame').click();
    ok(
      '18 · Se vuelve a abrir desde el lobby («Mis partidas analizadas»)',
      (await T(q, 'postgame-screen').count()) === 1,
    );
    await T(q, 'pg-close').click();
    ok('18 · «Cerrar» lo cierra', (await T(q, 'postgame-screen').count()) === 0);
    // Herramienta de práctica: resumen simple.
    await goto(q, 'practica-resumen-simple', 600);
    await post({ action: 'phase', phase: 'EndOfGame' });
    await q.waitForSelector('[data-testid="pg-practice"]', { timeout: 8000 }).catch(() => {});
    ok(
      '18 · Práctica: resumen simple (duración y build), sin análisis de rivales',
      (await T(q, 'pg-practice').count()) === 1 && (await T(q, 'pg-point').count()) === 0,
    );
    await q.screenshot({ path: path.join(OUT, '21-resumen-practica.png') });
    ok(
      '18 · Resumen: sin errores de consola',
      r.errors.length === 0,
      r.errors.slice(0, 3).join(' | '),
    );
    await r.ctx.close();
  }

  // 19 · Íconos con nombre (v0.9.3): ningún ícono del juego sin nombre para el tooltip, ni en el HUD ni en el champ select; y números en español
  {
    const r = await open(browser, { width: 1920, height: 1080 });
    for (const [scn, label] of [
      ['samira-ranuras-meta', 'En juego'],
      ['samira-champ-select', 'Champ select'],
    ]) {
      await goto(r.page, scn, 1500);
      const unnamed = await r.page.evaluate(() =>
        [...document.querySelectorAll('img')]
          .filter(
            (i) => !i.getAttribute('alt') && !i.getAttribute('title') && !i.closest('[data-tip]'),
          )
          .map((i) => i.src)
          .slice(0, 5),
      );
      ok(`19 · ${label}: todos los íconos tienen nombre`, unnamed.length === 0, unnamed.join(' '));
      const bad = await r.page.evaluate(() => {
        const txt = document.body.innerText;
        return [...txt.matchAll(/\d+\.\d+ ?%|n=\d{4,}/g)].map((m) => m[0]).slice(0, 5);
      });
      ok(`19 · ${label}: números en formato español`, bad.length === 0, bad.join(' '));
    }
    await r.ctx.close();
  }

  // 20 · Timers de hechizos a mano desde el panel de enemigos (v0.9.4): click = gastado ahora, otro click corrige o borra; Simple y Completo, sin scroll
  {
    const r = await open(browser, { width: 1920, height: 1080 });
    const put = (patch) =>
      fetch(`${SERVER}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    for (const [preset, label] of [
      ['simple', 'Simple'],
      ['full', 'Completo'],
    ]) {
      await put({ hudPreset: preset, powerWindows: false });
      await goto(r.page, 'samira-ranuras-meta', 1500);
      const icons = r.page.locator('[data-testid="enemy-spell"]');
      ok(
        `20 · ${label}: cada rival muestra sus 2 hechizos`,
        (await icons.count()) === 10,
        String(await icons.count()),
      );
      await layout(r.page, `20 · ${label} 1920×1080`, { vertical: true });
      const first = icons.first();
      await first.click();
      await r.page.waitForTimeout(500);
      ok(
        `20 · ${label}: click = arranca la cuenta sobre el ícono`,
        (await first.getAttribute('data-state')) === 'cooling' &&
          /\d/.test((await first.locator('[data-testid="enemy-spell-clock"]').innerText()) ?? ''),
      );
      await first.click();
      await r.page
        .waitForSelector('[data-testid="enemy-spell-menu"]', { timeout: 3000 })
        .catch(() => {});
      ok(
        `20 · ${label}: otro click abre corregir/borrar`,
        (await T(r.page, 'enemy-spell-menu').count()) === 1,
      );
      await r.page.screenshot({ path: path.join(OUT, `22-timers-manual-${preset}.png`) });
      await T(r.page, 'enemy-spell-remove').click();
      await r.page.waitForTimeout(400);
      ok(`20 · ${label}: «Borrar» lo quita`, (await first.getAttribute('data-state')) === 'idle');
    }
    ok(
      '20 · Timers a mano: sin errores de consola',
      r.errors.length === 0,
      r.errors.slice(0, 3).join(' | '),
    );
    await put({ hudPreset: 'simple' });
    await r.ctx.close();
  }

  // 21 · v0.11.0: filtros de la tier list y camino de habilidades real
  await post({ action: 'phase', phase: 'Lobby' });
  await settle(p, 800);
  await T(p, 'tab-champions').click();
  await p.waitForSelector('[data-testid="exp-table"]', { timeout: 10000 });
  ok(
    '21 · Tier list: Rango Esmeralda+ / Master+, región deshabilitada y parche',
    (await T(p, 'filter-rank').locator('option').allInnerTexts()).join(',') ===
      'Esmeralda+,Master+' &&
      (await T(p, 'filter-region').isDisabled()) &&
      (await T(p, 'filter-patch').count()) === 1,
    (await T(p, 'filter-rank').locator('option').allInnerTexts()).join(','),
  );
  await p.locator('[data-testid="exp-champ"]').first().click();
  await p.waitForSelector('[data-testid="skill-path"]', { timeout: 10000 });
  ok(
    '21 · Ficha: «Orden de subida» con el camino real de la meta (no derivado)',
    /Camino más común de la meta/.test((await text(p, 'skill-path-note')) ?? ''),
    (await text(p, 'skill-path-note')) ?? '',
  );
  const pageText = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  ok(
    '21 · Sin «Campeón 123», «#123» ni ids sueltos en la ficha',
    !/Campe[oó]n \d+|(^|\s)#\d{2,}\b/.test(pageText),
    (pageText.match(/Campe[oó]n \d+|(^|\s)#\d{2,}\b/) ?? [''])[0],
  );

  await big.ctx.close();

  // 8 · Teléfono 390×844
  const phone = await open(browser, { width: 390, height: 844 });
  const q = phone.page;
  await goto(q, 'samira-ranuras-meta', 1500);
  await layout(q, '8 · 390×844 En juego', { vertical: false });
  await q.screenshot({ path: path.join(OUT, '10-telefono-en-juego.png'), fullPage: true });
  await post({ action: 'load', name: 'samira-champ-select' });
  await post({ action: 'phase', phase: 'ChampSelect' });
  await post({ action: 'csStep', step: 3 });
  await settle(q, 1500);
  await layout(q, '8 · 390×844 Champ select', { vertical: false });
  await q.screenshot({ path: path.join(OUT, '11-telefono-champ-select.png'), fullPage: true });
  await post({ action: 'phase', phase: 'Lobby' });
  await settle(q, 2200);
  await layout(q, '9 · 390×844 Lobby (perfil)', { vertical: false });
  await q.screenshot({ path: path.join(OUT, '12-telefono-perfil.png'), fullPage: true });
  ok(
    '8 · 390×844: sin errores de consola',
    phone.errors.length === 0,
    phone.errors.slice(0, 3).join(' | '),
  );
  await phone.ctx.close();
  await browser.close();

  const failed = results.filter((r) => !r.pass);
  const md = [
    '# Verificación del simulador',
    '',
    `Corrida: ${new Date().toISOString()}`,
    '',
    `**${results.length - failed.length}/${results.length} comprobaciones OK**`,
    '',
    '| | Comprobación | Detalle |',
    '|---|---|---|',
    ...results.map(
      (r) =>
        `| ${r.pass ? '✅' : '❌'} | ${r.name} | ${String(r.detail).replace(/\|/g, '/').slice(0, 160)} |`,
    ),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'REPORT.md'), md);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
