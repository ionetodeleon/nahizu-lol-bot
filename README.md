# Nahizu Sensei

Asistente de runas e ítems en tiempo real para League of Legends (LAS), pensado para un segundo monitor. UI en es_MX.

> En construcción por fases — ver [`docs/PLAN.md`](docs/PLAN.md) y [`docs/DECISIONS.md`](docs/DECISIONS.md).
> El README completo (requisitos, key de Riot, segundo monitor, limitaciones y reglas de Riot) llega en la fase 8.

## Requisitos

- **Node 22.13 o más nuevo** (`node --version`). Usa el SQLite que ya trae Node: no hace falta instalar Visual Studio, Python ni compilar nada.
- **pnpm** (`npm i -g pnpm`).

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

## Meta data: estadísticas reales del parche

Las builds y runas **no** salen del conocimiento de la IA (no conoce el parche actual): salen de partidas reales de Challenger / Grandmaster / Master recolectadas
con la API oficial de Riot (nada de scrapear otros sitios).

```bash
# .env:  RIOT_API_KEY=...   (opcional: META_PLATFORMS=la2,kr  META_CHAMPIONS=Yone,Ahri)
pnpm meta:collect    # se puede dejar corriendo horas; Ctrl+C guarda y sale; al volver a correrlo continúa
pnpm meta:status     # qué hay en la base y qué tan confiable es
pnpm meta:aggregate  # recalcula los agregados (rara vez hace falta)
```

- Respeta los límites de Riot (20 pedidos/1 s y 100/2 min por **región de routing**; usa 18 y 95) con una cola de ventana deslizante y prioridades: lo que ves en pantalla va antes que el recolector.
  `la2` y `na1` comparten la cola de `americas`; `kr` usa la de `asia`. Cada plataforma tiene su propio trabajador, **en paralelo**.
- **Con `META_CHAMPIONS` filtra por maestría**: antes de bajar partidas de un jugador, 1 pedido (`champion-mastery-v4`, top 5) decide si juega esos campeones; solo se bajan las partidas de los que sí, los **OTP primero**.
  El resultado se guarda (también el de los que no sirven) y se reevalúa cada 7 días o si cambiás los campeones. Sin `META_CHAMPIONS` se recolecta todo.
- No pide de más: la lista de partidas de cada jugador viene del más nuevo al más viejo, así que al aparecer una de un parche anterior se corta el resto, y `startTime` se ajusta solo al final del parche anterior. Siempre `queue=420`.
- El progreso muestra el avance por campeón contra la muestra mínima: `Yone 12/30 (MIDDLE) · Samira 7/30 (BOTTOM)`.
- Cada partida nueva con tus campeones cuesta ~2 pedidos (detalle + timeline). Solo ranked solo/duo del **parche vigente** (según Data Dragon); sin duplicados (por `matchId`); sin nombres ni puuids en las filas de partidas.
- Cada estadística lleva su cantidad de partidas; por debajo de `META_MIN_SAMPLE` no se usa. Si el parche actual no alcanza, la app usa el anterior y **te avisa**; mientras tanto la tarjeta muestra `Meta: 12/30 partidas`.
- Datos en `data/nahizu-sensei.sqlite` (se comparte con el server).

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
