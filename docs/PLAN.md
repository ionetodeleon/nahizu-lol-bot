# Plan por fases — LoL Coach

Asistente local de runas e ítems para League of Legends (LAS / `la2`), pensado para un segundo monitor.
UI en español latinoamericano (es_MX). Solo recomienda: no automatiza nada dentro de la partida.

Criterio de cierre de cada fase: `pnpm typecheck`, `pnpm lint`, `pnpm test` en verde + un commit.

## Arquitectura

```
apps/server     Node 22 + Fastify + ws. LCU, Live Client API, Riot API, LLM, SQLite. REST + WS hacia la web.
apps/web        Next.js 15 (App Router) + Tailwind. Solo UI; habla únicamente con apps/server.
packages/shared Tipos y schemas zod (estado de partida, eventos WS, recomendaciones, Data Dragon normalizado).
fixtures/       Snapshots grabados (champselect, livegame) para el modo MOCK.
docs/           PLAN.md, DECISIONS.md
```

Flujo: `LCU WS` → fase de gameflow → (`InProgress`) → `Live Client poll 1s` → diff de snapshots → eventos tipados
→ motor determinístico (`ThreatProfile`, candidatos, scoring) → capa LLM (opcional) → WS → web.

## Fases

### Fase 1 — Scaffold, tooling, schemas compartidos, Data Dragon

- Monorepo pnpm, TS estricto (`strict`, `noUncheckedIndexedAccess`), ESLint flat config, Prettier, Vitest.
- `packages/shared`: schemas zod de Data Dragon normalizado (ítems, campeones, runas, hechizos), estado de partida, eventos WS, recomendaciones.
- `apps/server`: config por env (zod), logger pino, cliente Data Dragon con caché en disco por versión (es_MX + en_US),
  normalización/clasificación de ítems (componentes / botas / legendarios, árbol from/into), endpoints `/api/health`, `/api/ddragon/*`.
- `apps/web`: Next 15 + Tailwind, página mínima de estado.
- `.env.example`, `.gitignore`, `pnpm dev` / `pnpm build && pnpm start`.

### Fase 2 — LCU

- Parser de lockfile (+ fallback PowerShell `Get-CimInstance`), `undici.Agent` con TLS laxo solo para 127.0.0.1.
- WS WAMP (`OnJsonApiEvent`), gameflow-phase, champ-select session, reconexión con backoff, cliente cerrado detectado.
- UI: estados (cliente cerrado → lobby → champ select → cargando → en partida → post-partida) + indicadores de conexión.

### Fase 3 — Live Client API, diff de eventos, mock, record

- Polling 1 s solo en `InProgress`; 404/error en carga = "cargando".
- Diff de snapshots → eventos tipados (compra/venta enemiga, nivel, muerte, vuelta a base).
- Modo `MOCK=1` con línea de tiempo; `pnpm record`; fixtures Yone mid vs AP y vs AD/tanque.

### Fase 4 — Motor determinístico

- `ThreatProfile`, candidatos por clase/ítems, scoring, próxima compra con oro y componentes. Tests con fixtures.

### Fase 5 — Capa LLM de ítems + UI en partida

- Cliente `openai` (npm) contra un endpoint OpenAI-compatible (`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`; Groq + `openai/gpt-oss-120b` por defecto).
  Salida estructurada con `response_format: json_schema` (o JSON mode + validación zod, 1 reintento), manejo de 429 con `Retry-After`,
  caída a heurística si falla o no hay key, debounce/cache/rate-limit, log de tokens por partida.
- UI en partida: próximo ítem, build, motivo, enemigos, historial.

### Fase 6 — Champ select

- Runas (validador estricto + reparación + default por campeón), hechizos, ítems iniciales, orden de habilidades.
- Importación al cliente (páginas de runas, item set opcional), auto-importar.

### Fase 7 — Scouting

- account-v1, league-v4, mastery, match-v5, spectator-v5 con `bottleneck`, `Retry-After`, caché SQLite con TTL.
- Etiquetas (OTP, Primera vez, En racha, Smurf probable…). Solo con nombres visibles.

### Fase 8 — Pulido

- UI final para 1920×1080, animaciones, sonido opcional, README en español, script de inicio para Windows.

## Reglas de Riot (transversales)

No mostrar información oculta (CD de hechizos/ultis enemigas, des-anonimizar champ select), no automatizar inputs,
solo recomendar. Importar runas/item sets al cliente está permitido.

---

Estado: fases 1 y 2 completas. Cambio de LLM a cliente OpenAI-compatible (Groq por defecto) aplicado en la fase 2.
