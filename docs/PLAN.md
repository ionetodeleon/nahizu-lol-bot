# Plan por fases — Nahizu Sensei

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

### ✅ Fase 5 — Meta data

Implementada: settings persistentes, base SQLite con migraciones, `RiotClient` con cola de ventana deslizante, recolector (`meta:collect`), agregación, `MetaProvider` conectado al motor y
procedencia (parche, muestra, fallback) en la UI. **Pendiente de verificar con una corrida real** de `pnpm meta:collect` (ver DECISIONS 69–76).

**0. Settings persistentes** (infraestructura previa; ver fase 7): archivo/SQLite en `data/` con `region` (plataforma, por defecto `la2`),
`flashKey`, `autoImport` y `hotkeys` (para el backlog). API `GET/PUT /api/settings` + evento WS. La región alimenta al `RiotClient`.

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

### Fase 6 — Capa LLM (OpenAI-compatible) _(implementada; se reajusta a la estructura de builds, ver DECISIONS 97+)_

- Cliente `openai` (npm) con `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` (Groq + `openai/gpt-oss-120b` por defecto).
- **El LLM elige entre las top N candidatas de la meta** (con winrate, pickrate y muestra) y las justifica; la validación rechaza cualquier id
  fuera de la lista. Salida estructurada `response_format: json_schema` (o JSON mode + zod, 1 reintento), 429 con `Retry-After`,
  caída a la heurística/meta pura si falla o no hay key. Debounce 3 s, caché por hash, ~1 llamada / 20 s, log de tokens.
- Historial de cambios de recomendación ("min 14: cambió a … porque compraron …") y procedencia del dato (parche, n, fallback).
- **Registro por partida en SQLite** (alimenta el análisis post-partida del backlog): por cada recomendación, el minuto, el oro, el próximo ítem, los motivos del motor
  (`reasons` con sus códigos y valores), el `ThreatProfile` resumido, la fuente (heurística/LLM) y la procedencia de la meta (parche, n). Sin nombres de jugadores.

### Fase 7 — Champ select e importación al cliente (implementada; falta probarla contra el cliente real)

- Runas desde la meta (top N páginas completas → LLM elige), validador estricto + reparación a página por defecto, hechizos,
  ítems iniciales, orden de habilidades. Aviso en la UI si los datos son del parche anterior.
- **Runas**: `POST /lol-perks/v1/pages` (borra la página de la app `Nahizu Sensei – <Campeón>` o la editable más vieja si no hay lugar) y la deja actual.
- **Hechizos**: `PATCH /lol-champ-select/v1/session/my-selection` con `spell1Id` / `spell2Id`. Setting `flashKey` (`D` | `F`, por defecto `D`,
  editable desde la UI): si el par recomendado incluye Destello, va en la tecla elegida y el otro hechizo en la restante
  (Destello + Prender con Destello en `F` → Prender en `D`, Destello en `F`). Función pura `arrangeSpells` con tests.
- **Item set**: la build recomendada como item set en `/lol-item-sets/v1/item-sets/{summonerId}/sets` (el endpoint reemplaza el objeto completo:
  se lee, se agrega/actualiza el set `Nahizu Sensei – <Campeón>` y se vuelve a escribir sin tocar los sets del usuario), para verla en la tienda del juego.
- **Un solo botón "Importar todo"** (runas + hechizos + item set) y un **switch de auto-importar al bloquear campeón**; al activarlo pide
  confirmación y cada importación automática deja un aviso visible ("Importé runas, hechizos e item set de Yone").
- **Settings persistentes** (store de la fase 5): `flashKey`, `autoImport`, `region`, `hotkeys`.

### Fase 8 — Scouting (implementada)

- `account-v1`, `league-v4`, maestría, `match-v5`, `spectator-v5` con el `RiotClient` de la fase 5. Etiquetas (OTP, Primera vez, En racha, Smurf probable…).
  Solo con nombres visibles; nada de des-anonimizar champ select.

### Fase 9 — Pulido y rediseño de la UI (implementada)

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

- README en español y script de inicio para Windows (mientras no exista el instalador de la fase 10).

### Fase 10 — Empaquetado con Tauri y releases (todo gratis) (implementada; falta correr el release en Actions)

- **Identidad del producto**: nombre **Nahizu Sensei**, identificador de la app **`uy.nahizu.sensei`**, abreviatura del ícono **"NS"** (ícono base SVG ya en `apps/web/app/icon.svg`;
  el set de íconos de Tauri se genera desde ahí). En `tauri.conf.json`: `productName: "Nahizu Sensei"`, `identifier: "uy.nahizu.sensei"`, título de ventana "Nahizu Sensei".
  El `.exe`/instalador se llama **Nahizu Sensei** (p. ej. `Nahizu Sensei_<versión>_x64-setup.exe`), igual que el acceso directo y la entrada de "Aplicaciones".
  El nombre visible **nunca** lleva "LoL", "League" ni "Poro". Los repos conservan su nombre (`nahizu-lol-bot`, `nahizu-lol-bot-releases`).
- Pantalla "Acerca de" y README con el **aviso legal de Riot** (la app no está respaldada por Riot Games).

- **Tauri 2**. El server de Node va como **sidecar compilado** (pkg o Node SEA) y la web exportada **estática** dentro del webview: arranque con un click, sin terminal.
- **Pantalla de configuración** para las keys (Riot, LLM): guardadas localmente (carpeta de datos de la app / credenciales del SO), nunca en el repo ni dentro del `.exe`.
- **Instalador `.exe`** construido con **GitHub Actions** en el repo privado (no hace falta Rust en la PC del autor: todo se compila en Actions).
- **Releases en un repo público separado**: `ionetodeleon/nahizu-lol-bot-releases`. Se publican desde Actions con un token fine-grained con permiso de escritura de
  contenido **solo** sobre ese repo. Secret en el repo privado: **`RELEASES_TOKEN`** (ya creado; el repo público ya existe).
- **Auto-update** con el updater de Tauri apuntando a ese repo público (`latest.json` + firmas). Se genera el par de claves del updater
  (`tauri signer generate`): la **pública** va en `tauri.conf.json` (se versiona) y la **privada** como secret **`TAURI_SIGNING_PRIVATE_KEY`**
  (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` si lleva contraseña) en el repo privado. La privada no se commitea nunca.
- **`.exe` sin firma de Windows**: el README explica cómo pasar el aviso de SmartScreen ("Más información" → "Ejecutar de todas formas").
- **README para amigos**: descarga, primer arranque, cómo sacar la key gratis de Groq, dónde pegar las keys, y el LoL en modo sin bordes.
- **Hotkeys globales** (las necesita el backlog 10): llegan con Tauri (plugin de global shortcut); hasta entonces, teclas con la ventana enfocada.
- **Pregunta abierta (a confirmar con el autor)**: los amigos no tienen (ni deberían recibir) la key personal de Riot. Propuesta: el recolector del autor
  publica el **agregado de la meta** (JSON del parche, sin datos de personas) como asset en el repo de releases y las instalaciones lo descargan; así
  no necesitan key de Riot para runas/builds. El scouting (fase 8) sí requiere una key de Riot propia y queda opcional.

## Backlog v2 (sin implementar)

Se arranca **después de la fase 10 (o de la 9)**. Cada feature tiene un prompt detallado en [`docs/BACKLOG-v2-prompts.md`](BACKLOG-v2-prompts.md)
(el documento maestro está en [`docs/PROMPT-nahizu-sensei.md`](PROMPT-nahizu-sensei.md)). Orden sugerido: **3 → 5 → 1 → 2 → 4 → 6 → 7 → 9 → 8 → 10**.
Todas respetan las reglas de Riot (solo información que el jugador ya ve; solo recomendar; nada de inputs al juego).

1. **Build personal con mis partidas**: mi winrate por runa e ítem con cada campeón (`match-v5` con mi PUUID), combinado con la meta (con muestra mínima; el personal
   desempata, no pisa a la meta con muestras chicas). Badge "Para vos".
2. **Ventanas de poder contra el rival de línea**: modelo de poder explicable (nivel, ítems completos, picos por campeón en una tabla editable) +
   curva de winrate de la meta → "Tradeá / Parejo / Jugá seguro", con histéresis y próximo pico propio y del rival.
3. **Optimizador de compra al volver a base**: qué comprar exactamente con el oro (búsqueda acotada/DP sobre componentes, 6 slots + trinket, desempate por el `ThreatProfile`,
   pociones/centinela si sobra) y cuánto sobra; reglas de la tienda; se integra en la tarjeta de "Próximo ítem".
4. **Ficha del matchup en champ select**: 3–4 líneas (máx. 120 caracteres cada una) con datos duros (winrate del matchup, habilidades y cooldowns de Data Dragon, picos del
   rival); el LLM solo redacta; caché por campeón + rival + parche; sin LLM, solo los datos.
5. **Celular como segundo monitor**: acceso opt-in desde la red local con QR y token (cookie), IP de la interfaz activa, UI mobile-first en partida, wake lock y WS resistente al bloqueo.
6. **Avisos por voz opcionales (Web Speech API)**: cola con prioridad y anti-spam (sin repetir en 60 s, máx. 1 aviso cada 8 s), voz es-419/es-MX/es-US, apagado por defecto.
7. **Análisis post-partida en 3 puntos**: métricas (CS/min, diferencia de oro a los 15, desvíos de build, muertes tempranas) contra benchmarks de la meta; el LLM redacta
   exactamente 3 puntos validados; historial "Mis partidas" en SQLite. Incluye:
   - **Modo aprendizaje ("Por qué")**: para cada ítem comprado (y cada recomendado que no se compró), una explicación corta y didáctica armada con los **motivos registrados del motor en
     ese minuto** (ThreatProfile, scoring, meta). Requiere que la fase 6 **guarde por partida** el historial de recomendaciones con sus motivos (ver fase 6).
   - **Qué hiciste bien / qué hiciste mal**: dos listas cortas (2–3 cada una) con hechos medibles y el minuto de cada punto.
   - **Progreso entre partidas**: errores por tipo y su tendencia ("muertes con +1500 de oro sin gastar: 3 → 1"); en el lobby, el error más repetido como foco de la próxima partida.
8. **Anti-tilt**: reglas configurables (3 derrotas seguidas, 4 de las últimas 5, >3 h seguidas); aviso solo en lobby/champ select, nunca en partida; "Ignorar por hoy".
9. **Modo dúo**: ver lo que la app de un amigo le recomienda (WebRTC data channel con código de 6 caracteres, sin server propio); solo un resumen, nunca keys ni datos crudos.
10. **Timers de hechizos enemigos por voz** (el último):
    - **Tracking 100 % manual**, por mi voz o por hotkeys: nada de trackear cooldowns automáticamente, nada de leer pantalla ni memoria del juego, nunca inputs al juego,
      y solo información visible.
    - Push-to-talk (hotkey global configurable; en navegador, tecla con la ventana enfocada hasta Tauri, con la interfaz lista) → speech-to-text: Whisper en Groq
      (`whisper-large-v3-turbo`, misma `LLM_BASE_URL`/`LLM_API_KEY`, `language: es`) con fallback a Web Speech API es-419. **Solo mi micrófono** (nada del sistema ni de Discord).
    - Parser (reglas + fuzzy matching primero; LLM solo si no alcanzan): campeón (los 5 enemigos de la partida en es_MX y en_US + apodos por rol: jungla, sup, mid, top, adc) y
      hechizo (flash/f, tp, ignite/encender, heal/curar, barrera, extenuación, limpiar, castigo, fantasma).
    - Afirmación ("jhin gastó flash") → registra directo. Pregunta ("¿jhin gastó flash?") → **pendiente** con el timestamp de la pregunta; hotkey de confirmar (usa el timestamp
      original) o descartar; se descarta sola a los 15 s.
    - Timer = minuto de la Live API al hablar + cooldown base de Data Dragon, ajustado por haste **visible** (Botas jonias de la lucidez en los ítems del enemigo). Se documenta lo que
      no se puede ver (p. ej. ciertas runas).
    - UI: lista compacta por enemigo con cuenta regresiva, pendientes en gris, corregir/borrar con click, texto copiable para el chat ("jhin no f 14:32"); aviso visual y, opcional, por voz
      (reusa la cola de la feature 6). Opcional con Tauri: overlay chico (ventana transparente siempre encima, sin inyección).

### Perfiles de la meta (hecho)

"Builds (estándar)" (Esmeralda+, la2/na1/euw1/kr, muestreo parejo por liga y región) y "Alto elo" (Master+ de la2, na1 y kr), guardados, publicados y descargados por separado (DECISIONS 157–159). La UI muestra el perfil con su `n`, permite cambiar y compara cuando el core difiere. Configuración: `META_STANDARD_MIN_TIER`, `META_STANDARD_PLATFORMS`, `META_HIGH_ELO_PLATFORMS`, `META_HIGH_ELO_SHARE`.

### Simulador y verificación (hecho)

`pnpm dev:mock` + `/dev` (escenarios por bug, cliente de LoL falso, IA falsa, meta sintética, Data Dragon offline), `pnpm sim:check` y `pnpm sim:verify` con capturas en `docs/sim-verify/` (DECISIONS 161–163). Logo e íconos: `pnpm logo:build` (DECISIONS 164).

### Plan de pruebas del simulador (`pnpm sim:verify`)

Puntos 1–9 como siempre (ver `docs/sim-verify/REPORT.md`). **Punto 10 · Aumentos (Arena y ARAM Caos)**, con los escenarios `arena-aumentos-tier-list`, `caos-aumentos-ofrecidos` y `arena-sin-muestra-del-campeon`: (a) la tarjeta usa los datos del campeón; (b) sin aumentos ofrecidos informados por la Live API NO se inventan opciones: tier list S/A/B/C con buscador que ignora acentos; (c) ítems de Arena y compañeros de dúo; (d) con opciones ofrecidas, salen ordenadas con WR y n, con UNA recomendada como máximo y los ya elegidos; (e) sin muestra del campeón, tier list general del modo con aviso; (f) sin errores de consola. **A probar con el juego abierto** (no se puede en el simulador): si la Live API real expone aumentos (`readLiveAugments` busca claves `*augment*` en `activePlayer`), los ids/nombres reales del catálogo de CommunityDragon y `win` de Arena (top 4 vs 1.º).

### Pendientes (pedidos y no hechos todavía)

- **Pantalla de perfil (lobby)**: hecha la primera versión (DECISIONS 166): rango, LP, últimas 20, radar, campeones, roles, historial paginado con puntaje e insignias. Faltan línea de tiempo y rival de línea por partida, dúos, maestrías, el foco (#7) y referencias por liga.
- **Proxy con códigos de invitación**: hecho el código (DECISIONS 169, `docs/PROXY.md`); falta desplegarlo (Upstash + Vercel), poner su URL en `DEFAULT_PROXY_URL` y probarlo con un amigo real.
- Release `v0.2.0` con todo lo nuevo (el `v0.1.0` publicado es anterior a perfiles, simulador y logo).

### Pendientes acordados con el usuario

- **Key de producción de Riot** (acelera la recolección ~5x y deja la app en regla). Requiere una URL pública con qué es, quién lo hace, cómo se usa, privacidad y términos (landing estática en Vercel o GitHub Pages, gratis). Se hace después del release `v0.1.0`; el texto y el HTML los preparo cuando el usuario lo pida.

## Backlog v4 (`docs/PROMPTS-v4.md`)

**Parte 1 — hecha**
- [x] v4-1 Onboarding: demo de 60 s, checklist con detección del modo de ventana, burbujas de ayuda por pantalla, reabrible desde Configuración (DECISIONS 214).
- [x] v4-2 HUD personalizable: presets Simple/Completo/Personalizado, migración de instalaciones viejas (DECISIONS 212).
- [x] v4-3 Presupuesto de avisos: un aviso visible, una voz cada 8 s, modo pelea, modo por tipo (DECISIONS 213).

**Parte 2 — en pausa** (decisión del usuario; no empezada): v4-4 modo streamer, v4-5 inglés y portugués, v4-6 rendimiento, v4-7 «¿por qué?» + «no me sirvió», v4-8 confianza y borrar datos, v4-9 atajos.

**Parte 3 — en pausa** (decisión del usuario; no empezada).

## Reglas de Riot (transversales)

No mostrar información oculta (CD de hechizos/ultis enemigas, des-anonimizar champ select), no automatizar inputs, solo recomendar.
Importar runas, hechizos y item sets al cliente está permitido. Los cooldowns de hechizos enemigos **no se calculan solos** en ningún caso: la feature 10 del backlog es
seguimiento manual por voz/hotkeys. Solo API oficial (nada de scraping). La key de Riot es personal (no vence)
y está sujeta a los límites 20 req/1 s y 100 req/2 min.
