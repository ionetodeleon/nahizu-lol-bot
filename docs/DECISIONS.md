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
