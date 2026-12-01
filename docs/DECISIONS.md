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
