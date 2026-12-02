# Proyecto: Nahizu Sensei — asistente de runas e ítems en tiempo real (segundo monitor)

Sos un ingeniero senior full-stack. Vas a construir desde cero, en este repo vacío, una app de escritorio-local para League of Legends que corre en una PC Windows y se ve en un **segundo monitor** (no es overlay). Recomienda **runas, hechizos, ítems iniciales y la build completa, adaptándose en vivo** a lo que compran los enemigos, y muestra el perfil de los rivales. Es para uso personal, región **LAS (la2)**, y todo el texto de la UI va en **español latinoamericano con la terminología oficial de LoL es_MX** (nombres de ítems, runas y habilidades tal cual los muestra el cliente en ese idioma).

Antes de escribir código: leé todo este documento, armá un plan por fases en `docs/PLAN.md`, y después ejecutá fase por fase. Al terminar cada fase: typecheck, lint, tests en verde y un commit con mensaje claro. No me preguntes cosas que puedas decidir con criterio; anotá las decisiones en `docs/DECISIONS.md`.

---

## 1. Stack y estructura

- Monorepo **pnpm workspaces**, TypeScript estricto (`strict: true`, `noUncheckedIndexedAccess: true`) en todo.
- `apps/server` — Node 22 + **Fastify** + `ws`. Proceso de larga duración: habla con el cliente de LoL, la Live Client API, la API de Riot y el LLM. Expone REST + WebSocket a la web.
- `apps/web` — **Next.js 15 (App Router)** + Tailwind + componentes propios. Solo UI; nunca toca APIs de Riot ni keys directamente.
- `packages/shared` — tipos y schemas **zod** compartidos (estado de partida, eventos WS, recomendaciones).
- `pnpm dev` levanta server y web juntos (concurrently/turbo). `pnpm build && pnpm start` para uso diario.
- Vitest para tests, ESLint + Prettier. `.env.example` documentado. Nada de secretos en el repo.

## 2. Fuentes de datos (todas oficiales)

### 2.1 LCU — API local del cliente

- Credenciales: leer el `lockfile` (`C:\Riot Games\League of Legends\lockfile`, formato `name:pid:port:password:protocol`). Ruta configurable por env. Fallback: leer los argumentos del proceso `LeagueClientUx.exe` (`--app-port`, `--remoting-auth-token`) con PowerShell `Get-CimInstance Win32_Process`.
- Auth Basic `riot:<password>`, HTTPS con certificado autofirmado: usar un `undici.Agent` con `rejectUnauthorized: false` **solo** para `127.0.0.1`, nunca global.
- Usar el **WebSocket de la LCU** (WAMP: enviar `[5, "OnJsonApiEvent"]`) en vez de polling para:
  - `/lol-gameflow/v1/gameflow-phase` (None, Lobby, ChampSelect, InProgress, EndOfGame, etc.)
  - `/lol-champ-select/v1/session`
- Endpoints a usar: `/lol-summoner/v1/current-summoner`, `/lol-gameflow/v1/session`, `/lol-perks/v1/pages`, `/lol-perks/v1/currentpage`, `/lol-perks/v1/inventory`, `/lol-item-sets/v1/item-sets/{summonerId}/sets`.
- Reconexión automática con backoff cuando el cliente se cierra/abre. Detectar si el cliente no está corriendo y mostrarlo en la UI.

### 2.2 Live Client Data API — durante la partida

- `GET https://127.0.0.1:2999/liveclientdata/allgamedata`, polling cada 1 s solo cuando la fase sea `InProgress`. Durante la pantalla de carga devuelve error/404: tratarlo como "cargando", no como fallo.
- De acá salen: jugador activo (oro actual, nivel, stats, runas), todos los jugadores (campeón, equipo, ítems, nivel, KDA, hechizos), eventos y tiempo de partida.
- Detectar **cambios** entre snapshots (enemigo compró/vendió ítem, subiste de nivel, moriste, volviste a base cuando sube tu oro gastable y estás en fuente) y emitirlos como eventos tipados.

### 2.3 Data Dragon / Community Dragon

- Bajar al arrancar la última versión (`versions.json`) y cachear en disco: `champion.json`, `item.json`, `runesReforged.json`, `summoner.json` en **`es_MX`** y también en `en_US` (para el prompt del LLM, si conviene).
- Ítems: filtrar los comprables en Grieta del Invocador (`maps["11"] === true`, `gold.purchasable`, no ocultos), clasificar en componentes / botas / legendarios. Guardar árbol `from`/`into` para calcular qué componente comprar con el oro actual.
- Íconos desde Data Dragon. Cache local con invalidación por versión de parche.

### 2.4 API pública de Riot (perfiles)

- Key en `RIOT_API_KEY` (solo en server). Plataforma `la2`, región de routing `americas`.
- `account-v1` (Riot ID ⇄ PUUID), `league-v4` entries by PUUID (rango, LP, W/L), `champion-mastery-v4`, `match-v5` (últimas ~20 ranked para winrate reciente, campeón más jugado, rachas), `spectator-v5` como alternativa para obtener la partida activa.
- **Rate limiting** obligatorio (key de dev: 20 req/1 s y 100 req/2 min): cola con `bottleneck`, respetar `Retry-After` en 429, cache en SQLite (`better-sqlite3`) con TTL (rango 10 min, partidas 1 h, maestría 1 día).

## 3. Motor de recomendaciones

Diseño en dos capas: **determinística primero, LLM después**. El LLM nunca inventa IDs: elige de listas válidas que le damos.

### 3.1 Análisis determinístico (`packages/shared` o `apps/server/src/engine`)

A partir del estado de partida calcular un `ThreatProfile` del equipo enemigo:

- Reparto de daño estimado AD / AP / verdadero (por campeón vía tags + ítems comprados).
- Cantidad de curación (→ heridas graves), escudos, CC duro, tanques/armadura/RM acumulada (→ penetración), asesinos con burst (→ Ángel/Zhonya/Fajín), críticos (→ ítems anti-crítico).
- Amenaza principal (más oro/kills) y rival de línea.
- Candidatos: legendarios válidos para el campeón del jugador (por clase/tags y por los ítems que ya tiene), excluyendo los que ya posee o duplicados únicos. Puntuar heurísticamente cada candidato contra el `ThreatProfile`.
- Calcular "próxima compra posible" con el oro actual usando el árbol de componentes y "te faltan X de oro" para el ítem objetivo.
- Todo esto con tests unitarios y fixtures.

### 3.2 Capa LLM (OpenAI-compatible, Groq por defecto)

- Cliente `openai` npm configurable por env: `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Default Groq (`https://api.groq.com/openai/v1`, `openai/gpt-oss-120b`). Key solo en server.
- **Salida estructurada** con `response_format: json_schema` (o JSON mode), validada con zod; si falla, reintentar una vez y si no, caer a la heurística. Manejar 429 respetando `Retry-After`.
- El LLM **solo elige entre candidatas con estadísticas** (ver fase Meta data), nunca fuera de esa lista.
- Input compacto: campeón y nivel del jugador, oro, ítems propios, por enemigo (campeón, ítems, KDA, nivel), `ThreatProfile`, lista de candidatos válidos con IDs y nombres es_MX, minuto de partida.
- Output de ítems: `nextItemId`, `buyNowIds` (lo que conviene comprar ya con el oro actual), `pathIds` (resto de la build en orden), `reason` (≤ 2 frases en es_MX, directo, sin relleno), `confidence`.
- **Cuándo llamar**: cambio de inventario enemigo relevante, vuelta a base, muerte del jugador, o botón manual "Recalcular". Debounce de 3 s, cache por hash del estado relevante, máximo ~1 llamada cada 20 s salvo botón manual. Loguear costo/tokens por partida.
- Sin API key → la app funciona igual con la heurística sola (modo offline).

### 3.3 Runas y pre-partida (champ select)

- Cuando el jugador bloquea campeón (y ya se ve el campeón rival de línea si está disponible), generar: página de runas, hechizos de invocador, ítems iniciales y orden de habilidades.
- Runas: el LLM elige **solo entre IDs de `runesReforged`**; validar estrictamente: 1 runa clave + 3 runas del árbol principal (una por fila), 2 runas del árbol secundario (filas distintas, árbol distinto al principal), 3 fragmentos de estadística válidos por fila. Si es inválida, reparar o caer a una página por defecto por campeón.
- Botón **"Importar al cliente"**: si se alcanzó el límite de páginas, borrar la página editable creada por la app (nombrarla `Nahizu Sensei – <Campeón>`) o la más vieja editable; `POST /lol-perks/v1/pages` y dejarla como actual. Opcional: importar también un item set al cliente.
- Toggle de auto-importar al bloquear campeón.

## 4. Scouting de rivales

- Mostrar perfiles **solo cuando los nombres ya son visibles en el juego** (pantalla de carga / en partida). En champ select de ranked los nombres están ocultos: **no** intentar des-anonimizarlos por ningún medio.
- Por jugador: rango + LP, winrate de la temporada, maestría y partidas recientes con ese campeón, winrate reciente, racha. Etiquetas calculadas: `OTP`, `Primera vez con el campeón`, `En racha`, `Racha negativa`, `Smurf probable` (nivel bajo + winrate alto), etc.
- Cargar en segundo plano sin bloquear la UI de ítems; los ítems son la prioridad.

## 5. Reglas de Riot (no negociables)

- No mostrar información que el juego no le da al jugador: nada de cooldowns automáticos de hechizos de invocador o definitivas enemigas, nada de timers deducidos de datos ocultos, nada de des-anonimizar champ select.
- No automatizar acciones dentro de la partida (comprar, inputs). Solo recomendar.
- Importar runas/item sets al cliente está permitido.
- Documentar esto en el README.

## 6. UI (segundo monitor)

- Pensada para 1920×1080 a pantalla completa en el monitor secundario, tema oscuro, alto contraste, legible de reojo. Nada de scroll en la vista en partida.
- Estados: cliente cerrado → lobby → selección de campeones → cargando → en partida → post-partida. Indicador de conexión (LCU / Live API / Riot API / LLM).
- **Champ select**: campeón propio y rival de línea, página de runas recomendada con íconos, hechizos, ítems iniciales, orden de habilidades, botón Importar.
- **En partida** (prioridad visual de arriba a abajo):
  1. Tarjeta grande "Próximo ítem" con ícono, nombre es_MX, barra de oro ("te faltan 450 de oro") y "Comprá ahora: …".
  2. Resto de la build en orden.
  3. Motivo en una línea.
  4. Fila del equipo enemigo: campeón, ítems actuales, etiquetas de amenaza (AP pesado, mucha curación, etc.).
  5. Historial compacto de cambios de recomendación ("min 14: cambió a Fuerza de la Naturaleza porque compraron …").
- Panel lateral plegable con scouting de rivales.
- Animación sutil cuando cambia la recomendación. Sonido opcional desactivado por defecto.

## 7. Desarrollo sin tener el LoL abierto

- **Modo mock** (`MOCK=1`): el server reproduce fixtures grabados (`fixtures/champselect/*.json`, `fixtures/livegame/*.json`) como si fueran en vivo, con una línea de tiempo (enemigos que compran ítems, oro que sube).
- Herramienta `pnpm record` que, con el juego abierto, graba snapshots reales de LCU y Live API a `fixtures/` para usarlos después.
- Incluir al menos un fixture de Yone mid contra composición con mucho AP y uno contra composición AD/tanque.

## 8. Calidad

- Tests: parser del lockfile, diff de snapshots, `ThreatProfile`, scoring de ítems, cálculo de componentes con oro, validador de runas (casos válidos e inválidos), parsing de la salida del LLM.
- Logs estructurados (pino), errores de red tratados sin romper la UI.
- README en español: requisitos, cómo sacar la key de Riot, `.env`, cómo abrirlo en el segundo monitor, modo mock, limitaciones.

## 9. Fases sugeridas

1. Scaffold del monorepo, tooling, shared schemas, Data Dragon cacheado.
2. Conexión LCU (lockfile + WS) y gameflow; UI de estados.
3. Live Client API + diff de eventos + modo mock y `record`.
4. Motor determinístico + tests.
5. Capa LLM para ítems + UI en partida.
6. Champ select: runas, validación e importación al cliente.
7. Scouting con API de Riot + rate limiting + cache.
8. Pulido de UI, README y empaquetado (script de inicio en Windows; Electron/Tauri queda como fase futura opcional).

Arrancá por la fase 1.

---

## 10. Cambios posteriores al prompt original

### Orden de fases actualizado

1. Scaffold · 2. LCU · 3. Live Client API + mock + `record` · 4. Motor determinístico · **5. Meta data** · 6. LLM · 7. Champ select · 8. Scouting · 9. Pulido + rediseño · **10. Empaquetado Tauri + releases**.

### Fase Meta data (nueva)

- Las builds y runas **no salen del conocimiento del LLM** (no conoce el parche actual).
- Recolector con la Riot API (key **Personal**, aprobada, 20/1s y 100/2min, cola compartida con el scouting): `league-v4` Challenger/GM/Master de la2 (configurable para sumar kr/na1) → `match-v5`, solo ranked solo/duo del parche actual. Dedup por matchId. `pnpm meta:collect`, filtro opcional `META_CHAMPIONS`.
- Agregación en SQLite por campeón + rol + parche: páginas de runas, runas clave, fragmentos, hechizos, iniciales, botas, orden de los 3 primeros legendarios, orden de habilidades, y winrate de cada legendario según el `ThreatProfile` enemigo. Ranking por límite inferior de Wilson y muestra mínima visible en la UI. Sin datos suficientes → parche anterior + aviso.
- Nada de scraping de u.gg/op.gg ni otros sitios.

### Fase 7 (champ select), agregados

- **Hechizos de invocador:** importarlos con `PATCH /lol-champ-select/v1/session/my-selection` (`spell1Id`/`spell2Id`), respetando el setting `FLASH_KEY=D|F` (default D, editable en la UI).
- **Item set** de la build recomendada importado al cliente (`/lol-item-sets/v1/item-sets/{summonerId}/sets`).
- **Botón "Importar todo"** (runas + hechizos + item set) y switch de auto-importar al bloquear campeón, con confirmación en la UI.
- **Settings persistentes:** tecla de Flash, auto-importar, región, hotkeys.

### Práctica

- Detectar la Herramienta de práctica (`gameMode`/`gameData`) y mostrarlo; ahí no recomendar contra enemigos. Agrupar subidas de nivel consecutivas en un solo evento.

### Fase 9: rediseño de la UI

- El próximo ítem es el protagonista: ícono grande de Data Dragon, barra de oro, "Comprá ahora: … · sobran X".
- Estados de conexión → puntitos discretos en una esquina. Sin pastillas de fase: título contextual ("Yone · nivel 11 · min 18:42").
- Color solo con significado: dorado = comprar, rojo = amenaza, verde = ventaja.
- "Resto de la build" con íconos reales (completados llenos, pendientes punteados). Tarjeta "Ventana de poder". Fila del equipo enemigo con chips de amenaza ("62% daño mágico", "2 tanques").
- Champ select con splash art del campeón de fondo y capa oscura. Números en Geist o Space Grotesk.

### Fase 10: empaquetado y publicación (todo gratis)

- **Tauri 2.** Server de Node como sidecar compilado (pkg o Node SEA), web exportada estática dentro del webview, arranque con un click sin terminal.
- **Pantalla de configuración** para las keys (Riot, LLM), guardadas localmente, nunca en el repo ni dentro del `.exe`.
- **Build del instalador `.exe`** con GitHub Actions en el repo privado.
- **Releases en un repo público separado** (`ionetodeleon/nahizu-lol-bot-releases`), publicados desde Actions con un token fine-grained con permiso solo de escritura de contenido sobre ese repo, guardado como secret en el repo privado (decime el nombre exacto del secret que necesitás).
- **Auto-update** con el updater de Tauri apuntando a ese repo público (generá el par de claves del updater y decime dónde guardar la privada como secret).
- **`.exe` sin firma:** documentá en el README cómo pasar el aviso de SmartScreen ("Más información" → "Ejecutar de todas formas").
- **README para mis amigos:** descarga, primer arranque, cómo sacar su key gratis de Groq, dónde pegar las keys, el LoL en modo sin bordes.
- No hace falta Rust en mi PC: todo se compila en Actions.

---

## 11. Backlog v2 (no implementar hasta terminar las fases 1–9)

1. **Build personal con mis partidas:** mi winrate por runa e ítem con cada campeón, además del meta de alto elo.
2. **Ventanas de poder:** línea de tiempo de mi pico (nivel 6, ítems) contra el del rival de línea, con "tradeá" / "jugá seguro".
3. **Optimizador de compra al volver a base:** qué comprar exactamente con el oro actual y cuánto sobra.
4. **Ficha del matchup en champ select:** 3–4 líneas con habilidades clave del rival, niveles en los que pega fuerte y cuándo tradear, basado en datos.
5. **Celular como segundo monitor:** web accesible en la red local con QR.
6. **Avisos por voz opcionales** (Web Speech API): "Syndra compró Zhonya, cambiá a Fauces".
7. **Análisis post-partida en 3 puntos:** mi build contra la recomendada, CS/min contra el promedio de mi elo, 3 cosas para mejorar.
8. **Anti-tilt:** con 3 derrotas seguidas sugiere cortar.
9. **Modo dúo:** ver las recomendaciones de un amigo.
10. **Timers de hechizos enemigos por voz** (el último del backlog):
    - Push-to-talk con hotkey global configurable → speech-to-text (Whisper en Groq `whisper-large-v3-turbo` con la misma `LLM_API_KEY`; fallback Web Speech API es-419).
    - Parser de campeón (nombres de la partida actual + apodos por rol: "jungla", "sup", "mid", "top", "adc") y hechizo (sinónimos: flash/f, tp, ignite/encender, heal/curar, barrera, extenuación, limpiar, castigo).
    - Afirmación ("jhin gastó flash") → registra directo. Pregunta ("¿jhin gastó flash?") → queda **pendiente** con el timestamp de la pregunta; se confirma con una hotkey (usa el timestamp original) y se descarta con otra hotkey o solo a los 15 s. Se muestra como "pendiente" en la UI.
    - Timer con el minuto de la Live API, ajustado por Botas jonias de la lucidez visibles en los ítems del enemigo.
    - Confirmación visual y por voz opcional cuando vuelve el hechizo, y texto copiable para el chat ("jhin no f 14:32").
    - Solo mi micrófono: nada de capturar audio del sistema ni de Discord. Nunca mandar inputs al juego ni trackear cooldowns automáticamente (reglas de Riot).
    - Opcional con la migración a Tauri: overlay chico (ventana transparente siempre encima, juego sin bordes, sin inyección) que muestre los timers.
