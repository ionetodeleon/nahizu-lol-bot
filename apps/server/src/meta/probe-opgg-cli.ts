/**
 * `pnpm meta:probe-opgg [campeón] [posición]` — SONDA: consulta el MCP oficial de OP.GG (https://mcp-api.op.gg/mcp) y muestra
 * qué datos devuelve (builds, runas, hechizos, ranuras, contra qué enemigos). No guarda nada ni toca la meta: sirve para decidir
 * si vale la pena usarlo como fuente. Ejemplo: `pnpm meta:probe-opgg SAMIRA ADC`.
 */
const URL_MCP = process.env.OPGG_MCP_URL ?? 'https://mcp-api.op.gg/mcp';
const champion = (process.argv[2] ?? 'SAMIRA').toUpperCase();
const position = (process.argv[3] ?? 'ADC').toLowerCase();
const out = (s = '') => process.stdout.write(`${s}\n`);

let session: string | undefined;
let id = 0;

async function rpc(method: string, params: unknown, notify = false): Promise<unknown> {
  const res = await fetch(URL_MCP, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(session ? { 'Mcp-Session-Id': session } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', ...(notify ? {} : { id: ++id }), method, params }),
    signal: AbortSignal.timeout(30_000),
  });
  session = res.headers.get('mcp-session-id') ?? session;
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  if (notify || !text.trim()) return null;
  const json = text.includes('data:')
    ? text
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .filter(Boolean)
        .pop()
    : text;
  const msg = JSON.parse(json ?? 'null') as { result?: unknown; error?: { message: string } };
  if (msg.error) throw new Error(msg.error.message);
  return msg.result;
}

try {
  await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'nahizu-probe', version: '0' },
  });
  await rpc('notifications/initialized', {}, true);
  const tools = (await rpc('tools/list', {})) as {
    tools: Array<{ name: string; description?: string; inputSchema?: unknown }>;
  };
  out(`Herramientas (${tools.tools.length}):`);
  for (const t of tools.tools.filter((x) => x.name.startsWith('lol_'))) out(`  - ${t.name}`);
  const tool = tools.tools.find((t) => t.name === 'lol_get_champion_analysis');
  if (tool) {
    out('\nParámetros de lol_get_champion_analysis:');
    out(JSON.stringify(tool.inputSchema, null, 2));
  }
  const call = (await rpc('tools/call', {
    name: 'lol_get_champion_analysis',
    arguments: {
      game_mode: 'ranked',
      champion,
      position,
      lang: 'es_MX',
      desired_output_fields: ['data'],
    },
  })) as { content?: Array<{ text?: string }> };
  const text = call.content?.map((c) => c.text ?? '').join('\n') ?? '';
  out(`\nRespuesta para ${champion} ${position} (${text.length} caracteres). Primeros 4000:`);
  out(text.slice(0, 4000));
} catch (err) {
  out(`No pude consultar el MCP: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
export {};
