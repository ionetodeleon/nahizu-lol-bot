/* eslint-disable */
// Comprueba, DENTRO de la ventana principal de la app empaquetada (WebView2 con depuración remota, solo en CI), que el catálogo de Data Dragon
// cargó: campeones con nombre, imágenes que cargan de verdad y ningún id sin nombre (`#81`). Uso: node scripts/cdp-check.mjs <puerto-cdp>
const port = process.argv[2] ?? '9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
  try {
    return await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  } catch {
    return [];
  }
}
let page;
for (let i = 0; i < 90 && !page; i++) {
  page = (await targets()).find((t) => t.type === 'page' && /tauri\.localhost|^tauri:/.test(t.url));
  if (!page) await sleep(1000);
}
if (!page) {
  console.log(JSON.stringify({ error: 'no encontré la ventana principal por CDP', targets: await targets() }));
  process.exit(2);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = () => rej(new Error('no abrió el WebSocket de CDP'));
});
let n = 0;
const pending = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) pending.get(d.id)(d);
};
const send = (method, params = {}) =>
  new Promise((res) => {
    const id = ++n;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });

// Corre en la página: espera el catálogo, baja un ícono de cada tipo y revisa el DOM.
const probe = `(async () => {
  const port = window.__NAHIZU_PORT__;
  const base = 'http://127.0.0.1:' + port;
  const out = { port, errors: [] };
  const getJson = async (p) => { const r = await fetch(base + p); if (!r.ok) throw new Error(p + ' → HTTP ' + r.status); return r.json(); };
  let champs = [];
  for (let i = 0; i < 60; i++) {
    try { champs = await getJson('/api/ddragon/es_MX/champions'); if (champs.length > 100) break; } catch (e) { out.lastFetchError = String(e); }
    await new Promise((r) => setTimeout(r, 1000));
  }
  out.champions = champs.length;
  const ezreal = champs.find((c) => c.key === 81);
  out.ezreal = ezreal ? ezreal.name : null;
  const items = await getJson('/api/ddragon/es_MX/items?lite=1').catch((e) => { out.errors.push(String(e)); return []; });
  const trees = await getJson('/api/ddragon/es_MX/runes').catch((e) => { out.errors.push(String(e)); return []; });
  const spells = await getJson('/api/ddragon/es_MX/spells').catch((e) => { out.errors.push(String(e)); return []; });
  out.items = items.length; out.trees = trees.length; out.spells = spells.length;
  const load = (url) => new Promise((res) => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = url; });
  const urls = [ezreal && ezreal.icon, items[0] && items[0].icon, spells[0] && spells[0].icon, trees[0] && trees[0].icon].filter(Boolean);
  out.images = [];
  for (const u of urls) out.images.push({ url: u, ok: await load(u) });
  await new Promise((r) => setTimeout(r, 3000));
  out.domImages = document.images.length;
  out.brokenDomImages = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.src).map((i) => i.src).slice(0, 10);
  out.unnamedIds = (document.body.innerText.match(/#\\d{2,}/g) || []).slice(0, 10);
  return out;
})()`;
const r = await send('Runtime.evaluate', { expression: probe, awaitPromise: true, returnByValue: true });
console.log(JSON.stringify(r.result?.result?.value ?? r, null, 1));
ws.close();
