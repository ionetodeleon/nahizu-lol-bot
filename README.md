# Nahizu Sensei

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

## Probar sin el juego (modo mock)

```bash
# .env:  MOCK=1   (opcional: MOCK_SCENARIO=yone-mid-vs-ad-tank  MOCK_SPEED=4  MOCK_LOOP=1)
pnpm dev
```

Reproduce lobby → champ select → cargando → partida → fin con fixtures de `fixtures/`, por el mismo camino que usa el cliente real.
Incluye `yone-mid-vs-ap` y `yone-mid-vs-ad-tank` (sintéticos; `pnpm fixtures:build` los regenera).

## Grabar tus propias partidas

Con el cliente abierto, en otra terminal: `pnpm record` (opciones: `--name`, `--interval 5000`, `--keep-names`).
Graba champ select y partida a `fixtures/` **anonimizados**; Ctrl+C guarda y sale. Después: `MOCK=1 MOCK_SCENARIO=<nombre>`.

## LLM (opcional)

Cualquier endpoint OpenAI-compatible, configurable en `.env`: `LLM_BASE_URL` (por defecto Groq), `LLM_API_KEY`, `LLM_MODEL`
(por defecto `openai/gpt-oss-120b`). Sin `LLM_API_KEY` la app usa solo la heurística. Se implementa en la fase 5.

## Aviso legal

Nahizu Sensei no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie involucrado oficialmente en la producción o administración de las
propiedades de Riot Games. Riot Games y todas las propiedades asociadas son marcas comerciales o marcas registradas de Riot Games, Inc.
