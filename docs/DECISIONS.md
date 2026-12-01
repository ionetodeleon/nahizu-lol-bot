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
