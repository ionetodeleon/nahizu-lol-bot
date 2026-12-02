/**
 * IA FALSA para el simulador: responde como un endpoint OpenAI-compatible (`/chat/completions`) con un objeto que cumple el JSON Schema
 * que pide la app (elige siempre la primera opción permitida, o sea la del motor). Sirve para ver el estado "IA usada" sin gastar ni tener key.
 */
type Schema = {
  type?: string;
  enum?: unknown[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
};

export function valueFor(name: string, s: Schema, state: { taken: Set<unknown> }): unknown {
  if (s.enum && s.enum.length > 0) {
    const free = s.enum.find((v) => !state.taken.has(v)) ?? s.enum[0];
    return free;
  }
  switch (s.type) {
    case 'integer':
      return 0;
    case 'number':
      return 0.8;
    case 'boolean':
      return true;
    case 'string':
      return name === 'reason'
        ? '[IA simulada] Coincide con la mejor opción del motor para este momento de la partida.'
        : `[IA simulada] ${name}`;
    case 'array': {
      const out: unknown[] = [];
      const item = s.items;
      if (item?.enum) for (const v of item.enum.slice(1, 6)) out.push(v);
      else if (item) out.push(valueFor(name, item, state));
      return out;
    }
    case 'object':
      return objectFor(s);
    default:
      return null;
  }
}

export function objectFor(s: Schema): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const state = { taken: new Set<unknown>() };
  for (const [k, v] of Object.entries(s.properties ?? {})) {
    const val = valueFor(k, v, state);
    out[k] = val;
    if (v.enum) state.taken.add(val);
  }
  return out;
}

/** Cuerpo de respuesta de `POST /chat/completions` a partir del pedido. */
export function fakeCompletion(body: unknown): unknown {
  const req = body as {
    model?: string;
    response_format?: { json_schema?: { schema?: Schema } };
  };
  const schema = req.response_format?.json_schema?.schema;
  const content = schema ? JSON.stringify(objectFor(schema)) : '{}';
  return {
    id: 'sim-1',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: req.model ?? 'sim',
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
    usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 },
  };
}
