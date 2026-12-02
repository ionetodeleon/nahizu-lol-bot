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
packages/shared Tipos, schemas zod y lógica pura compartida (diff de snapshots, motor: ThreatProfile, candidatos, scoring, compras).
fixtures/       Snapshots (champselect, livegame) para el modo MOCK.
data/           Caché de Data Dragon, SQLite (caché de la API de Riot + meta), settings. Ignorado por git.
docs/           PLAN.md, DECISIONS.md
```

Flujo en partida: `LCU WS` → fase → (`InProgress`) → `Live Client poll 1s` → diff → eventos tipados
→ motor determinístico (`ThreatProfile`, candidatos, scoring, plan de compra) → [meta: estadísticas reales] → [LLM: elige entre candidatas] → WS → web.

## Fases

### ✅ Fase 1 — Scaffold, tooling, shared schemas, Data Dragon

### ✅ Fase 2 — LCU (lockfile + WS), gameflow, champ select, UI de estados, cambio de LLM a cliente OpenAI-compatible

### ✅ Fase 3 — Live Client API, diff de eventos, mock y record

Detección del modo de juego (`gameMode`): solo la Grieta (`CLASSIC`, mapa 11) recibe recomendaciones; la Herramienta de práctica y el
resto muestran el modo y un aviso. Subidas de nivel seguidas se agrupan en un evento.

### ✅ Fase 4 — Motor determinístico (`packages/shared/src/engine`)

- `ThreatProfile`: reparto AD/AP/verdadero, curación, escudos, control duro, armadura/RM acumuladas, tanques, asesinos, críticos, amenaza
  principal, rival de línea, lectura por enemigo. Interfaz `MetaProvider` para enchufar estadísticas reales (fase 5).
- Candidatos (legendarios y botas) válidos para el campeón: rol por clase/daño, `requiredChampion`, no repetidos ni con pasivas en conflicto.
- Scoring heurístico con motivos trazables, progreso de componentes, plan de compra con el oro actual y 6 espacios de inventario, motivo en es_MX.
- Conectado al pipeline: el server emite `item_recommendation` y `threat_profile` por WS (fuente `heuristic`).

### Fase 5 — Meta data (NUEVA)

**0. Settings persistentes** (infraestructura previa; ver fase 7): archivo/SQLite en `data/` con `region` (plataforma, por defecto `la2`),
`flashKey` y `autoImport`. API `GET/PUT /api/settings` + evento WS. La región alimenta al `RiotClient`.

**Cliente Riot compartido** (lo reutiliza el scouting): `RiotClient` con `bottleneck` (20 req/1 s y 100 req/2 min por host de región),
cola con prioridades, `Retry-After` en 429, reintentos con backoff, caché SQLite con TTL. _Hoy no existe: se construye acá._
La key es **personal** (aprobada, no vence) con esos mismos límites.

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
- winrate de cada legendario **según el perfil de la composición enemiga** (AP pesado, AD pesado, tanques, curación…), comparado con su
  winrate base. Se etiqueta con el `ThreatProfile` del motor (fase 4).
- **Tamaño mínimo de muestra** (`META_MIN_SAMPLE`): cada estadística lleva `games` y flag `reliable`; la UI muestra `n` y parche.
- **Fallback**: si el parche actual no alcanza la muestra → parche anterior, con aviso visible en la UI.
- Ranking con límite inferior de Wilson (evita que una muestra chica con 100 % gane a una grande con 56 %).
- Se enchufa al motor como `MetaProvider` (los datos reales pesan sobre la heurística).

### Fase 6 — Capa LLM (OpenAI-compatible)

- Cliente `openai` (npm) con `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` (Groq + `openai/gpt-oss-120b` por defecto).
- **El LLM elige entre las top N candidatas de la meta** (con winrate, pickrate y muestra) y las justifica; la validación rechaza cualquier id
  fuera de la lista. Salida estructurada `response_format: json_schema` (o JSON mode + zod, 1 reintento), 429 con `Retry-After`,
  caída a la heurística/meta pura si falla o no hay key. Debounce 3 s, caché por hash, ~1 llamada / 20 s, log de tokens.
- Historial de cambios de recomendación ("min 14: cambió a … porque compraron …") y procedencia del dato (parche, n, fallback).

### Fase 7 — Champ select e importación al cliente

- Runas desde la meta (top N páginas completas → LLM elige), validador estricto + reparación a página por defecto, hechizos,
  ítems iniciales, orden de habilidades. Aviso en la UI si los datos son del parche anterior.
- **Runas**: `POST /lol-perks/v1/pages` (borra la página de la app `LoL Coach – <Campeón>` o la editable más vieja si no hay lugar) y la deja actual.
- **Hechizos**: `PATCH /lol-champ-select/v1/session/my-selection` con `spell1Id` / `spell2Id`. Setting `flashKey` (`D` | `F`, por defecto `D`,
  editable desde la UI): si el par recomendado incluye Destello, va en la tecla elegida y el otro hechizo en la restante
  (Destello + Prender con Destello en `F` → Prender en `D`, Destello en `F`). Función pura `arrangeSpells` con tests.
- **Item set**: la build recomendada como item set en `/lol-item-sets/v1/item-sets/{summonerId}/sets` (el endpoint reemplaza el objeto completo:
  se lee, se agrega/actualiza el set `LoL Coach – <Campeón>` y se vuelve a escribir sin tocar los sets del usuario), para verla en la tienda del juego.
- **Un solo botón "Importar todo"** (runas + hechizos + item set) y un **switch de auto-importar al bloquear campeón**; al activarlo pide
  confirmación y cada importación automática deja un aviso visible ("Importé runas, hechizos e item set de Yone").
- **Settings persistentes** (store de la fase 5): `flashKey`, `autoImport`, `region`.

### Fase 8 — Scouting

- `account-v1`, `league-v4`, maestría, `match-v5`, `spectator-v5` con el `RiotClient` de la fase 5. Etiquetas (OTP, Primera vez, En racha, Smurf probable…).
  Solo con nombres visibles; nada de des-anonimizar champ select.

### Fase 9 — Pulido y rediseño de la UI

Criterio de diseño (acordado con el usuario; la captura de referencia es un _mockup_: se respeta la jerarquía y el layout, no los valores):

1. **El próximo ítem es el protagonista**: tarjeta grande con el **ícono real de Data Dragon** (grande), nombre es_MX, barra de oro
   ("1.240 / 2.800 de oro · te faltan 1.560") y bloque **"Comprá ahora: …"** (con lo que sobra de oro).
2. **Conexiones = puntitos discretos** en una esquina (LCU / Live / Riot / LLM), con el estado en tooltip. Fuera las tarjetas grandes de estado.
3. **Sin pastillas de fase**: título contextual en una línea, p. ej. `Yone · nivel 11 · min 18:42` (en lobby/champ select, el contexto que corresponda).
4. **Color solo con significado**: dorado = comprar/acción, rojo = amenaza, verde = ventaja. Nada decorativo.
5. **"Resto de la build"**: slots con el ícono real de cada ítem; **completados llenos, pendientes punteados**.
6. **Equipo enemigo** en una fila al pie: campeón, KDA, etiqueta ("Amenaza", "Tanque") y chips de rasgos
   ("62 % daño mágico", "2 tanques", "Poca curación").
7. **Champ select**: splash art del campeón de fondo (Data Dragon) con capa oscura para mantener el contraste.
8. **Tipografía**: números en **Geist** o **Space Grotesk** (tabulares).
9. Pensada para 1920×1080 en el monitor secundario, tema oscuro, alto contraste, sin scroll en partida; animación sutil al cambiar la recomendación;
   sonido opcional (apagado por defecto); panel lateral plegable de scouting.

- README en español, script de inicio para Windows, empaquetado (Electron/Tauri queda como fase futura opcional).

## Backlog v2 (sin implementar)

Ideas acordadas para después de la fase 9. Todas respetan las reglas de Riot (solo información que el jugador ya ve; solo recomendar).

- **Build personal con mis partidas**: aprender de mi historial (`match-v5` con mi PUUID) qué ítems/runas me funcionan a mí con cada campeón y
  mezclarlo con la meta (con muestra mínima y aviso cuando es poca).
- **Ventanas de poder contra el rival de línea**: cuándo mi campeón es más fuerte que el rival según nivel y cantidad de ítems completos
  (p. ej. "tu pico: 3er ítem ≈ min 22 · jugá seguro"). Sale de los datos de la meta, no de información oculta.
- **Optimizador de compra al volver a base**: con el oro disponible, proponer el mejor gasto (componente/ítem completo, pociones, centinela de control),
  incluyendo qué "sobra" y cuándo conviene esperar a otra vuelta.
- **Ficha del matchup en champ select**: winrate histórico del cruce, ítems/runas que mejor funcionan en ese enfrentamiento y consejos clave.
- **Acceso desde el celular por red local con QR**: servidor opt-in en la LAN (nunca expuesto por defecto), con token y código QR en la UI.
- **Avisos por voz opcionales (Web Speech API)**: leer en voz alta "comprá X ahora" o "volvió a base"; apagado por defecto, con volumen y cooldown.
- **Análisis post-partida en 3 puntos**: resumen corto al terminar (qué salió bien, qué corregir, qué probar la próxima).
- **Anti-tilt**: detectar rachas negativas y sugerir una pausa o cambiar de cola; sin juzgar, con umbrales configurables.
- **Modo dúo**: recomendaciones coordinadas con el compañero de línea/jungla (sinergias, ítems de utilidad, timings), si ambos usan la app.

## Reglas de Riot (transversales)

No mostrar información oculta (CD de hechizos/ultis enemigas, des-anonimizar champ select), no automatizar inputs, solo recomendar.
Importar runas, hechizos y item sets al cliente está permitido. Solo API oficial (nada de scraping). La key de Riot es personal (no vence)
y está sujeta a los límites 20 req/1 s y 100 req/2 min.
