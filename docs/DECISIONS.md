# Decisiones

Registro de decisiones tomadas con criterio propio (más reciente abajo).

## Fase 1

1. **`packages/shared` se consume como código fuente TS** (sin paso de build propio). El server se empaqueta con `tsup`
   (bundlea `@lolcoach/shared`), la web usa `transpilePackages`. En dev el server corre con `tsx watch`. Evita builds en cascada.
2. **Tailwind 4** (`@tailwindcss/postcss`), sin librería de componentes: componentes propios como pide el brief.
3. **ESLint flat config** + `typescript-eslint` (type-aware solo en `src`), Prettier con `printWidth: 100`.
4. **Config por env validada con zod** al arrancar; `ANTHROPIC_API_KEY` y `RIOT_API_KEY` son opcionales (modo offline / sin scouting).
5. **Data Dragon**: caché en `<DATA_DIR>/ddragon/<versión>/<locale>/*.json`. Si no hay red al arrancar se usa la última versión
   cacheada. Cliente con `fetch` inyectable para poder testear sin red.
6. **Clasificación de ítems** (Grieta del Invocador, `maps["11"]`, `gold.purchasable`, no `hideFromAll`):
   - `boots`: tag `Boots`.
   - `trinket` / `consumable`: tag `Trinket` / `consumed` o `consumable`.
   - `starter`: tag `Lane` con `gold.total <= 500` (Doran, Cull, etc.).
   - `legendary`: sin `into` (no es componente de nada), `gold.total >= 1300`, no botas.
   - `component`: tiene `into` y no cae en lo anterior.
     Es heurística sobre datos oficiales; se puede afinar con una lista de overrides (`ITEM_KIND_OVERRIDES`).
7. **Entorno de desarrollo del agente**: el contenedor bloquea `ddragon.leagueoflegends.com` (proxy 403), por lo que los tests usan
   fixtures mínimas con la forma real de Data Dragon. La descarga real queda por verificar en la PC del usuario (`pnpm ddragon:sync`).
8. **Licencia/uso**: proyecto privado de uso personal; no se publica clave alguna.
9. **Íconos**: los schemas normalizados guardan la URL completa del CDN de Data Dragon (`.../cdn/<versión>/img/...`). La web los
   carga directo del CDN (no lleva ninguna key). Las runas usan la ruta sin versión (`/cdn/img/perk-images/...`).
10. **Datos de ítems**: el server expone `/api/ddragon/:locale/{items,champions,runes,spells}`; `items?kind=legendary` filtra por tipo.
    El árbol `from`/`into` se filtra para quedar cerrado dentro de los ítems comprables en la Grieta.
11. **Server arranca sin esperar a Data Dragon**: `refresh()` corre en segundo plano y nunca lanza; el estado se ve en `/api/health`.
12. **Pendiente para fase 2+**: `eslint-config-next` no se usa; el lint corre desde la raíz (flat config) y `next build` lo omite.

## Cambio de proveedor LLM (pedido del usuario, aplicado en la fase 2)

13. **LLM = cliente OpenAI-compatible (`openai` npm), no el SDK de Anthropic.** Env: `LLM_BASE_URL`
    (default Groq `https://api.groq.com/openai/v1`), `LLM_API_KEY`, `LLM_MODEL` (default `openai/gpt-oss-120b`).
    Se eliminaron `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` de config y `.env.example`. La implementación llega en la fase 5:
    salida estructurada con `response_format: json_schema` (si el modelo/proveedor no lo soporta, JSON mode + zod con 1 reintento),
    429 respetando `Retry-After`, y caída a la heurística si falla o no hay key. Los ids siempre se eligen de listas válidas.

## Fase 2

14. **LCU**: credenciales por lockfile y, si no existe, `Get-CimInstance` vía `execFile` (sin shell; solo Windows). El `undici.Agent` con
    `rejectUnauthorized:false` vive dentro de `LcuHttp`, que solo puede apuntar a `127.0.0.1` (host no configurable); el `WebSocket`
    usa la misma opción solo contra loopback. Hay un test que prueba que `fetch` global sigue rechazando el certificado.
15. **Estado de conexión**: `lcu` = `disconnected` (cliente cerrado) → `connecting` (lockfile hallado) → `connected` (WS abierto + estado
    inicial leído). Si el cliente está abierto pero sin sesión, conecta con invocador `null` y lo toma al cambiar la fase.
16. **Champ select sin nombres**: `ChampSelectState` no incluye nombres ni summonerId de nadie (regla de Riot: no des-anonimizar).
    Solo ids de campeón, posición y si bloqueó. El server no re-emite sesiones idénticas.
17. **Pantalla de la UI** derivada de (`lcu`, fase) con `deriveViewState` en shared (probada). Fase `Unknown` cae en lobby.
18. **Tests de integración de la LCU** contra una LCU falsa (HTTPS autofirmado + WAMP, requiere `openssl`; helper en `test/helpers`).
19. **Clasificación de ítems**: regla extra "Jungle ≤ 1100 de oro → starter" (sin verificar con datos reales). `pnpm ddragon:audit` lista
    los ítems sospechosos y el test `item-classification.real.test.ts` valida contra el `item.json` real cuando existe la caché
    (`pnpm ddragon:sync`); se salta si no. Ajustar `ITEM_KIND_OVERRIDES` según el resultado.

## Ajustes de clasificación con el item.json real (parche 16.23.1)

20. **Se descartan ítems con id ≥ 10000** (`MAX_STANDARD_ITEM_ID`): mejoras de Ornn (32xxxx, mismo ítem a más oro) y variantes de otros
    modos (66xxxx). Bajan los legendarios de 141 a ~107. Se recomienda siempre el ítem base.
21. **Iniciales**: tag `Lane` (o `Jungle`) **y sin `into`**, hasta 1000 de oro. Antes la Espada Larga (tag Lane, 350g) caía como inicial.
    Cubre Doran, ítems del Guardián (950g), mapamundi de soporte y mascotas de jungla.
22. **Overrides**: `1082` El Sello de la Oscuridad → starter (se mejora a Mejai); `3172` Grebas de Armacero → boots (viene sin tag `Boots`).
23. **Ítems exclusivos de campeón** (`requiredChampion`: Lanza Negra de Kalista/Sylas, Efigie de Fiddlesticks) se conservan marcados;
    el motor de candidatos (fase 4) debe filtrarlos por el campeón del jugador.

## Hallazgos de la primera corrida en Windows

24. **Los tests no dependen de `openssl`**: la LCU falsa genera su certificado con `selfsigned` (JS puro, devDependency). En Windows no hay `openssl` en el PATH.
25. **`DATA_DIR` relativo se ancla a la raíz del monorepo** (`findRepoRoot`: sube hasta `pnpm-workspace.yaml`), no al cwd. Antes `pnpm ddragon:sync`
    cacheaba en `apps/server/data` y el test real buscaba en `<raíz>/data` (quedaba "skipped" sin avisar). Ahora ambos usan `loadConfig().dataDir`.

## Cambio de diseño: fase "Meta data" (pedido del usuario)

26. **Las builds y runas salen de datos reales del parche actual, no del LLM.** El LLM no conoce el parche vigente, así que solo puede
    _elegir entre candidatas con estadísticas_ (top N) y justificarlas; la validación rechaza ids fuera de la lista. Sin datos suficientes:
    parche anterior (aviso en la UI) y, al final, heurística determinística.
27. **Nueva fase 5 "Meta data" antes de la del LLM** (fases renumeradas: LLM = 6, champ select = 7, scouting = 8, pulido = 9).
    Orden: motor determinístico (4) → meta (5), porque la agregación reutiliza el `ThreatProfile` del motor para etiquetar la composición enemiga.
28. **Fuente única: API oficial de Riot** (key personal). `league-v4` Challenger/GM/Master (por defecto `la2`; `META_PLATFORMS` suma `kr`, `na1`) →
    `match-v5` solo ranked solo/duo (`queue=420`) y del parche actual (`gameVersion`). Dedup por `matchId`. **Prohibido** scrapear u.gg, op.gg u otros sitios.
29. **El limitador de tasa no existía** (estaba previsto para el scouting): se construye en la fase 5 como `RiotClient` compartido
    (`bottleneck`: 20/1 s y 100/2 min por host de región, `Retry-After` en 429, caché SQLite). El scouting (fase 8) lo reutiliza.
30. **Muestra mínima visible**: cada estadística guarda `games`/`wins`; `META_MIN_SAMPLE` define cuándo es `reliable`; la UI muestra `n` y parche.
    Ranking por límite inferior de Wilson. Fallback al parche anterior de la propia base (no de Data Dragon).
31. **Privacidad del recolector**: las filas de partidas no guardan nombres ni puuids (solo agregables); los puuids de la escalera pública se guardan
    aparte solo para re-consultar. El timeline se pide solo si la partida incluye un campeón de `META_CHAMPIONS` (ahorra ~1/3 de las llamadas).
32. **Presupuesto de llamadas** (dev key ≈ 50 req/min): ≈ 1 (ids) + 1 (partida) + 1 (timeline) por partida nueva; `meta:collect` es reanudable
    y pensado para dejarse corriendo horas. Corre como proceso aparte y comparte el SQLite (modo WAL) con el server.
33. **Estados de conexión nuevos** (`idle`, `configured`) tras la captura del usuario: "Partida: Desconectado" en rojo fuera de partida y
    "Riot API / IA: Conectando…" eterno eran engañosos. `idle` = en espera; `configured` = hay key pero todavía no se usó/verificó.

## Fase 3

34. **`diffSnapshots` es lógica pura en `packages/shared`** (la reutilizan server, tests y mock). Eventos: compra/venta enemiga y propia, nivel, muerte,
    respawn y `back_at_base`. Con el índice de ítems: los componentes fusionados en un legendario **no** cuentan como venta (receta recursiva),
    consumibles y trinkets se ignoran, y las mejoras de Ornn (`32xxxx`) se normalizan al ítem base. Ítems desconocidos (parche nuevo) sí se siguen.
35. **"Volver a base" se infiere**: la Live API no da posición, así que `back_at_base` se emite al reaparecer (siempre en la fuente) o al comprar/vender
    algo (solo posible en la tienda), con el oro actual. Si ambos ocurren en el mismo tick, gana `respawn`.
36. **La Live API no trae `championId`**: se resuelve desde el nombre interno (`rawChampionName`, p. ej. `MonkeyKing`) contra Data Dragon, con
    fallback por nombre visible. Si Data Dragon no cargó, queda `null` y la partida igual funciona.
37. **Estados de `liveApi`**: `idle` fuera de partida → `connecting` (pantalla de carga: 404/datos incompletos = "cargando") → `connected`;
    `disconnected` solo tras 60 fallos seguidos en partida. Polling solo con fase `InProgress`/`Reconnect`.
38. **Mock y real comparten pipeline** (`GamePipeline`: parser → diff → `StateStore` → WS). El mock solo cambia la _fuente_. Escenario = par
    `fixtures/champselect/<n>.json` + `fixtures/livegame/<n>.json` (formato crudo de la LCU / Live API, con `atMs` por frame). `MOCK_SPEED` acelera,
    `MOCK_LOOP=1` repite, `MOCK_SCENARIO` elige.
39. **Fixtures incluidos son SINTÉTICOS** (`pnpm fixtures:build` los regenera): Yone mid vs AP (Karma, Evelynn, Syndra, Veigar, Lux) y vs AD/tanque
    (Darius, Sejuani, Zed, Caitlyn, Alistar). Mismo formato que los reales; los reales se graban con `pnpm record`.
40. **`pnpm record` anonimiza por defecto** (Riot IDs → `Jugador#LAS` / `Aliado N` / `Rival N`, también dentro de `events`; champ select sin
    `summonerId`/`puuid`/nombres). `--keep-names` lo desactiva. Graba la sesión de champ select solo cuando cambia y la partida cada `--interval` ms.
41. **Las claves `RIOT_API_KEY` y `LLM_API_KEY` no se verifican todavía**: aparecen como `configured` ("Key lista"); la verificación real llega con la fase 5 (Riot) y 6 (LLM).

## Fase 4 y ajustes tras la prueba con el juego real

42. **Modo de juego**: solo `CLASSIC` en el mapa 11 recibe recomendaciones (`supportsRecommendations`). La Herramienta de práctica (`PRACTICETOOL`),
    ARAM, etc. muestran el modo en español y un aviso; el server no emite recomendación ni perfil de amenaza.
43. **Subidas de nivel agrupadas**: `level_up` lleva `from`/`level`; `appendEvents` funde subidas seguidas (sin otro evento en el medio y a ≤ 20 s de partida)
    en una sola ("Subiste del nivel 8 al 18"). Lógica pura en shared, con tests.
44. **El motor vive en `packages/shared/src/engine`** (puro, sin red): lo usan el server, los tests y, más adelante, la agregación de la meta.
45. **Rol de build** por clase primaria y daño dominante de Data Dragon (`info.attack` vs `info.magic`): `ad`, `ap`, `tank`, `support` o `hybrid`.
    `eligibleFor` filtra ítems por tags (`Damage/CriticalStrike/ArmorPenetration` = AD; `SpellDamage/MagicPenetration` = AP; `Health/Armor/SpellBlock` = defensa;
    `Aura/ManaRegen` = soporte). **`AttackSpeed` no cuenta como AD** (el Pebetero Ardiente lo trae y es un ítem de soporte).
46. **Scoring** = 50 base + aportes trazables (`reasons`): encaje con el rol (+8), contra daño mágico/físico (hasta +22), penetración vs armadura/RM acumuladas,
    heridas graves, rompe-escudos, tenacidad/limpieza, anti-burst, anti-crítico, **progreso de componentes (hasta +40: no se cambia de objetivo por nada)**
    y meta (±, tope +18: la meta **no** puede tapar una amenaza clara). Desempate: más caro primero, luego id (determinístico).
47. **Conocimiento curado** (`engine/kits.ts`): curación, escudos, control duro y daño verdadero por campeón, y los ids de ítems "anti-X" (verificados contra
    el 16.23.1). Son aproximaciones editables; Data Dragon no las trae. Los umbrales (`THRESHOLDS`) también son ajustables (control duro: 5).
48. **Ítems mutuamente excluyentes por pasiva compartida**: el normalizador extrae los `<passive>` y el motor no recomienda dos ítems con la misma pasiva
    (hidras, spellblade…). **Pendiente de verificar con datos reales** (`pnpm ddragon:audit --all` ahora lista las pasivas).
49. **Plan de compra** (`planPurchase`): árbol de componentes con consumo del inventario, costo de completar, oro que falta y `buyNow` voraz (el ítem más caro
    alcanzable primero) respetando 6 espacios (fusionar piezas libera lugar). `inventoryFull` avisa cuando algo alcanza pero no entra.
50. **Botas**: pasan a ser el próximo ítem tras el primer legendario o pasados los 10 min (`BOOTS_TIME_SEC`); se elige entre las de nivel 2 en adelante.
51. **Ítems excluidos como candidatos**: Robaalmas de Mejai (solo con ventaja de snowball). El motivo se redacta en es_MX sin repetir el nombre del ítem.
52. **Key de Riot personal (aprobada, no vence)**, mismos límites 20/1 s y 100/2 min: el recolector de la meta puede dejarse corriendo días. Se quitaron las
    menciones a "vence cada 24 h".
53. **Importación al cliente (fase 7, pedido del usuario)**: hechizos por `PATCH /lol-champ-select/v1/session/my-selection` respetando `flashKey` (D|F),
    item set por `/lol-item-sets/v1/item-sets/{summonerId}/sets` (el PUT reemplaza el objeto entero → leer, fusionar y escribir sin pisar sets del usuario),
    un botón "Importar todo" y un switch de auto-importar con confirmación y aviso.
54. **Settings persistentes** (`flashKey`, `autoImport`, `region`): se construyen al inicio de la fase 5 porque la región alimenta al `RiotClient`; la UI para
    editarlos llega con la fase 7/9.
55. **Backlog v2 y criterios de rediseño de la fase 9** quedaron en `docs/PLAN.md` (el mockup del usuario es referencia de jerarquía/layout, no de valores).

## Backlog v2 completo, fase 10 y correcciones del motor con datos reales

56. **Los documentos maestros quedan en el repo**: `docs/PROMPT-nahizu-sensei.md` (brief actualizado) y `docs/BACKLOG-v2-prompts.md` (un prompt por feature, orden sugerido
    3 → 5 → 1 → 2 → 4 → 6 → 7 → 9 → 8 → 10). `PLAN.md` los resume y apunta a ellos.
57. **Feature 10 (timers de hechizos enemigos por voz) y las reglas de Riot**: el brief original prohíbe cooldowns _automáticos_ de hechizos enemigos. El diseño actual
    es **100 % manual** (voz/hotkeys del propio jugador, solo su micrófono, solo lo que ve). Es una interpretación del autor: **antes de distribuirla a terceros conviene
    releer la política vigente de Riot** (cuenta como riesgo si el seguimiento se vuelve automático o usa datos no visibles). Queda al final del backlog.
58. **Fase 10 = Tauri 2 + sidecar Node + web estática + Actions + releases en repo público + updater.** Secrets en el repo privado: `RELEASES_TOKEN` (existe) y
    `TAURI_SIGNING_PRIVATE_KEY` (+ `_PASSWORD`), cuya pública va en `tauri.conf.json`. Las keys de los usuarios se guardan localmente, nunca dentro del `.exe`.
59. **Pregunta abierta de la fase 10**: cómo reciben la meta los amigos sin key de Riot propia. Propuesta anotada en `PLAN.md` (publicar el agregado como asset de releases).
60. **Hotkeys** se suman a los settings persistentes (las usa la feature 10; globales reales solo con Tauri).
61. **Pasivas en conflicto solo entre ítems COMPLETOS** (datos reales del 16.23.1): Tiamat ("Hender"), Llamado del Verdugo ("Heridas Graves"), Brillo ("Espada Encantada") o
    la Lágrima ("Flujo de Maná") son componentes que comparten pasiva con lo que se arma con ellos; antes habrían excluido al ítem que justamente estás construyendo.
62. **Mejoras "de evento" no son candidatas**: un ítem con un único componente que cuesta lo mismo o menos (botas con pasivas "Noxiana": `3168`–`3175`) se obtiene gratis
    por un evento del mapa, no se compra (`isFreeUpgrade`). Hidras (`Hender`: 3074, 3748, 6698, 6631) y los grupos de `Salvavidas`, `Inmolar`, `Anulación`, `Asombro`
    y `Espada Encantada` se detectan bien por pasiva compartida en el item.json real.
63. **`pnpm engine:demo [escenario] [--min N]`** corre el motor sobre Data Dragon real (caché) y un fixture para revisar candidatos, puntajes y motivos a ojo.
64. **Backlog 7 ampliado** (nueva versión de `BACKLOG-v2-prompts.md`): modo aprendizaje "Por qué", "qué hiciste bien/mal" y progreso entre partidas. Consecuencia para el diseño actual:
    la fase 6 debe **persistir por partida** cada recomendación con sus motivos (`ScoreReason`), el `ThreatProfile` resumido y la procedencia de la meta; si no se guardan en vivo,
    el "por qué" no se puede reconstruir después. Se anotó en `PLAN.md` (fase 6).

## Nombre del producto: Nahizu Sensei (pedido del usuario)

65. **El producto se llama Nahizu Sensei** (UI, README, docs, `package.json` raíz). Ícono: **"NS"**. En la fase 10: `productName` "Nahizu Sensei", identificador `uy.nahizu.sensei`, instalador y `.exe`
    con ese nombre. El nombre visible no incluye "LoL", "League" ni "Poro". Los repos siguen llamándose `nahizu-lol-bot` y `nahizu-lol-bot-releases`.
66. **Lo que NO se renombra** (no es nombre visible de producto): el scope interno de los paquetes (`@lolcoach/*`, solo aparece en imports), la variable de entorno `LOL_LOCKFILE_PATH`
    (renombrarla rompería los `.env` existentes) y las referencias descriptivas al juego ("para League of Legends", `LeagueClientUx.exe`, rutas de Riot). El archivo de SQLite pasó a
    `data/nahizu-sensei.sqlite` (aún no había datos que migrar).
67. **Páginas de runas e item sets** de la app se llaman `Nahizu Sensei – <Campeón>`. **A verificar en la fase 7**: el cliente puede limitar la longitud del nombre de la página (~25 caracteres);
    si lo hace, se usa el prefijo corto `NS – <Campeón>`. El prefijo es una constante única.
68. **Aviso legal de Riot** en el README (y en "Acerca de" de la fase 10): requisito habitual de las políticas para apps de terceros.

## Fase 5 — Meta data (implementada)

69. **Cola propia de ventana deslizante en vez de `bottleneck`** (desvío del brief): el `reservoir` de `bottleneck` es de ventana fija y rellena en ticks propios, así que puede lanzar `N` pedidos justo antes del
    tick y `N` justo después; Riot cuenta en sus ventanas y vería `2N` → 429. `HostLimiter` registra cada arranque y solo deja pasar si en los últimos 1 s hubo < 18 y en los últimos 2 min < 95, y separa los
    arranques (~56 ms). Prioridades: interactivo (1) > scouting (3) > meta (7). Un 429 bloquea todo el host durante `Retry-After`. Margen del 10 %/5 % sobre los límites de Riot. Se quitó la dependencia `bottleneck`.
70. **`RiotClient`**: una cola por host (plataforma o región: Riot limita cada uno por separado), la key solo en el header `X-Riot-Token` (nunca en URL ni logs), reintentos (5xx/red con backoff; 429 con `Retry-After`),
    401/403 → `RiotAuthError` sin reintentar (el indicador pasa a "desconectado"), 404 → `null`, caché SQLite con TTL solo para lo que cambia poco (ligas 30 min, listas 5 min). Las partidas no se cachean ahí:
    la meta guarda lo que necesita y no duplica el cuerpo. La key se verifica al arrancar con `/lol/status/v4/platform-data`.
71. **Settings** en `data/settings.json` (JSON legible, escritura atómica, un archivo roto vuelve a los defaults y avisa): `region`, `flashKey`, `autoImport`, `hotkeys`. `GET/PUT /api/settings` valida con zod (claves
    desconocidas rechazadas; el parche **no** rellena lo ausente: bug detectado por los tests), difunde por WS y CORS permite `PUT` solo desde el origen de la web.
72. **SQLite** (`node:sqlite`, ver 80; WAL, `busy_timeout`) compartida entre el server y `meta:collect` (procesos distintos), con migraciones numeradas que nunca se editan. Tablas: `riot_cache`, `meta_players`,
    `meta_matches` (toda partida consultada queda registrada, incluso las descartadas, con el motivo: así no se vuelve a pedir), `meta_participants` (sin nombres ni puuids) y `meta_agg`.
73. **Qué se recolecta y cómo**: `league-v4` Challenger/GM/Master (las ligas actuales devuelven `puuid`; las entradas sin él se saltean y se cuentan) → `match-v5` por jugador, `queue=420`, últimos `META_MAX_AGE_DAYS`.
    Se descartan: otra cola, remakes (<5 min) y partidas de un parche **anterior** al vigente. **Se aceptan parches posteriores** (Data Dragon puede ir atrasado unas horas) y quedan guardadas bajo su propio parche.
    Timeline solo si hay algo que registrar (con `META_CHAMPIONS`, solo partidas con esos campeones y solo su fila). Un error en una partida o jugador no frena al resto; un 403 corta todo.
74. **Extracción**: página de runas completa (estilo, 4 runas en orden, estilo secundario con sus 2 runas **ordenadas**, 3 fragmentos), hechizos ordenados (D/F no importa), legendarios finales (Ornn normalizado, otros modos
    descartados), botas finales (las mejoras gratuitas de evento se llevan a sus botas base), y del timeline: ítems iniciales (≤60 s, sin amuleto), orden de los 3 primeros legendarios (con `ITEM_UNDO`), orden de
    maxeo (quién llega antes a nivel 5) y primeros 3 niveles. Las **etiquetas de la composición enemiga** se calculan con el mismo `computeThreatProfile` que usa la app en vivo, pero con el **estado final** de la
    partida (limitación: no es la composición a mitad de partida).
75. **Agregación** por `(parche, campeón, rol)` con winrate y pickrate de: páginas de runas, runa clave, fragmentos, hechizos, ítems iniciales, botas, orden de legendarios, orden de habilidades, y de **cada legendario base
    y según cada rasgo del rival**. Se recalcula por lotes de 25 partidas y al terminar. Ranking por **límite inferior de Wilson**; `reliable` = `games ≥ META_MIN_SAMPLE` (por defecto 30).
76. **`resolvePatch`**: el parche vigente si tiene muestra; si no, el más reciente anterior que la tenga (`fallback: true`, avisado en la UI con "todavía hay pocos datos del parche X"); si ninguno, `null` y la app usa solo
    la heurística. Sin posición asignada (custom/bots) se usa el rol más jugado del campeón. El fallback depende de lo recolectado cuando ese parche era el vigente: **el primer parche no tiene anterior**.
77. **La meta pesa, pero no manda**: entra al motor como `MetaProvider` con un aporte de hasta +18 puntos (−12 si rinde peor), solo con muestra confiable. Con un rasgo enemigo con datos suficientes se usa el winrate
    condicionado (comparado con el winrate base del ítem); si no, el winrate general del ítem (comparado con el del campeón). La recomendación lleva `meta: {patch, games, fallback, currentPatch, currentGames}`.
78. **Comandos**: `pnpm meta:collect` (reanudable, progreso cada 30 s, Ctrl+C limpio), `meta:status` (cobertura, incluida la de `META_CHAMPIONS` con su fallback) y `meta:aggregate`. `META_CHAMPIONS` acepta nombres
    visibles, ids de Data Dragon o numéricos, sin importar tildes ni signos.
79. **Pendiente de verificar con datos reales** (no tengo acceso a la API de Riot desde este entorno): que las entradas de `league-v4` traigan `puuid` en `la2`, el formato exacto de `perks` y `timeline`, y el
    rendimiento real de pedidos/hora. Las pruebas usan un servidor Riot falso con la forma documentada de las respuestas.
80. **SQLite integrado de Node (`node:sqlite`) en vez de `better-sqlite3`** (desvío del brief, detectado en la primera instalación en Windows): `better-sqlite3` es un módulo nativo; sin binario precompilado
    para la versión de Node del usuario cae a `node-gyp` y exige Visual Studio Build Tools + Python. Con `node:sqlite` no hay nada que compilar: `pnpm install` anda igual en cualquier PC y el instalador de la
    fase 10 no depende de binarios por versión de Node. Requiere **Node ≥ 22.13** (antes de esa versión estaba detrás de un flag). Un wrapper fino (`Db`: `exec`, `prepare().run/get/all`, `transaction` anidable con
    savepoints, `pragma`) mantiene el resto del código igual, copia las filas a objetos normales y silencia el aviso "experimental". Los tests y el server compilado corren sobre él.
81. **Tests con tiempo real**: los del limitador miden en una ventana algo menor que la real (tolera el jitter del event loop y aun así detecta una ráfaga doble), y el de reanudación usa `recheckMs` negativo
    para no depender de que pase un milisegundo. Se verificaron 12 corridas seguidas sin fallos.

## Bugs de la primera partida real (Samira / ADC)

82. **Catálogo completo, candidatos aparte**: `normalizeItems` ahora devuelve TODOS los ítems de Data Dragon con `purchasable` (comprable en la Grieta, id < 10000, no oculto). `ItemIndex.byId` los incluye a todos (nombres, íconos,
    recetas); `ItemIndex.all`, de donde salen los candidatos del motor, solo los comprables. `from`/`into` se conservan completos. La API sirve `?lite=1` (todos, solo nombre/ícono/tipo) para la web; por defecto sigue siendo la
    lista de comprables. **Causa raíz de varios bugs**: los ítems que da una misión de rol o que evolucionan no son comprables, así que el catálogo viejo no los conocía (sin nombre, sin receta).
83. **Mejoras automáticas ≠ compras/ventas**: si un ítem desaparece y aparece otro que se arma a partir de él (receta `from`/`into` de Data Dragon) y es gratis (`purchasable: false` o no cuesta más que el que reemplaza),
    es una **mejora**: eventos `own_item_upgraded` / `enemy_item_upgraded`, sin compra ni venta ni `back_at_base` (no pasó por la tienda). Si el ítem nuevo ni siquiera está en el catálogo (parche nuevo) pero el viejo lo lista
    en su `into`, también cuenta. Una compra normal (Botas → Botas del Hechicero, componentes → legendario) sigue siendo compra. Se descartó la regla "sin costo de receta" (`goldBase = 0`): hay compras legítimas así.
    Cubre: botas mejoradas por la misión de ADC, línea de soporte (Mapamundi → Brújula rúnica → Botín de los mundos → ítem final), compañeros de jungla que evolucionan.
84. **Corrección de la decisión 62**: las botas `3168`–`3175` ("Noxiana") que antes atribuí a un evento del mapa son, según la partida real, las **mejoras de la misión de rol de ADC**. La conclusión práctica no cambia (no se
    recomiendan: `isFreeUpgrade`), pero ahora además se entienden como mejora al verlas aparecer en el inventario y cuentan como "ya tengo botas".
85. **Botas = aviso aparte** (`bootsHint` / `boots` en la recomendación, "Te faltan botas: …"): nunca reemplazan al próximo ítem ni frenan la build (antes, sin botas y pasados los 10 min o con un legendario, el motor las
    ponía SIEMPRE como próximo ítem y quedaba trabado). "Ya tengo botas" = cualquier ítem de tipo botas que no sea la básica (`1001`), incluidas las mejoradas por misión. Solo si no queda ningún legendario válido, las botas
    pueden ser el próximo ítem.
86. **Desvíos**: al comprar un legendario o botas distinto del recomendado (y que no sea un componente suyo ni las botas sugeridas), la recomendación trae `note`: "Compraste X en lugar de Y; siguiente: Z." (dura 90 s de
    partida o hasta la próxima compra). La recomendación se recalcula en cada snapshot contando lo comprado (lo que ya tenés no se vuelve a recomendar).
87. **Inventario**: los espacios usados son todo lo que no es el amuleto de visión (antes se contaba por número de slot). Si hay más de 6 (un espacio extra que pudiera dar alguna misión), la capacidad se ajusta en vez de
    marcar "inventario lleno". **No verificado**: si alguna misión da un espacio extra y cómo lo reporta la Live API.
88. **Nunca un número pelado**: la UI muestra "ítem desconocido (id)" (en eventos, tarjeta y lista de ítems enemigos, con "?" y tooltip) y el server registra el id una sola vez por partida (`Ítem de la partida que no está en Data Dragon`).
89. **Avance de la meta**: la recomendación lleva `metaProgress {patch, games, minSample}` aunque la muestra no alcance; la UI muestra "Meta: 12/30 partidas del parche 16.23 (hacen falta 30)". Con fallback muestra el avance del parche actual.
90. **Misiones de rol — qué se sabe y qué no**: confirmado por la partida real: ADC → botas mejoradas (nuevo id, gratis); soporte → la línea de ítem de soporte evoluciona (`3865` → … → `3867` → final); jungla → el compañero evoluciona
    (`1103`/`1105`). **No pude verificar** con datos oficiales las misiones de top y mid, ni recompensas como slots o stats extra, ni cómo las reporta la Live API; no las voy a inventar. El mecanismo es general (recetas de Data
    Dragon), así que cualquier mejora gratuita se reconoce sola. Para documentarlas con datos reales: `pnpm ddragon:audit --upgrades` lista TODAS las mejoras automáticas del parche (con su motivo); hay tests contra el
    `item.json` real que fallan si `3867`/`1105` no están o no se reconocen como mejora.

## Mejoras del recolector tras la primera corrida real (18 min, la2+kr+na1, Yone+Samira)

91. **Medición de la primera corrida**: 946 pedidos en 18 min ≈ 52/min, 106 partidas útiles contra 658 descartadas (~14 %), 0 errores, 0 × 429, `puuid` presente en las ligas de `la2`, `kr` y `na1` (confirmado). El techo real
    **no** era 3 × 95/2 min: los límites de `match-v5` son por **región de routing** y `la2` + `na1` comparten `americas`, `kr` usa `asia` → 2 colas, ~95 pedidos/min. Los ~52/min coincidían con una sola cola activa a la vez.
92. **Un trabajador por plataforma, en paralelo** (`run`, `runOnce`, `refreshLadders` con `Promise.all`): mientras una espera su ventana de 2 min, la otra avanza. Las plataformas que comparten región comparten el limitador (ya era así por host).
    Una pasada además no repite jugadores aunque `recheckMs` los deje pendientes (robustez; un test dio un bucle infinito por esto).
93. **Filtro por maestría** (solo con `META_CHAMPIONS`): `champion-mastery-v4` top 5 por PUUID (1 pedido). Sirve si algún campeón de interés está en el top; **prioridad** = (5 − posición)/5 + puntos del campeón / puntos del top → los OTP
    primero. Se guarda en `meta_players` (`mastery_checked`, `useful`, `priority`, migración 3): los que no sirven no se vuelven a consultar hasta pasados 7 días, y si cambia el conjunto de campeones (`kv mastery_set`) se reevalúa
    a todos. Alterna lotes: evaluar 15 jugadores → bajar partidas de los útiles → repetir. Un error al evaluar a uno lo marca "no útil" por ahora para no trabar el lote.
94. **Sin pedir ids/partidas de más**: `queue=420` ya se enviaba. Nuevo: las listas vienen del más nuevo al más viejo, así que al llegar a una partida de un parche anterior se **corta** el resto (`matchesSpared`) y se aprende el final del
    parche anterior (`gameCreation` → `kv oldpatch_end:<plataforma>`), que pasa a ser el `startTime` (siempre el más nuevo entre ese valor y el límite por antigüedad).
95. **Progreso por campeón** en el log cada 30 s y al terminar: `Yone 12/30 (MIDDLE) · Samira 7/30 (BOTTOM)`, más jugadores que sirven/evaluados, % de partidas útiles y partidas ahorradas. Rol = el más jugado del campeón en el parche.
96. **Pendiente de medir con datos reales**: cuánto sube el ritmo y el % de partidas útiles con estos cambios (hay que correr `pnpm meta:collect` otra vez). El costo extra es 1 pedido de maestría por jugador cada 7 días.

## Fase 6 — Capa LLM (implementada)

97. **Cliente OpenAI-compatible** (`openai` npm, `LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`; Groq + `openai/gpt-oss-120b` por defecto): salida estructurada con `response_format: json_schema` estricto cuyo `enum` de ids es la lista permitida; si el proveedor
    lo rechaza (400/422 mencionando el schema) baja a JSON mode —con la forma en el prompt— y lo recuerda; valida SIEMPRE con zod; una respuesta inválida (JSON roto, ids fuera de lista) se **reintenta una vez** diciéndole al modelo qué falló;
    429 respeta `Retry-After` (si es mayor a 20 s no cuelga: cae a la heurística); 401/403 desactiva la IA hasta reiniciar; 5xx/red con backoff. Bug detectado por los tests: al bajar a JSON mode en plena llamada el prompt no llevaba la forma de la respuesta.
98. **`buyNowIds` lo calcula el motor, no el LLM** (desvío del brief): qué conviene comprar con el oro depende del árbol de componentes y de los espacios; un modelo no aporta ahí y podría inventarlo. El LLM solo devuelve `nextItemId`, `pathIds`, `reason` y `confidence`.
99. **Cuándo llama** (`LlmItemAdvisor`): debounce de 3 s sobre el **hash del estado relevante** (mis ítems, los de cada enemigo sin consumibles, las candidatas; NO oro/nivel/tiempo), caché por hash (mismo estado = sin llamada), máximo 1 llamada cada 20 s, y "Recalcular"
    llama YA ignorando debounce, intervalo y caché. Cualquier falla deja la heurística (nunca lanza hacia el pipeline). Mientras responde vale la heurística; al llegar, el pipeline recalcula sin esperar al próximo snapshot. Se loguean llamadas, tokens y (si `LLM_PRICE_*_PER_M`) costo por partida.
100.  **Historial de cambios** ("min 14: cambió a X porque Syndra compró …") en memoria y por WS; comprar justo lo recomendado no cuenta como cambio. **Registro por partida en SQLite** (`rec_log`, migración 4): cada inicio/cambio/compra con motivos, `ThreatProfile` resumido y fuente, sin nombres de jugadores.
101.  **Pendiente**: la elección del LLM hoy es sobre TODAS las candidatas; el feedback de la partida real obliga a que elija **dentro de la estructura de build** (ver DECISIONS siguientes).

## Estructura de builds y champ select (feedback de la partida con Samira)

102. **La build es una estructura, no un ranking**: iniciales → core (3 ítems) → botas → situacionales. El core sale de la **meta** (`first3` más ganador con muestra confiable, vía `MetaService.coreBuild`) o, si no alcanza, de una **plantilla por arquetipo**
     (`engine/archetypes.json`, editable sin tocar código). **La composición enemiga solo toca situacionales y botas.** Bug que lo motivó: al minuto 0 con Samira recomendó Ángel Guardián y "Espada larga + Armadura de tela" (el ranking por composición dominaba todo).
103. **Arquetipos** (`adc_crit`, `adc_onhit`, `crit_melee`, `mage_burst`, `mage_battle`, `assassin_ad/ap`, `bruiser`, `tank`, `enchanter`): por tags/stats de Data Dragon, con `overrides` por campeón (Yone → crit_melee, Kog'Maw → adc_onhit, Swain → mage_battle…).
     Cada plantilla trae iniciales, 3 pools de core (el motor elige el disponible), botas preferidas y si los situacionales son `anti` (carries: solo defensivos con función concreta) o `completo`. Un test contra el `item.json` real (`archetypes.real.test.ts`) avisa si un parche rompe un id.
104. **Excepción documentada**: un ítem defensivo con función concreta puede ser el PRIMER ítem solo si ≥85 % del daño rival es de un tipo y hay ≥2 amenazas con burst; la UI lo muestra aparte ("Excepción: …"). Umbrales en `DEFAULT_BUILD_CONFIG`.
105. **Camino empezado (punto 8)**: componentes ya comprados que llevan a un ítem coherente con la clase (progreso ≥25 %) pasan a ser la primera opción con la nota "Seguís el camino de X (ya tenés …)"; si lo comprado lleva a algo que no encaja, se avisa en vez de cambiar de rumbo en silencio;
     si hay partes de un situacional pero falta el core: "Ya tenés partes de X, pero primero terminá Y".
106. **El LLM elige solo dentro de las opciones de la etapa** (`allowedChoiceIds` = `build.options`, 1–6 ítems): con una sola opción no se llama (el motor ya decidió), el prompt lleva la etapa/arquetipo/origen del core y el schema limita los ids (`enum`) a esas opciones.
107. **Consumibles (punto 9)**: galletas, pociones, elixires y guardianes no entran al diff (ni compra ni venta, propias o enemigas); test explícito con la galleta 2010.
108. **Champ select — roles enemigos**: la LCU no da la posición del rival, así que se **infiere** con asignación óptima (se enumeran las ≤120 asignaciones válidas; el producto de probabilidades elige la mejor y las **marginales** son la confianza → un flex baja la
     confianza de los roles en disputa). Distribución por rol: la de la meta si conoce al campeón; si no, una aproximación por clases de Data Dragon. La UI muestra "≈ Rol (xx %)" con alternativas en el tooltip (antes "—✓"); se recalcula en cada actualización (al bloquear otro pick).
     **Rival de línea**: en la línea inferior son ADC + soporte enemigos; en el resto, el de tu rol. Solo usa lo que el cliente ya muestra: no se des-anonimiza a nadie.
109. **Roles con < 5 % de las partidas del campeón se ignoran** (`MIN_ROLE_SHARE`): no se agregan en `meta_agg` (`aggregateGroup` los borra), no salen en `meta:status` ni en `mostPlayedRole`, y se podan de la distribución de roles.
110. **"1 Issue" de Next**: reproducido el aviso de dev "Cross origin request detected from 127.0.0.1" al abrir la app por la IP que imprime el server; se agregó `allowedDevOrigins` (127.0.0.1 y localhost). Si el overlay persiste con otro mensaje, falta el texto del issue.
111. **`pnpm engine:demo --builds [--champ X] [--pos Y]`** simula la build completa vs AP pesada / AD pesada / mixta con los datos reales (y `simulateBuild` en shared lo usa en los tests de sanidad por arquetipo).

## Correcciones tras `engine:demo --builds` con datos reales (Samira 43 partidas, Yone 112)

112. **Bug raíz: la meta nunca se usaba para el core.** `coreBuild` pedía una combinación `first3` COMPLETA con muestra mínima, pero cada orden de compra es una clave distinta (ninguna llega sola a 30 aunque haya 112 partidas). Ahora el core se arma
     **ítem por ítem** (`MetaStore.coreSlots`, voraz): el primer legendario con mejor Wilson entre los frecuentes (≥10 % y ≥3 partidas), luego el segundo entre quienes compraron ese primero, y así. Es confiable si el primer paso tiene la muestra mínima.
     Los iniciales salen de la moda de `start_items`. Además **`engine:demo` nunca recibía la meta** (no abría SQLite): ahora usa la misma base y `MetaService` que el server, e imprime la fuente de cada paso (`meta 16.23, n=112` / `plantilla` /
     `botas por defecto del arquetipo` / `cambio situacional de botas` / `según la composición`), cuántas partidas tienen orden de compra y el core de la meta contra la plantilla.
113. **Botas**: la primera de `botas` en la plantilla es la de por defecto (ADC crítico, ADC on-hit y luchador crítico → Grebas del Berserker). Las demás solo se ofrecen como cambio situacional, con umbrales en `archetypes.json`/`BOOTS_SWAP`:
     **Mercurio** con `hardCc ≥ 5` (control duro alto) y **Punteras de acero** con ≥60 % del daño AD y ≥3 enemigos de autoataques (nuevo `ThreatProfile.autoAttackers`: tiradores o legendarios de velocidad de ataque/crítico). El aviso aparte de botas usa la misma lógica.
114. **Ítems condicionales** (`condicionales` en `archetypes.json`): Lord Dominik (armadura/≥2 tanques), Recordatorio Mortal (curación ≥1,5), Colmillo de Serpiente (escudos ≥3) y Báculo del Vacío (RM/≥2 tanques) salen de los cores de TODAS las plantillas y solo aparecen como
     situacionales cuando se cumple su condición (también se filtran de `candidates`). Un test impide que vuelvan a entrar al core. Ojo: el core de la **meta** sí puede incluirlos (son datos reales).
115. **Arquetipos más diferenciados**: nuevos `juggernaut` (Darius, Garen, Illaoi, Nasus, Sett, Urgot, Volibear) y `skirmisher_ad` (Fiora, Camille, Irelia, Jax, Riven, Bel'Veth), y pools de core más separados por clase. **Los ids de los pools nuevos son mi mejor estimación, no datos**:
     para eso está la comparación del punto siguiente.
116. **Meta vs plantilla**: `compareCore` (shared) compara por puesto el core real con el pool del arquetipo. El **pipeline lo loguea una vez por campeón/rol/parche** ("Core de la meta = plantilla" o "DISTINTO de la plantilla: revisar archetypes.json", con ambos listados) y `engine:demo --builds`
     lo imprime (✓ / "otro puesto" / ✗). Con esos logs se ajustan las plantillas con datos.

## Fase 7 — Champ select e importación al cliente (implementada; sin probar contra el cliente real)

117. **Recomendación de champ select** (`PreGameService` + `buildPreGame`): se recalcula solo si cambia el campeón, el rol, los enemigos visibles o la tecla de Destello, y se publica por WS (`pregame_recommendation`, sticky; `null` al salir). Rol = el asignado o el más jugado del campeón.
     Runas, hechizos, iniciales y orden de habilidades salen de la meta (parche actual o el anterior con aviso); la build completa (item set) sale de `simulateBuild`, la misma estructura de la partida, contra los enemigos ya visibles.
118. **Runas**: candidatas = páginas COMPLETAS de la meta (`topRunePages`, hasta 5) que pasen el **validador estricto** (`validateRunePage`: árbol principal con clave + una por fila, secundario distinto con 2 menores de filas distintas, 3 fragmentos válidos por fila). Si ninguna sirve (o no hay meta),
     **`defaultRunePage`** arma una por clase desde Data Dragon (primera runa de cada fila) y la UI avisa. El LLM (`RuneAdvisor`) solo devuelve el **índice** de una página completa (enum), en segundo plano y cacheado: mientras responde vale la mejor por Wilson. Las páginas completas se repiten poco
     (como `first3`): si ninguna alcanza la muestra mínima se usan las más jugadas (≥3 partidas y ≥10 %) y se avisa "muestra baja".
119. **Hechizos**: `arrangeSpells` (función pura, con tests) pone Destello en la tecla elegida (`flashKey`, editable desde la tarjeta) y el otro en la restante; `my-selection` recibe `spell1Id` = D y `spell2Id` = F. Sin meta: Destello + Prender (Destello + Castigo en jungla).
120. **Importación** (`ClientImporter`, contra un `ClientApi` que la `LcuApi` real cumple): **runas** → borra la página `Nahizu Sensei – <Campeón>` propia, si no hay lugar libera la editable más vieja (nunca una no editable), crea la página con las 6 runas + 3 fragmentos y la deja actual;
     **hechizos** → `PATCH my-selection`; **item set** → lee los sets, quita solo el propio (mismo `uid`/título) y reescribe el objeto completo (`mergeItemSets`), sin tocar los del usuario. "Importar todo" hace las tres partes de forma independiente y el aviso dice cuáles salieron bien ("Importé runas e item set de Yone, pero no pude importar los hechizos…").
121. **Auto-importar al bloquear**: setting `autoImport` (ya existía); activarlo exige `confirmed: true` en el comando (la UI muestra un diálogo y explica qué se reemplaza). Importa **una sola vez por campeón bloqueado**, nunca en el hover, y deja el aviso visible ("(automático) Importé runas, hechizos e item set de Yone").
122. **Verificado con el cliente real** (por el usuario): "Importar todo" funciona completo — runas, hechizos con Destello en la tecla correcta e item set. Quedan confirmados los tres supuestos: ids de fragmentos por fila, `POST /lol-perks/v1/pages` con `current: true` y 9 ids, y el formato del item set.

## Ajustes tras probar con datos reales (botas, situacionales y muestra)

123. **Botas por defecto desde la meta**: `MetaProvider.bootsDefault` = la bota más jugada y ganadora (Wilson) con muestra suficiente; si no hay, la primera de la plantilla. La composición solo la cambia con los mismos umbrales (Mercurio: control duro ≥ 5; Punteras: ≥ 60 % AD y ≥ 3 enemigos de autoataques).
     El demo y la tarjeta indican la fuente (`meta`, n real) o "botas por defecto del arquetipo (sin meta de botas)".
124. **Situacionales (ítems 4–6) desde la meta primero**: `MetaProvider.situationalPool` = lo que la meta termina construyendo en ese campeón/rol (≥ 5 % de sus partidas), sin los ítems del core de la meta. La composición ordena **entre esos** (con su winrate según la composición, ya integrado en el puntaje);
     los condicionales siguen exigiendo su condición. Si la meta deja menos de 4, se completa **detrás** con el pool del arquetipo. **Sin meta, solo el pool del arquetipo** (core + `situacionalesExtra` en `archetypes.json`): se acabaron Cota de Espinas y Trinidad en Yone.
     Los candidatos (`advice.candidates`), la ruta y las opciones del LLM salen de ese mismo pool. Los `situacionalesExtra` son estimados: ajustarlos con la comparación meta vs plantilla.
125. **Muestra por paso**: `MetaCoreBuild.steps` trae la `n` y el winrate de CADA paso del core (el 2.º y el 3.º suelen tener menos partidas que el 1.º), y `MetaProvider.minSample` la muestra mínima. La recomendación lleva `sample` (n del paso actual), `coreSteps`,
     `bootsSource` y `situationalSource`. La UI muestra `n=…` bajo la etapa, la lista "1. X · n=105 · 2. Y · n=32 · 3. Z · n=17 (preliminar)" y la marca **"dato preliminar"** cuando un paso queda por debajo del mínimo. El demo imprime `n` por paso y `DATO PRELIMINAR`.

## Bug: el server se caía después de "Importar todo"

126. **Causa**: `(result.ok ? log.info : log.warn)(…)` desreferencia el método y pierde el `this`; los métodos de pino lo necesitan (`Cannot read properties of undefined (reading 'Symbol(pino.msgPrefix)')`). Como `run` se lanzaba con `void`, el rechazo mataba el proceso.
     **Arreglo**: los métodos del logger siempre se llaman sobre el logger (`log.info(...)`); se buscó el patrón en todo el repo (era la única aparición). **Defensa en profundidad**: `PreGameService.run` y `maybeAutoImport` atrapan todo (y un logger roto no puede lanzar: `safeLog`), el cálculo de la recomendación atrapa errores,
     los comandos del WebSocket y los listeners de estado (`champSelectListener`) van en try/catch, `advisor.run` lleva `.catch`, y en `index.ts` `process.on('unhandledRejection')` y `uncaughtException` **loguean y el server sigue** (es una app local de uso continuo).
     Tests con un logger pino REAL, con un logger que exige su `this`, y con cliente/logger/estado que lanzan: ninguno produce rechazos sin atrapar (verificado que los dos primeros FALLAN con el código viejo).

## Fase 8 — Scouting (implementada)

127. **Solo lo visible**: se consulta únicamente a rivales que la propia partida ya muestra con Riot ID (`Nombre#TAG`, sin bots); en champ select no se toca a nadie (no se des-anonimiza). Solo datos públicos de la API de Riot; sin key, el panel lo avisa y no se hace nada.
128. **Por etapas, con prioridad `scouting`** (por debajo de lo interactivo, por encima de la meta): (0) un `spectator-v5` con TU PUUID da el PUUID de los 5 rivales en un pedido (ahorra 5 consultas de cuenta; si falla, `account-v1` por jugador); (1) por jugador `league-v4` (rango/LP/racha), `champion-mastery-v4`
     del campeón actual y top 5 → aparecen enseguida; (2) `match-v5`: 8 partidas recientes de clasificatoria (1 + 8 pedidos por jugador, cacheadas 1 h) → racha, OTP por historial y smurf. Cada pedido pasa por el limitador de Riot; si una etapa falla queda lo ya mostrado.
     Solo se reconsulta si cambia el conjunto de rivales; al terminar la partida se limpia. Un jugador que falla no tira a los demás; una key inválida deja a todos en error con el motivo (sin reintentos en bucle).
129. **Etiquetas** (`scoutTags`, función pura con umbrales en `SCOUT_THRESHOLDS`): **OTP** (≥60 % de ≥6 partidas recientes con el campeón, o principal por maestría ≥100k y ≥2× el segundo), **Primera vez** (maestría < 3k y ninguna partida reciente con él), **En racha** (≥3 victorias seguidas o racha de liga),
     **Racha de derrotas** (≥4), **Smurf probable** (15–60 partidas clasificatorias con ≥62 % de victorias). Cada etiqueta lleva el dato que la respalda (tooltip); sin datos no hay etiqueta. Umbrales sin calibrar con partidas reales: ajustarlos con la experiencia.
130. **UI**: panel plegable "Scouting de rivales" bajo la partida, con campeón, rango (es_MX, % y partidas), maestría, últimas N y chips de etiquetas (rojo = amenaza: racha y smurf; verde = ventaja: primera vez, racha de derrotas; dorado = OTP).

## Bug: la tecla de Destello no se respetaba al importar

131. **Revisión punto por punto**: (1) `flashKey` sí llega a `PreGameService` (el `PUT /api/settings` dispara `onChange` → `onSettings` → recalcula; test con un `SettingsStore` real, D → F → D, persistido en disco); (2) la asignación era correcta (`spell1Id` = D, `spell2Id` = F; tests con D y F);
     (3) el logger ya no corta la importación (decisión 126). **Causa probable encontrada**: el CORS solo permitía `http://localhost:3000`; abriendo la web como `http://127.0.0.1:3000` (la IP que imprime el server) el navegador bloqueaba el **`PUT /api/settings`** y la UI se tragaba el error (`.catch(() => {})`),
     así que la tecla se quedaba en el valor guardado (D por defecto). Ahora el server acepta los equivalentes de loopback (`localhost`, `127.0.0.1`, `[::1]`, mismo puerto) y la UI muestra el error si no se pudo guardar. No pude confirmarlo en tu máquina: el reporte no decía qué se veía.
132. **Verificación y diagnóstico de los hechizos**: tras el `PATCH my-selection` se **lee** la selección (`GET my-selection`) y se compara con lo pedido; si no coincide (el cliente lo pisó o aún no lo aplicaba) se **reintenta una vez** y, si sigue distinto, el aviso dice "pedí X en D y Y en F pero quedaron A en D y B en F".
     La UI muestra "En el cliente: D … · F …" tras importar. Todo pedido que NO es de lectura a la LCU (PATCH/PUT/POST/DELETE) queda en el log con estado y cuerpo de la respuesta (`LCU: escritura`), y un rechazo trae el motivo de la LCU en el error (`LcuHttpError.body`).

## Fase 9 — Rediseño de la UI

133. **Jerarquía** (criterios de `docs/PLAN.md`): el **próximo ítem es el protagonista** (ícono de 192 px, nombre grande, barra de oro, "Comprá ahora" con los ítems y "te sobran N"); a la derecha **"Resto de la build"** en 6 slots con el ícono real (completados llenos, pendientes punteados, el próximo con borde dorado);
     al pie **el equipo enemigo en una fila** (campeón, KDA, etiquetas, ítems) con chips del equipo ("62% daño mágico", "2 tanques", "Poca curación"). Verificado con Playwright a 1920×1080: sin scroll y sin errores de consola.
134. **Color solo con significado**: dorado = comprar/acción, rojo = amenaza, verde = ventaja (p. ej. "Poca curación", "Primera vez"), neutro para todo lo demás. Se eliminaron las tarjetas de estado y las pastillas de fase: las **conexiones son 4 puntitos** en la barra superior (tooltip con el estado) y el título es contextual
     de una línea (`Yone · nivel 11 · min 18:42`; en champ select, campeón y posición). Panel lateral **plegable** (scouting, cambios de recomendación, eventos), recordado en `localStorage`.
135. **Champ select**: splash art del campeón de Data Dragon de fondo con capas oscuras. (El `<body>` ya no pinta fondo: lo tapaba.) **Tipografía**: Geist (paquete `geist`, local, sin pedir fuentes a internet) con números tabulares (`.num`).
136. **Animación y sonido**: la tarjeta del próximo ítem entra con una animación corta (respeta `prefers-reduced-motion`); **sonido opcional apagado por defecto** (un tono WebAudio, sin archivos) que suena solo cuando CAMBIA el ítem recomendado. `scripts/iniciar-nahizu.cmd` es el inicio rápido para Windows hasta tener el instalador.

## Fase 10 — Empaquetado con Tauri y releases

137. **Estructura**: `apps/desktop` (Tauri 2). La web se exporta como archivos estáticos (`NEXT_EXPORT=1 next build` → `apps/web/out`) y va dentro del webview; el server de Node va como **sidecar**. **Desvío del plan (pkg / Node SEA)**: en vez de compilar un ejecutable único, el instalador lleva el **Node del propio runner**
     (`binaries/node-x86_64-pc-windows-msvc.exe`, el nombre que exige Tauri) y el server empaquetado con esbuild en **un solo archivo ESM** (`resources/server.mjs`, 5 MB). Razones: Node SEA exige CommonJS (el server usa top-level await y `node:sqlite`) y `pkg` está discontinuado; con Node + un `.mjs` no hay nada que adaptar.
     Costo: el instalador pesa ~35–40 MB (Node comprimido). Probado: el bundle corre con un Node limpio, crea `nahizu-sensei.sqlite` y atiende la API.
138. **Rust** (`src-tauri/src/lib.rs`): arranca el sidecar con `NODE_ENV=production`, `NAHIZU_SUPERVISED=1`, `PORT=4000` y `DATA_DIR` = carpeta de datos de la app; guarda su salida en `server.log` (se recorta a 5 MB); lo **supervisa** (lo relanza si se cae o si la pantalla de configuración pide reiniciar; si se cae
     más de 5 veces en 30 s deja de reintentar) y lo cierra al salir. **Una sola instancia** (`tauri-plugin-single-instance`: dos servers pelearían por el puerto 4000). `cargo check` compila sin errores en Linux; **el build de Windows solo corre en Actions** (no se probó acá).
139. **Keys** (`secrets.json` en la carpeta de datos, permisos 0600): pantalla ⚙ Configuración con key de Riot, key y proveedor/modelo de la IA, y región. **Los valores nunca vuelven por la API** (solo "definida", origen y últimos 4); una variable de entorno gana sobre el archivo (`pnpm dev` con `.env` sigue igual). Se aplican al reiniciar:
     `POST /api/restart` termina el proceso solo si está supervisado (la app lo vuelve a levantar); en `pnpm dev` avisa que hay que reiniciar a mano. **Los pedidos que cambian algo exigen `Origin` propio** (403 si viene de otra página): ninguna web abierta en el navegador puede tocar tus keys.
     CORS ahora acepta también los orígenes del webview de Tauri (`tauri.localhost`, `tauri://localhost`).
140. **Auto-update**: el plugin se registra solo si existe `plugins.updater` en la config; esa config (clave pública + endpoint `…/nahizu-lol-bot-releases/releases/latest/download/latest.json` + `createUpdaterArtifacts`) está en `tauri.updater.conf.json` y **solo se aplica en los builds de release que tienen la clave de firma**.
     Sin eso, la app arranca igual (una clave pública vacía la dejaría rota) y el workflow publica el instalador con un aviso. **`pnpm desktop:signer`** genera el par (la pública a `tauri.updater.conf.json`; la privada al secret `TAURI_SIGNING_PRIVATE_KEY`, que nunca se commitea).
     La UI busca actualizaciones al abrir (botón "Actualización X.Y.Z") y en ⓘ Acerca de.
141. **Releases**: `.github/workflows/release.yml` (tag `vX.Y.Z` o ejecución manual) en `windows-latest`: verifica que tag, `tauri.conf.json`, `Cargo.toml` y `package.json` coincidan (`scripts/check-version.mjs`; `pnpm release:version X.Y.Z` los cambia juntos), corre typecheck y tests,
     prepara el sidecar, exporta la web y publica con `tauri-action` en **`ionetodeleon/nahizu-lol-bot-releases`** usando **`RELEASES_TOKEN`** (no el token de este repo). Hay además `ci.yml` (typecheck, lint, tests en cada push). Instalador NSIS por usuario (sin administrador), en español, `Nahizu Sensei_<versión>_x64-setup.exe`. Sin firma de Windows: el README explica SmartScreen.
142. **Pantalla Acerca de** con el aviso legal de Riot, versión y búsqueda de actualizaciones; README para amigos (descarga, SmartScreen, keys gratis de Groq, LoL en sin bordes, dónde está el log). Ícono "NS" dibujado con trazos (sin fuentes) para que se genere igual en cualquier equipo.
143. **Pendiente / preguntas abiertas**: (a) la **meta compartida** quedó resuelta en 144–149. (b) **Hotkeys globales**
     (plugin de global shortcut) llegan con el backlog 10. (c) El puerto 4000 es fijo: si está ocupado el server no arranca (queda en `server.log`).

## Meta compartida, retención y almacenamiento (pedido del autor)

144. **No se guarda el JSON crudo** (verificado y con test): el recolector pide `match` y `timeline` **sin caché**, extrae las filas derivadas y las descarta; la caché de Riot solo tiene escalera e ids de partidas y se **purga** lo vencido (antes nadie llamaba a `purge`). Encontrado y corregido: el scouting cacheaba 1 h el cuerpo de las partidas en SQLite;
     ahora `scoutMatch` no cachea en disco y lo reduce a (victoria, campeón) en **memoria**. El test busca marcadores del cuerpo crudo en el archivo de la base y en `riot_cache`.
145. **Retención**: `pruneParticipants` conserva las filas por participante del parche vigente y del anterior (el más nuevo que el vigente entre los que hay) y borra el resto, **recalculando antes los agregados** y **manteniéndolos** (`meta_agg` no se poda). Un grupo sin filas ya no se reagrega (antes habría borrado sus agregados): `aggregateGroup` lo deja como está.
     El core se calcula al agregar y se guarda (`core_step`), así sobrevive a la poda. Corre al terminar el recolector, cuando está ocioso y con `pnpm meta:prune` (con `VACUUM` + `wal_checkpoint(TRUNCATE)`). Nunca borra parches más nuevos que el vigente.
146. **`meta:status` muestra el tamaño**: bytes en disco (`.sqlite` + `-wal` + `-shm`), datos y espacio libre, y filas (y bytes, si SQLite trae `dbstat`) por tabla.
147. **Publicar (`pnpm meta:publish`)**: `buildMetaFile` exporta los agregados del parche solo de grupos con muestra suficiente y solo las categorías que la app lee (total, páginas de runas —las 8 más jugadas—, hechizos, botas, ítems con su rasgo enemigo, iniciales, orden de habilidades, core); se comprime (gzip) y se calcula su sha256.
     Se sube como asset del release **`meta`** (prerelease, sin "latest": no pisa el release de la app que usa el updater) junto con `meta-manifest.json` (los 3 parches más nuevos con hash, tamaño y fecha). Reemplaza los assets del mismo nombre; el token viaja solo en el header y nunca en los errores. `--dry-run` escribe los archivos sin subir.
148. **Descargar (`MetaSync`)** al iniciar, cada 6 h y con "Buscar ahora": manifiesto con **ETag** (304 = nada que hacer), baja solo los parches que cambiaron (**control de versión por hash**), verifica sha256 + gzip + schema (zod estricto: categorías desconocidas no entran) e importa en una transacción. **Caché local** en `<datos>/meta-cache` (por hash; limpia versiones viejas): sin internet usa el último manifiesto y lo ya importado.
     Importa el parche vigente y el anterior; un `schema` más nuevo que el de la app se rechaza con el aviso de actualizar; un archivo adulterado no se importa. **Una instalación que recolecta sus propios datos de un parche no lo pisa** (tiene filas locales). No hace falta key de Riot.
149. **`DATA_DIR` del instalador = `%APPDATA%\Nahizu Sensei`** (keys, ajustes, base, meta descargada): fuera del instalador, sobrevive a las actualizaciones. El log del server sigue en la carpeta de logs de la app. **Pendiente de verificar en un release real**: que el repo `nahizu-lol-bot-releases` tenga al menos un commit (GitHub no crea tags en repos vacíos) y que `RELEASES_TOKEN` alcance para los assets del release `meta`.
150. **Verificado en Linux (Xvfb) con el binario release**: la app arranca el sidecar (`/api/health` responde en el 4000), **lo relanza si se lo mata** y **lo relanza tras `POST /api/restart`** (pid nuevo), y deja `server.log` con cada inicio/terminación. También se construyó el bundle `.deb` (46 MB; lleva el Node como `usr/bin/node`, `server.mjs` e íconos). Lo que **no** se pudo probar acá: el build de Windows/NSIS y el auto-update (corren en Actions).

## Feedback de la partida #2 (Samira, UI nueva)

151. **Botas (punto 1)**: antes "ya tengo botas" exigía `kind === 'boots'` en Data Dragon; unas botas con otro tipo (o una mejora de misión sin tag) no contaban y la tarjeta seguía pidiendo Grebas hasta el minuto 22. Ahora `ItemIndex.isBoots/isUpgradedBoots` reconoce botas por tipo, por el tag `Boots`,
     por ser mejora de las Botas básicas (1001) o por armarse a partir de unas botas (receta, recursivo; también las mejoras de Ornn 32xxxx). Cualquier bota de nivel 2 o 3 (comprada o de misión, comprable o no) corta el aviso y la etapa de botas; las básicas no cuentan. Si comprás otras distintas de las recomendadas
     sale un aviso suave una sola vez ("Compraste X en lugar de Y"), sin "siguiente". Tests con 9 variantes de botas (incluidas tipo raro y misión) y otro contra el `item.json` real (se salta sin caché).
152. **Amenaza ponderada por el estado real (punto 2)**: cada enemigo tiene una **fuerza relativa** (1 = promedio de la partida, los 10 jugadores) = 1 + 0,55·(razón de oro estimado por ítems, con colchón para el early − 1) + 0,06·(nivel − promedio) + 0,05·(KDA neto − promedio) + 0,05·(legendarios − promedio), acotada a 0,3–2. Escala su `power` (mezcla de daño) y, con media sensibilidad,
     su curación/escudos/control. **Asesino cuenta como burst solo si fuerza ≥ 0,9**; "Amenaza" solo para el principal si fuerza ≥ 1,2; "Atrasado" (verde) si ≤ 0,75; `mainThreat` es `null` si nadie está realmente adelantado. El motivo de Ángel Guardián cita el estado ("Pyke (va 6/3/2 con 2 ítems) te puede matar de golpe") cuando va claramente adelantado.
     `vs_burst` pesa por la suma de fuerzas de los asesinos que cuentan. Tests con el MISMO equipo atrasado y adelantado. El prompt de la IA recibe la "forma" de cada enemigo y la instrucción de no justificar con uno atrasado. Los umbrales están en `THRESHOLDS` (sin calibrar con muchas partidas).
153. **IA que no aparece (punto 3)**: no se pudo reproducir sin tu partida, pero había tres huecos: el éxito se logueaba en `debug` y el fallo sin contexto; el punto verde "IA" solo significa "hay key" (seguía verde aunque cada llamada fallara); y UN id sobrante en `pathIds` invalidaba toda la respuesta. Ahora cada llamada queda en el log (`info`) con disparo
     (manual/automático), etapa, nº de opciones, elegido, motivo, confianza, **latencia, tokens y reintentos**; los fallos (`warn`) llevan el mismo contexto + el error. Solo el ítem elegido debe estar en la lista; los ids de la ruta ajenos o repetidos se descartan. La tarjeta muestra `ai`: **usada** ("✦ Justificación de la IA · 1,2 s"), **esperando**,
     **no hace falta** (una sola opción), **falló (con el motivo)** o **apagada** (sin key / key rechazada). Con una sola opción no se llama (en core y botas casi siempre es una; en situacionales hay varias).
154. **Histéresis (punto 4)**: la recomendación saltaba (Hexóptica → Colmillo → Hexóptica "porque compraste Espada larga") porque el camino empezado se evaluaba por progreso y un componente compartido bastaba. Ahora: (a) **si el camino empezado solo comparte componentes con el core, se sigue el core**; solo lo reemplaza si va más adelantado por `pathLead` (15 puntos de progreso)
     y entonces avisa; (b) **histéresis**: el objetivo del snapshot anterior (`previous`, guardado por el pipeline) se mantiene mientras siga siendo una opción del MISMO paso y la nueva primera no gane por `switchMargin` (10 puntos de puntaje); un cambio de etapa o haber comprado lo anterior reinicia. Tests: secuencia de compras sin oscilar, camino que solo comparte componente, retención con margen mayor/menor/igual y reinicio por etapa.
155. **Ranuras 4–6 con la meta (punto 5)**: el orden de compra se guarda hasta el 6.º legendario (`first3` ahora lleva 6; la clave del core sigue siendo de 3) y se agrega por ranura (`slot_item`: `4:6694`, con winrate y también según la composición enemiga). `MetaProvider.slotOptions(slot)` devuelve las opciones de esa ranura con su **n, winrate y participación**
     (≥3 partidas y ≥5 % de la ranura). En la etapa de situacionales, la ranura = legendarios completos + 1 (4 a 6): las opciones salen de ahí y se ordenan por **Wilson del winrate de la meta**; la composición/estado del rival **solo desempata** entre opciones con Wilson a menos de 0,02, **salvo una amenaza fuerte y real**
     (aportes de `vs_burst`/`vs_healing`/`vs_cc`/`vs_crit` ≥ 14: asesinos adelantados, mucha curación, control, críticos —NO el simple reparto AD/AP—), que adelanta ese ítem aunque tenga peor WR (y, si no está en la lista de la ranura, se agrega con un aviso). La tarjeta muestra "Ranura 4" y las opciones con su % y su `n` (preliminar si es chica).
     Sin datos por ranura (bases viejas, o meta publicada antes de esto) se usa el pool de ítems finales. Las ranuras viajan en la meta publicada (las 8 más jugadas por ranura). Hay que **volver a recolectar** para tener datos de las ranuras.
156. **Nombre del parche (5b)**: desde la temporada 15 Riot nombra por año (`25.x`, `26.x` = temporada + 10): Data Dragon `16.23.1` ≡ MetaSRC "26.23". `patchLabel` muestra "26.23 (16.23)" (los dos) en la tarjeta y en los avisos; es una deducción por la regla de nombres, no un dato de la API.
157. **Perfiles de la meta**: la build por defecto es un **estándar** como u.gg/op.gg/MetaSRC, no la de alto elo. Dos perfiles, con estos nombres en la UI: **"Builds (estándar)"** (por defecto; Esmeralda+ configurable con `META_STANDARD_MIN_TIER`, regiones `META_STANDARD_PLATFORMS` = la2, na1, euw1, kr) y **"Alto elo"** (Master+ de `META_HIGH_ELO_PLATFORMS` = kr). Se guardan por separado (columna `profile` en `meta_participants`/`meta_agg`, migración 5), cada uno con su `n`.
     Una partida de un Master de Corea cuenta en los dos perfiles (se guarda una fila por perfil); si ya estaba bajada por otro jugador, se copian sus filas sin pedirla de nuevo (`addMatchProfiles`). Las ligas con divisiones (Esmeralda a Diamante) se piden por páginas de `league-v4 entries/{cola}/{liga}/{división}` (una celda liga×división cada vez que quedan pocos jugadores sin revisar: muestreo parejo entre ligas y regiones). Presupuesto: `META_HIGH_ELO_SHARE` (25 %) del lote de cada plataforma con Corea son Master+, el resto las demás ligas.
158. **Perfil en la app**: el ajuste `metaProfile` elige el perfil; `MetaService.pick` usa ese y, si no tiene datos suficientes de ESE campeón, cae al otro y lo avisa (`profileFallback`). `MetaInfo` lleva perfil, nombre, etiqueta ("Builds (estándar) · Esmeralda+", que guarda quien recolecta o trae el archivo descargado) y `others` (el otro perfil con su `n` y si su core es distinto). La tarjeta de partida y la de champ select muestran "Builds (estándar) · Esmeralda+ · n=2.340", un interruptor para ver/importar la build de Alto elo
     (el cambio recalcula al instante) y "Alto elo arma distinto: A → B → C" cuando difieren.
159. **Publicación y descarga por perfil**: esquema 2 (`meta-<parche>-<perfil>.json.gz`, manifiesto por (parche, perfil), 3 parches de cada uno); los archivos del esquema 1 se leen como alto elo. `meta:publish` publica los dos; `MetaSync` baja los dos (el parche vigente y el anterior de cada uno) y limpia la caché por hash de lo que ya no se necesita.
160. **Meta programada en GitHub Actions** (`.github/workflows/meta.yml`): cada 6 h (y a mano) corre `meta:collect --minutes N` con `RIOT_API_KEY` como secret y después `meta:publish` (los dos perfiles) con `RELEASES_TOKEN`. La base SQLite pasa de una corrida a la otra con `actions/cache` (una caché nueva por corrida, se restaura la última), así no se repiten partidas y el parche nuevo se levanta solo. **El cron está apagado** hasta definir la variable de repo `META_CRON_ENABLED=1`: en un repo privado Actions da ~2000 min/mes, y
     4 corridas de 2 h al día son ~14.000. Opciones: repo público (sin límite), o bajar `META_RUN_MINUTES`/la frecuencia. Los parámetros se cambian con variables de repo (`META_STANDARD_MIN_TIER`, `META_STANDARD_PLATFORMS`, `META_HIGH_ELO_PLATFORMS`, `META_HIGH_ELO_SHARE`, `META_MIN_SAMPLE`, `META_RUN_MINUTES`).
161. **Simulador (`pnpm dev:mock`)**: levanta server + web con `SIM=1`, Data Dragon OFFLINE (`fixtures/ddragon`, snapshot mínimo escrito a mano con `pnpm fixtures:ddragon`: ids reales, nombres en español, precios y recetas aproximados), meta sintética (Samira y Yone, estándar y Alto elo), cliente de LoL FALSO (guarda lo que "Importar todo" le manda: runas, hechizos D/F, item set) e IA FALSA (endpoint OpenAI-compatible dentro del server que elige la sugerencia del motor). Usa `data-sim/`: no toca tu base ni tus keys.
     Los escenarios son JSON chicos en `fixtures/scenarios/` (campeón, aliados, enemigos, cuadros de partida con el estado completo de cada jugador y, para champ select, pasos). La página `/dev` (solo con `NEXT_PUBLIC_SIM=1`) maneja fase, tiempo (reproducir/pausar/velocidad/saltar/cuadro a cuadro), eventos a mano (comprar/vender/matar/subir de nivel, de vos o de cada enemigo), el cliente falso y un editor del JSON. Avanzar NO reinicia el pipeline (como una partida real); saltar hacia atrás sí.
162. **Un escenario por bug, y cada uno es un test**: `botas-reconocidas`, `pyke-atrasado-vs-adelantado`, `sin-saltos`, `ranuras-meta`, `eventos-sin-ruido`, `meta-estandar`/`meta-korea`, `champ-select`. Cada escenario trae sus `expect` (próximo ítem, etapa, aviso de botas, amenaza principal, cantidad de eventos, opciones de ranura, perfil) y todos cumplen reglas generales (sin ids pelados, sin ítems fuera de Data Dragon, sin ventas falsas de consumibles, sin saltos A→B→A). `pnpm sim:check [-v]` los corre por el pipeline real y los tests de `sim-scenarios.test.ts` los exigen.
163. **Verificación con navegador real** (`pnpm sim:verify`, necesita `pnpm dev:mock`): recorre los 8 puntos con Chromium a 1920×1080 y 390×844, guarda capturas en `docs/sim-verify/` y el resultado en `REPORT.md`. Encontró y arregló un bug real: en pantallas angostas el HUD no se veía (solo el panel lateral); ahora las columnas se apilan (`lg:`), los textos se envuelven y no hay scroll horizontal. Los íconos de Riot se reemplazan por cuadrados (no hay internet en el entorno de pruebas).
164. **Logo**: variante A (ensō + katana + NS) para 48 px o más y variante B (círculo segmentado) para 16 y 32 px, todo vectorial en blanco #FFFFFF, dorado #F5B841 y fondo #0B0F17, sin contorno (las piezas se separan con un halo del color del fondo). `pnpm logo:build` regenera los SVG (`assets/logo/make-logo.py`) y rasteriza PNG/ICO/ICNS con Chromium. Los íconos de Tauri (`apps/desktop/src-tauri/icons`) y el favicon salen de ahí; el logo horizontal "NAHIZU SENSEI" está en `apps/web/public`. Es una recreación a mano del boceto: el trazo de pincel del ensō y la S son más simples que el original.
165. **Release**: `tauri-action` mandaba como destino del release el SHA del repo de código, que no existe en el repo de releases ("target_commitish inválido"); ahora `releaseCommitish: main`. El repo de releases tiene que tener al menos un commit en `main`.
166. **Pantalla de perfil (lobby), primera versión**: el lobby muestra tu perfil con datos del PROPIO cliente (sin key de Riot): `/lol-ranked/v1/current-ranked-stats` (rango, PL, victorias, mejor rango, racha) y `/lol-match-history/v1/products/lol/current-summoner/matches` (últimas 20 partidas), leídos de forma defensiva (`parseRankedStats`, `parseMatchHistory`). El historial de LP se arma acá: un punto (liga, división, PL) cada vez que cambia el rango, en `lp_snapshots` (migración 6; solo derivados). El gráfico usa PL "absolutos" (cada división vale 100), así subir de liga se ve como subida.
     Por partida: **puntaje 0–10** (KDA hasta 4, farmeo contra la referencia del rol hasta 3 —en soporte no cuenta—, pocas muertes hasta 2, victoria 1) e **insignias** (Sin muertes, KDA alto, Carry, Gran farmeo, Visión, Muchas muertes). Resumen de las últimas 20 (victorias, KDA, promedio, CS/min, racha), tabla de campeones, distribución de roles, radar de 5 ejes contra una referencia APROXIMADA por rol (`ROLE_BENCHMARK`: no es de la liga del jugador) y historial paginado de a 10 con detalle expandible. Esqueleto mientras carga; 1920×1080 y 390×844 verificados.
     **Todavía no está**: línea de tiempo y comparación con el rival de línea por partida, dúos, maestrías, el "foco" del backlog #7, referencias por liga (hacen falta datos agregados) y partidas más allá de las 20 que da la LCU.
167. **"Meta Korea" pasa a llamarse "Alto elo"**: la publicación real salió con "Meta Korea" = 103.205 filas porque las partidas viejas de Master+ de la2, na1 y kr (migración 5: lo anterior era de alto elo) quedaron todas en ese perfil, y el estándar tenía solo 406 partidas en 10 combinaciones. En vez de filtrar solo `kr`, el perfil se llama **"Alto elo"** (Master+ de `META_HIGH_ELO_PLATFORMS`, por defecto la2, na1 y kr) y la etiqueta publicada lleva las regiones ("Alto elo · Maestro+ (la2, na1, kr)"); `meta:publish` arma la etiqueta desde la configuración, no desde lo guardado.
     **Respaldo**: mientras "Builds (estándar)" no tenga muestra para un campeón y rol (`META_MIN_SAMPLE`), la app usa "Alto elo" y lo avisa en la tarjeta de partida y en la de champ select ("Todavía no hay muestra de «Builds (estándar)» para este campeón y rol: te muestro «Alto elo» como respaldo"); apenas el estándar junta muestra, vuelve solo. Lo mismo al revés si se elige Alto elo y no tiene datos del campeón.
168. **Sin OP.GG**: se descartó usar el MCP de OP.GG; la única fuente es la API oficial de Riot. Se borró `pnpm meta:probe-opgg`.
169. **Proxy con códigos de invitación** (`apps/proxy`, Vercel + Upstash; ver `docs/PROXY.md`): para compartir la app con un grupo chico sin dar las keys, con la key PERSONAL de Riot (el texto de Riot la permite para "una comunidad privada chica"; la Production Key solo hace falta si se abre al público). Sin Discord: códigos `NAHIZU-XXXX-XXXX` (alfabeto sin 0/O/1/I/L) guardados en Redis, administrados con `pnpm proxy:invite crear|listar|revocar`; uno por defecto sirve para 1 instalación (la misma puede volver a canjear), con vencimiento opcional; revocar invalida las sesiones. El token de sesión se guarda hasta cerrar sesión y sobrevive a las actualizaciones.
     Rutas de Riot en lista cerrada con validación zod de entrada y de forma de salida; límite de Riot compartido en Redis (ventana deslizante aproximada por región, un poco debajo del real) y caché por endpoint; IA compatible con OpenAI (modelos y tope de tokens fijos). Cuotas por código (IA por día, Riot por minuto), tope global y kill switch (`PROXY_DISABLED=1`). Al tope diario de IA: aviso discreto y la app sigue con el motor. En la app: `ACCESS_MODE` = `proxy` por defecto en la instalada y `local` en desarrollo (y en el simulador); bienvenida con el código la primera vez; Configuración muestra "Acceso: <nombre> · activo" y "Cerrar sesión". El recolector de la meta sigue local con la key propia.
170. **Actualización en Windows (v0.2.1)**: el instalador NSIS fallaba con "Error abriendo archivo para escritura: …\Nahizu Sensei\node.exe" porque el sidecar de Node seguía vivo (al aplicar la actualización el plugin cierra la app de golpe y no pasa por `RunEvent::Exit`). Dos arreglos: (1) la web, ya descargada la actualización, llama al comando de Rust `prepare_update`, que frena al supervisor, mata el sidecar y sus hijos (`taskkill /F /T`) y espera a que `node.exe` se pueda abrir para escribir; si la instalación falla, `resume_server` lo vuelve a levantar. (2) El instalador trae `windows/hooks.nsh` (`NSIS_HOOK_PREINSTALL` y `NSIS_HOOK_PREUNINSTALL`) que mata cualquier `node.exe` cuya ruta esté dentro de la carpeta de instalación y espera a que se libere: sirve también al instalar a mano encima y al actualizar DESDE versiones viejas (la 0.1.0 y 0.2.0 no traen `prepare_update`, pero el instalador nuevo sí trae el gancho).
     CI: un job de Windows reproduce el bug (con el sidecar vivo `node.exe` no se puede sobrescribir), ejecuta el comando EXACTO del gancho (lo extrae de `hooks.nsh`) y comprueba que mueren los `node.exe` de la carpeta (hijos incluidos), que uno de otra carpeta sobrevive y que ya se puede sobrescribir; otro job compila el gancho con `makensis` y corre los tests de Rust de la espera de liberación (`src/procwait.rs`, solo `std`).
171. **`meta:status` con cobertura por perfil**: debajo del resumen de siempre, una sección por perfil ("Builds (estándar)" y "Alto elo") con cuántos campeón+rol alcanzan la muestra mínima sobre el total de combinaciones con datos (y cuántos campeones del juego no tienen ninguna partida), y la lista de los que NO llegan con su `n` y cuánto les falta (los más cerca primero, 25 por defecto). En el estándar marca "→ respaldo: Alto elo (n=…)" cuando la app usaría el alto elo para ese campeón y rol. `--all` lista todo (también los que sí llegan) y `--champ X` muestra un campeón: cada rol en cada perfil y qué usaría la app (estándar, alto elo de respaldo o solo la heurística). Lógica pura y probada en `src/meta/coverage.ts`.
172. **Actualizaciones con aviso, versión mínima y chequeo programado**: (1) al detectar una versión nueva aparece un aviso (abajo a la derecha) con la versión, las novedades del release en 2–3 líneas (`shortNotes`: sin títulos, viñetas ni el pie fijo debajo de `---`) y los botones «Actualizar ahora» y «Más tarde»; «Más tarde» le pide a Rust (`set_install_on_exit`) que instale sola al cerrar la app (en `RunEvent::ExitRequested` frena el server, descarga e instala), y el botón «Actualización X» de la barra sigue para reabrirlo. Las novedades salen de `docs/releases/<tag>.md` (el workflow las pone en el release; sin archivo, texto genérico).
     (2) **Versión mínima**: el proxy tiene `MIN_APP_VERSION` y la publica en `GET /api/health` (`minVersion`); la app manda su versión en `X-Nahizu-Version` y el proxy contesta **426** "Actualizá para seguir usando Nahizu Sensei" a lo que esté por debajo (las apps hasta la 0.3.0, que no mandan el encabezado, cuentan como 0.3.0). La app consulta el mínimo al abrir y cada 2 h, y también se bloquea si recibe un 426: pantalla "Actualizá para seguir usando Nahizu Sensei" con un solo botón. Solo en modo proxy y con versión conocida (nunca en desarrollo).
     (3) **Cuándo revisa** (`shouldCheckNow`): al abrir y cada 2 horas, nunca en medio de una partida (cargando o jugando): si toca y se está jugando, lo hace apenas termina y recién ahí avisa; no revisa hasta saber en qué fase está el juego. Verificado con navegador (`pnpm updates:verify`, con una actualización simulada en el simulador).
173. **Auditoría de secretos antes de hacer público el repo**: se revisaron los 926 blobs de TODO el historial (67 commits, todas las ramas y tags, también lo borrado) con expresiones para keys de Riot (`RGAPI-`), Groq (`gsk_`), GitHub (`github_pat_`, `ghp_…`), OpenAI/Anthropic, AWS, claves privadas (PEM y minisign/Tauri), Upstash, JWT, tokens de sesión (`nzs_`), códigos de invitación, la contraseña del lockfile de la LCU, correos y rutas personales, más los nombres de archivo (`.env`, `.sqlite`, `.db`, claves). **No hay ningún secreto real**: lo encontrado son valores de prueba (`RGAPI-aaaaaaaa-…`), códigos de ejemplo (`NAHIZU-XXXX-XXXX`) y hashes del lockfile. Las fixtures commiteadas son sintéticas (nombres "Aliado 1"…). Quedan dos datos personales menores: un commit con el correo del autor y un nombre de prueba (`Yonac`) en un test (ya reemplazado en el árbol actual; sigue en commits viejos). `.gitignore` ahora cubre también `*.db`, `*.pem`, `*.key`, `secrets.json`, `access.json`, `data*/` y las grabaciones de `pnpm record`.
174. **POST sin cuerpo (v0.3.1)**: los botones «Buscar ahora» (`POST /api/meta/sync`) y «Reiniciar» (`POST /api/restart`) mandaban `Content-Type: application/json` SIN cuerpo y Fastify contesta 400 "Body cannot be empty when content-type is set to 'application/json'". Dos arreglos: el cliente de Configuración solo manda ese encabezado cuando hay cuerpo, y el server toma un cuerpo vacío como `{}` (parser JSON propio; un JSON mal formado sigue siendo 400). Los otros POST sin cuerpo de la web (cerrar sesión) no mandaban el encabezado; todo queda cubierto con `test/empty-post.test.ts` (que falla sin el arreglo). Como la v0.3.0 ya estaba publicada e instalada, el arreglo sale en la **v0.3.1** (no se vuelve a publicar una versión ya entregada: el actualizador compara versiones y las apps ya instaladas no la bajarían).
175. **Cron de la meta**: la corrida de prueba (lanzada a mano) falló en «Comprobar la key de Riot» porque faltaba el secret `RIOT_API_KEY`; además el paso que guarda la base en caché corría aunque no se hubiera recolectado y habría dejado una caché vacía que la corrida siguiente restauraría. Ahora solo guarda si existe la base (`hashFiles('.nahizu-data/*.sqlite')`).
176. **Perfil del lobby, segunda pasada**: (1) singular/plural en todos los textos con cantidades (`plural`: "1 victoria", "2 victorias", "1 registro"…). (2) **Siempre 20 partidas**: la LCU trata `endIndex` como inclusivo (0..20 devuelve 21); ahora se pide 0..19 y además se ordena y recorta a `PROFILE_MATCH_LIMIT = 20`. (3) **Insignias** corregidas: las positivas miran muertes y victoria — _Carry_ exige ganar, ≥ 8 asesinatos, pocas muertes (≤ 5 o ≤ la mitad de sus asesinatos) y participar en ≥ 15 asesinatos (y en ≥ 55 % de los de su equipo si se conocen); _KDA alto_ exige KDA ≥ 5 con ≤ 4 muertes; una derrota 15/14/1 solo recibe "Muchas muertes".
     (4) **Referencia real por liga**: el colector suma, por liga y rol, lo que hizo CADA participante de cada partida nueva (asesinatos, muertes, asistencias, súbditos, visión, duración; tabla `meta_bench`, migración 7); el archivo publicado del perfil estándar lo lleva (`bench`) y las instalaciones sin datos propios lo importan (se queda la muestra más grande). El perfil compara el radar y el foco con la liga del jugador (mezcla ponderada por los roles que juega) cuando esa liga tiene ≥ 300 partidas; si no, usa la aproximada y lo dice ("tu liga (Platino, 2100 partidas de la meta)" vs "referencia aproximada… todavía no hay muestra de tu liga"). **Ojo**: lo ya recolectado no tiene estos datos (solo se guardaban derivados de build), así que la referencia se llena con lo que se recolecte de ahora en adelante, y solo de las ligas que se muestrean (`META_STANDARD_MIN_TIER`, por defecto Esmeralda: para tener Oro hay que bajarlo a `GOLD`).
     (5) Nuevo: **rival de línea** y participación en los asesinatos en el detalle de cada partida (`/lol-match-history/v1/games/{id}`, al expandir), **"Jugaste con"** (compañeros que se repiten, mínimo 2 partidas, con su winrate), **maestrías** (las 5 mejores) y **"Foco para la próxima"** (hasta 3 consejos con números, ordenados por la distancia a la referencia: muertes, farmeo, visión, KDA, racha; reglas fijas, sin IA). Todo sale del propio cliente; los nombres son los de tus partidas ya terminadas. Verificado con navegador (`pnpm sim:verify`).
177. **Modos de juego (ARAM, ARAM Caos, URF; Arena y práctica con la build de la Grieta)**: (1) Perfiles nuevos `aram`, `mayhem`, `urf` junto a `standard`/`high_elo`; se guardan con rol `ALL` (sin líneas) y se publican/descargan como cualquier perfil (`profileLabel` de un modo es solo su nombre). Los selectores de la Grieta (`SR_PROFILES`) no los incluyen. (2) **Colector**: `META_MODE_SHARE` (por defecto `aram=0.2,mayhem=0.05,urf=0.05`; la Grieta es el resto) reparte los JUGADORES del lote con un reparto suave determinístico; en un modo se piden SUS partidas (`matchIds` con la cola del modo: 450, 2400, 900/1900/1010), sin filtro de liga ni de campeón y sin bench de liga. Un modo que no devuelve partidas 15 jugadores seguidos (URF fuera de temporada) se saltea 6 h. (3) **En partida** (`gameMode` de la Live API) y **en el champ select** (cola leída de `gameData.queue.id` del gameflow de la LCU; `ChampSelectState.queueId`): `MetaService.selectFor` usa la meta del modo si hay muestra del campeón; si no, la de la Grieta con el aviso «Build de la Grieta (no hay datos de este modo)» (`MetaInfo.mode`/`modeNotice`). Arena (`CHERRY`) y la herramienta de práctica muestran la build de la Grieta (Arena con su aviso; aumentos de Arena quedan para después). (4) **ARAM**: umbrales de amenaza propios (`thresholdsFor`: control pesado desde 4, curación desde 2, un asesino pesa desde 1,0 y «adelantado» desde 1,35) porque los 5 rivales pelean siempre en una calle, y +6 al sustain (`LifeSteal`/`SpellVamp`/`HealthRegen`, motivo `aram_sustain`) porque no hay vuelta a base. (5) Champ select de ARAM: runas, hechizos (Destello + Marca por defecto, `FLASH_KEY` respetada) e item set («… · ARAM», no pisa el de la Grieta) salen de la meta del modo.
178. **Publicar la meta no baja la calidad**: `publish-cli` no reemplaza un archivo ya publicado del mismo parche y perfil si el nuevo tiene MENOS partidas (`PUBLISH_FORCE=1` lo fuerza). Motivo: la primera corrida del cron (cache vacío, 15 min) publicó 7.595/3.621 partidas encima de 336.991/128.451.
179. **Pasada de UX** (`docs/UX-AUDIT.md`): estilos de interacción globales en `globals.css`, `TooltipLayer` (un solo componente para todos los `title` y los textos cortados), `Toast`, `ConfirmButton` (solo cerrar sesión y quitar una key), `friendlyError` (nada de texto técnico) y `scripts/ux-audit.cjs` (capturas ×4 tamaños + chequeos automáticos).
180. **Recordatorio de habilidad (v3-1)**: la Live API trae el rango de cada habilidad (`activePlayer.abilities.X.abilityLevel`); con `nivel − suma de rangos` se sabe cuántos puntos hay sin gastar (`skillAdvice`, función pura de `packages/shared/src/skills.ts`). Reglas: R apenas se puede (6/11/16); en los niveles 1–3, el inicio de la meta (`skill_start`); después, la primera de la prioridad de maxeo de la meta (`skill_order`) que no esté al tope ni pase `ceil(nivel/2)`; si el jugador se desvió, sigue desde donde está. Sin orden fiable de la meta, sin rangos en la Live API o con campeones de formas/habilidades especiales (`NO_SKILL_ADVICE`: Jayce, Elise, Nidalee, Udyr, Kled, Gnar) no recomienda nada. Sale en `ItemRecommendation.skill` y se muestra como aviso en la tarjeta principal («Subí la E · inicio de la meta: Q E W»); en champ select se agrega «primeros niveles» a la línea de habilidades. Se apaga en Configuración (`skillReminder`). El ícono de la habilidad es la letra de la tecla (los íconos de habilidad no están en el catálogo local). Voz: cuando exista la cola de avisos por voz.
181. **Optimizador de compra al volver a base (v2-3)**: `planPurchase` pasó de voraz a búsqueda EXACTA sobre todas las formas de comprar los componentes del árbol del ítem objetivo (son pocas: comprar un nodo entero o combinar lo que hacen sus hijos). Orden de criterios: (1) más oro invertido en el objetivo (con 1.250 de oro y un ítem de Picacha 875 / Capa 850 / Rubí 400, elige Capa + Rubí = 1.250 y no solo la Picacha como hacía el voraz), (2) más útil contra el rival (resistencia mágica contra daño AP, armadura contra AD; solo desempata), (3) menos compras, (4) menos lugares; respeta los 6 lugares (cada compra descuenta las piezas que se fusionan). Si el objetivo ya se completa y sobra oro, sigue con los próximos 2 ítems de la build. Con lo que queda: Guardián de control (si no hay uno, desde el min 4 y no soy soporte) y Poción de vida (antes del min 15). Si el mejor plan no entra, `sell` sugiere qué vender (consumibles, luego iniciales, luego lo más barato; nunca el resto de la build). Un componente que sirve a dos ítems de la build se le asigna al primero que lo necesita. El server manda `leftover` exacto (las recetas descuentan: antes la UI sumaba precios y se pasaba) y `sellId`; se recalcula en cada snapshot, o sea al volver a base y cada vez que cambia el oro.
