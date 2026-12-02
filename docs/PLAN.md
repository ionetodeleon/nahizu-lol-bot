# Plan por fases — LoL Coach

Asistente local de runas e ítems para League of Legends (LAS / `la2`), pensado para un segundo monitor.
UI en español latinoamericano (es_MX). Solo recomienda: no automatiza nada dentro de la partida.

Criterio de cierre de cada fase: `pnpm typecheck`, `pnpm lint`, `pnpm test` en verde + un commit.

## Principio de datos (decidido con el usuario)

**Las builds y las runas NO salen del conocimiento del LLM** (no conoce el parche actual). Salen de datos reales del parche
vigente, recolectados con la API oficial de Riot (fase "Meta data"). El LLM solo **elige entre candidatas con estadísticas** y las
justifica; nunca propone nada fuera de esa lista. Sin datos suficientes: se cae al parche anterior (y la UI lo avisa) y, en última
instancia, a la heurística determinística. Prohibido scrapear u.gg / op.gg u otros sitios.

## Arquitectura

```
apps/server     Node 22 + Fastify + ws. LCU, Live Client API, Riot API, SQLite, LLM. REST + WS hacia la web.
apps/web        Next.js 15 (App Router) + Tailwind. Solo UI; habla únicamente con apps/server.
packages/shared Tipos, schemas zod y lógica pura compartida (diff de snapshots, ThreatProfile, scoring).
fixtures/       Snapshots (champselect, livegame) para el modo MOCK.
data/           Caché de Data Dragon, SQLite (caché de la API de Riot + meta). Ignorado por git.
docs/           PLAN.md, DECISIONS.md
```

Flujo en partida: `LCU WS` → fase → (`InProgress`) → `Live Client poll 1s` → diff → eventos tipados
→ motor determinístico (`ThreatProfile`, candidatos desde la **meta**, scoring) → LLM (elige entre candidatas) → WS → web.

## Fases

### ✅ Fase 1 — Scaffold, tooling, shared schemas, Data Dragon

### ✅ Fase 2 — LCU (lockfile + WS), gameflow, champ select, UI de estados, cambio de LLM a cliente OpenAI-compatible

### Fase 3 — Live Client API, diff de eventos, mock y record _(en curso)_

- Polling 1 s solo en `InProgress`; 404/error en carga = "cargando". Estado `liveApi`: `idle` (sin partida) → `connecting` → `connected`.
- `diffSnapshots` puro → eventos tipados (compra/venta propia y enemiga, nivel, muerte, respawn, vuelta a base). Mejoras de Ornn y
  componentes fusionados no cuentan como compra/venta.
- `MOCK=1`: reproduce fixtures con línea de tiempo por el **mismo pipeline** que el modo real. `pnpm record` graba snapshots reales
  (anonimizados por defecto). Fixtures: Yone mid vs AP y vs AD/tanque.
- Panel mínimo en partida para ver snapshot y eventos (la UI final es de la fase 8).

### Fase 4 — Motor determinístico

- `ThreatProfile` (AD/AP/verdadero, curación, escudos, CC, tanques, burst, crit), candidatos por clase/ítems/`requiredChampion`,
  scoring heurístico, próxima compra con oro y componentes. Interfaz `MetaProvider` opcional para enchufar estadísticas (fase 5).
- El `ThreatProfile` vive en `packages/shared`: lo reutiliza la agregación de la meta para etiquetar la composición enemiga.

### Fase 5 — Meta data (NUEVA)

**Cliente Riot compartido** (lo reutiliza el scouting): `RiotClient` con `bottleneck` (20 req/1 s y 100 req/2 min por host de región),
cola con prioridades, `Retry-After` en 429, reintentos con backoff, caché SQLite con TTL. _Hoy no existe: se construye acá._

**Recolector** — `pnpm meta:collect` (long-running, reanudable, Ctrl+C limpio):

1. `league-v4` Challenger / Grandmaster / Master de `la2` (configurable: `META_PLATFORMS=la2,kr,na1`, `META_TIERS`).
2. `match-v5` por jugador: solo ranked solo/duo (`queue=420`) y del **parche actual** (`info.gameVersion` → `mayor.menor`).
   Dedup por `matchId` (se consulta la DB antes de pedir el detalle). Se descartan remakes (< 5 min).
3. Timeline solo si la partida tiene algún campeón de interés (`META_CHAMPIONS=Yone,Ahri,…`, opcional) → orden de habilidades,
   ítems iniciales y orden de compra.

- Rutas: `la2`/`na1` → `americas`, `kr` → `asia`. Limitador por host. Sin guardar nombres ni puuids en las filas de partidas.
- Comandos auxiliares: `pnpm meta:status` (conteos y cobertura por campeón/rol/parche), `pnpm meta:aggregate`.

**Agregación SQLite** por `(parche, campeón, rol)`:

- winrate / pickrate de **páginas de runas completas**, runas clave, fragmentos, hechizos, ítems iniciales, botas, **orden de los 3 primeros
  legendarios**, orden de habilidades.
- winrate de cada legendario **según el perfil de la composición enemiga** (AP pesado, AD pesado, tanques, curación…), comparado con su winrate base.
- **Tamaño mínimo de muestra** (`META_MIN_SAMPLE`): cada estadística lleva `games` y flag `reliable`; la UI muestra `n` y parche.
- **Fallback**: si el parche actual no alcanza la muestra → parche anterior, con aviso visible en la UI.
- Ranking con límite inferior de Wilson (evita que una muestra chica con 100 % gane a una grande con 56 %).

### Fase 6 — Capa LLM (OpenAI-compatible)

- Cliente `openai` (npm) con `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` (Groq + `openai/gpt-oss-120b` por defecto).
- **El LLM elige entre las top N candidatas de la meta** (con winrate, pickrate y muestra) y las justifica; la validación rechaza cualquier id
  fuera de la lista. Salida estructurada `response_format: json_schema` (o JSON mode + zod, 1 reintento), 429 con `Retry-After`,
  caída a la heurística/meta pura si falla o no hay key. Debounce 3 s, caché por hash, ~1 llamada / 20 s, log de tokens.
- UI en partida: próximo ítem, build, motivo, enemigos, historial, y procedencia del dato (parche, n, fallback).

### Fase 7 — Champ select

- Runas desde la meta (top N páginas completas → LLM elige), validador estricto + reparación, hechizos, ítems iniciales, orden de habilidades.
- Importación al cliente (páginas de runas, item set opcional), auto-importar. Aviso en UI si los datos son del parche anterior.

### Fase 8 — Scouting

- `account-v1`, `league-v4`, maestría, `match-v5`, `spectator-v5` con el `RiotClient` de la fase 5. Etiquetas (OTP, Primera vez, En racha, Smurf probable…).
  Solo con nombres visibles; nada de des-anonimizar champ select.

### Fase 9 — Pulido

- UI final 1920×1080, animaciones, sonido opcional, README en español, script de inicio para Windows.

## Reglas de Riot (transversales)

No mostrar información oculta (CD de hechizos/ultis enemigas, des-anonimizar champ select), no automatizar inputs, solo recomendar.
Importar runas/item sets al cliente está permitido. Solo API oficial (nada de scraping). Dev key: vence cada 24 h.
