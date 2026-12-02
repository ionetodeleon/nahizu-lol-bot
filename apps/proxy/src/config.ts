/** Configuración del proxy (variables de entorno de Vercel). Todo con valores por defecto sensatos para un grupo chico de amigos. */
export interface ProxyConfig {
  /** Kill switch: con `PROXY_DISABLED=1` todo responde 503 sin tocar Riot ni la IA. */
  disabled: boolean;
  riotApiKey: string | undefined;
  llmApiKey: string | undefined;
  llmBaseUrl: string;
  /** Modelos de IA permitidos (la app pide uno y el proxy rechaza otros: así nadie usa tu key para cualquier cosa). */
  llmModels: string[];
  llmMaxTokens: number;
  /** Ventanas de Riot por región de routing: `[pedidos, segundos]`. Por defecto un poco por debajo de la key personal (20/1 s y 100/2 min). */
  riotLimits: Array<[number, number]>;
  /** Cuotas por código (se pueden cambiar por código con `proxy:invite`). */
  defaultRiotPerMin: number;
  defaultLlmPerDay: number;
  /** Topes globales (suma de todos los códigos). */
  globalRiotPerMin: number;
  globalLlmPerDay: number;
  /** Versión mínima de la app que atiende el proxy (`MIN_APP_VERSION`, por ejemplo `0.3.1`). Por debajo contesta 426 "Actualizá para seguir usando Nahizu Sensei". Vacío = sin mínimo. */
  minAppVersion: string | undefined;
  /** Minutos de diferencia con UTC para decidir cuándo empieza "el día" (LAS = −180). */
  tzOffsetMin: number;
}

const num = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : d;
};

function limits(v: string | undefined): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const part of (v ?? '18/1,90/120').split(',')) {
    const [a, b] = part.split('/').map(Number);
    if (a && b && a > 0 && b > 0) out.push([a, b]);
  }
  return out.length
    ? out
    : [
        [18, 1],
        [90, 120],
      ];
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ProxyConfig {
  return {
    disabled: env.PROXY_DISABLED === '1' || env.PROXY_DISABLED === 'true',
    riotApiKey: env.RIOT_API_KEY || undefined,
    llmApiKey: env.LLM_API_KEY || undefined,
    llmBaseUrl: (env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
    llmModels: (env.LLM_MODELS || 'openai/gpt-oss-120b')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    llmMaxTokens: num(env.LLM_MAX_TOKENS, 2000),
    riotLimits: limits(env.RIOT_LIMITS),
    defaultRiotPerMin: num(env.DEFAULT_RIOT_PER_MIN, 40),
    defaultLlmPerDay: num(env.DEFAULT_LLM_PER_DAY, 400),
    globalRiotPerMin: num(env.GLOBAL_RIOT_PER_MIN, 90),
    globalLlmPerDay: num(env.GLOBAL_LLM_PER_DAY, 3000),
    minAppVersion: env.MIN_APP_VERSION?.trim() || undefined,
    tzOffsetMin:
      Number.isFinite(Number(env.QUOTA_TZ_OFFSET_MIN ?? '')) && env.QUOTA_TZ_OFFSET_MIN
        ? Number(env.QUOTA_TZ_OFFSET_MIN)
        : -180,
  };
}
