# LoL Coach

Asistente de runas e ítems en tiempo real para League of Legends (LAS), pensado para un segundo monitor. UI en es_MX.

> En construcción por fases — ver [`docs/PLAN.md`](docs/PLAN.md) y [`docs/DECISIONS.md`](docs/DECISIONS.md).
> El README completo (requisitos, key de Riot, segundo monitor, limitaciones y reglas de Riot) llega en la fase 8.

## Desarrollo rápido

```bash
pnpm install
cp .env.example .env
pnpm dev          # server :4000 + web :3000
pnpm typecheck && pnpm lint && pnpm test
pnpm ddragon:sync  # descarga/cachea Data Dragon (es_MX + en_US)
pnpm ddragon:audit # revisa la clasificación de ítems contra datos reales
pnpm lcu:check     # prueba la conexión con el cliente de LoL (abierto)
```

Uso diario: `pnpm build && pnpm start`.

## LLM (opcional)

Cualquier endpoint OpenAI-compatible, configurable en `.env`: `LLM_BASE_URL` (por defecto Groq), `LLM_API_KEY`, `LLM_MODEL`
(por defecto `openai/gpt-oss-120b`). Sin `LLM_API_KEY` la app usa solo la heurística. Se implementa en la fase 5.
