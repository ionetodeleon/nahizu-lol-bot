# Pedido de Production Key de Riot — Nahizu Sensei

Texto listo para pegar en el formulario de **Register Product** de https://developer.riotgames.com (el portal está en inglés, así que los textos a pegar van en inglés). Revisado contra las políticas vigentes el **2 de diciembre de 2026**: _General Policies_ (última actualización 29/05/2025), _League of Legends Developer API Policy_, _Developer Portal FAQs_ y _Terms of Use_. **Volvé a leerlas el día que lo envíes**: cambian.

## 0. Antes de enviar (checklist del autor)

| ✔   | Qué                                                                                                                                                                            | Estado                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| ☐   | Sitio publicado con **Términos y Privacidad** (Riot lo exige para verificar el sitio): `apps/site` en Vercel (ver `apps/site/README.md`)                                       | Hecho en código, falta URL |
| ☐   | Poner la URL real en `NEXT_PUBLIC_SITE_URL` (sitio) y en `apps/web/lib/links.ts` si no es `nahizu-lol-bot-landing.vercel.app`                                                           | Pendiente                  |
| ☐   | Aviso legal de Riot **a la vista**: en el pie del sitio y en «Acerca de» de la app                                                                                             | Hecho                      |
| ☐   | **Un producto por key**: registrá Nahizu Sensei como _un solo_ producto (app + proxy + cron de meta son el mismo producto, del mismo dueño). No uses la key para otro proyecto | Decisión tuya              |
| ☐   | Producto a nombre de un **grupo** del portal si algún día sumás gente                                                                                                          | Opcional                   |
| ☐   | Registrar el uso de la **League Client API (LCU)** (importar runas/hechizos/item set): Riot pide registrar el producto también por esto                                        | Incluido en el texto abajo |
| ☐   | Tener la app **funcionando y testeable por Riot** (prototipo completo): el instalador de la última release + un código de invitación de revisión                               | Crear código para Riot     |
| ☐   | La key **no va dentro de la app**: solo vive en Vercel (proxy) y en el secret de GitHub (cron). Cumple «Your API key may not be included in your code»                         | Cumple                     |

## 1. Lo que Riot evalúa y cómo lo cumplimos

Riot mira dos cosas: _¿el caso de uso es bueno y aprobado?_ y _¿el desarrollador demuestra que lo va a cumplir?_. Nuestro caso cae en dos usos aprobados de la lista oficial: **«Training tools that allow players to view their own match histories and aggregate stats»** y **«Game overlays that provide static data that is available prior to the game»** (builds y runas de la meta del parche), más **«Aggregate player stats (no specific players)»** (la meta).

| Regla de Riot                                                                               | Cómo lo cumplimos                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No usar información que no está en el cliente y da ventaja (ej.: cooldowns enemigos)        | No lee memoria ni pantalla. Los temporizadores de objetivos y summoners enemigos **los anota el jugador a mano o por voz**; la app no los detecta. Los **picos/ventanas de poder** (feature experimental) están **desactivados por defecto y fuera de este pedido** |
| No automatizar inputs ni alterar el objetivo del juego                                      | Cero automatización de teclado/mouse. «Importar todo» usa la LCU documentada y siempre lo dispara el jugador (o, opcionalmente, al bloquear campeón, con opción visible)                                                                                            |
| _«Should not remove game decisions, but may highlight decisions and give multiple choices»_ | Muestra **varias opciones** (ranuras 4–6 con alternativas ordenadas por el equipo enemigo) y explica el porqué; nunca compra ni elige por el jugador. Las alternativas son visibles, hay «Recalcular» y la IA solo reordena opciones que ya propone el motor        |
| No des-anonimizar jugadores que el juego no muestra                                         | En selección de campeones **no se consulta quién es cada rival** (los rivales no se identifican en ranked hasta cargar). El scouting de rivales sale de la partida en curso (Spectator API), cuando los nombres ya son públicos para todos en la pantalla de carga  |
| **No mostrar winrates de aumentos ni de ítems de Arena** (_Unapproved Use Cases_)           | La app **no muestra winrates, tiers ni «recomendado»** de aumentos de Arena/ARAM Caos ni de ítems de Arena: solo nombre, rareza, descripción y cuántas veces se eligen (`SHOW_AUGMENT_WINRATES = false`)                                                            |
| No ser un «data broker» entre la API de Riot y otra empresa                                 | El proxy es **backend propio de este único producto**: la app y el proxy son el mismo producto del mismo dueño. No hay API pública ni se revende el acceso                                                                                                          |
| No crear alternativas al ranking oficial (MMR/ELO)                                          | No calcula MMR/ELO ni ranking propio. Solo muestra el rango oficial que devuelve Riot                                                                                                                                                                               |
| No información previamente desconocida de la sesión de juego                                | Todo lo que muestra el HUD sale de lo que el jugador ya ve (ítems del equipo enemigo, objetivos, KDA) o de datos previos al juego (meta del parche)                                                                                                                 |
| Historial de partidas custom                                                                | No se muestra públicamente: el historial es local y solo del propio jugador                                                                                                                                                                                         |
| Aviso legal visible                                                                         | Pie del sitio, «Acerca de» de la app                                                                                                                                                                                                                                |
| Solo assets permitidos (Data Dragon / Press Kit)                                            | Íconos e imágenes de **Data Dragon**. Logo propio, sin logos de Riot                                                                                                                                                                                                |
| Gratis, sin apuestas, sin publicidad                                                        | Sin monetización ni publicidad                                                                                                                                                                                                                                      |
| Key segura (HTTPS, nunca en el código)                                                      | La key vive en variables de entorno del proxy; todo va por HTTPS; el proxy nunca la devuelve ni la loguea                                                                                                                                                           |

## 2. Texto para el formulario (pegar tal cual)

**Product name:** Nahizu Sensei

**Product website:** `https://nahizu-lol-bot-landing.vercel.app` (reemplazar por la URL final)

**Privacy Policy:** `https://nahizu-lol-bot-landing.vercel.app/privacidad` · **Terms of Service:** `https://nahizu-lol-bot-landing.vercel.app/terminos`

**Contact:** ionetodeleon@gmail.com · Discord: Nahizu

**Product description:**

> Nahizu Sensei is a free desktop companion for League of Legends players in Latin America (LAS), written in Spanish. It runs in the player's second monitor (or phone, on their home network) and recommends runes, summoner spells, item builds and skill order based on the patch's aggregate data and on the champions that are visible in the game. It explains each recommendation in one sentence so the player learns, and always shows several options: the player makes every decision.
>
> It does not read game memory, does not capture or analyze the screen, does not inject code and does not automate any input. Objective timers and enemy summoner cooldowns are entered manually (or by voice) by the player. The only action on the League client is importing a rune page, summoner spells and an item set through the documented League Client API, always triggered by the player. After each game it shows a short post-game review (CS vs. a reference, build vs. recommendation) based on the player's own match data.
>
> The product is free, has no ads and no monetization. It is invitation-only during the initial release. It does not show win rates for Augments or Arena items.

**Product type / use case:** Training tool (own match history and aggregate stats) + pre-game static-data overlay.

**How do users access the product?** Windows desktop app (Tauri), downloaded from the public GitHub releases of the project and linked from the website. Access requires an invitation code (a one-time redeem, stored locally as a session token). No Riot account credentials are ever requested.

**Riot API endpoints used and why:**

| Endpoint                                                                           | Why                                                                                                                          |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `account-v1` `/riot/account/v1/accounts/by-riot-id/{name}/{tag}`                   | Resolve the player's own Riot ID to a PUUID                                                                                  |
| `league-v4` `entries/by-puuid`                                                     | Show the player's rank (own profile)                                                                                         |
| `league-v4` `challengerleagues`, `grandmasterleagues`, `masterleagues` + `entries` | Build the aggregate meta (builds/runes by champion), no individual profiles                                                  |
| `champion-mastery-v4` `by-puuid`, `by-champion`                                    | Show the player's own mastery / suggest comfortable picks                                                                    |
| `match-v5` `by-puuid/{puuid}/ids`, `matches/{id}`, `matches/{id}/timeline`         | Own match history & post-game review; aggregate stats for the meta (only public match data, aggregated, no PUUIDs published) |
| `spectator-v5` `active-games/by-summoner/{puuid}`                                  | Current game: champions of both teams to adapt the item recommendation, only while the player is in game                     |
| `lol-status-v4` `platform-data`                                                    | Show Riot API status to the player                                                                                           |
| Data Dragon / CommunityDragon static data                                          | Names, icons, items, runes (Data Dragon); augment names (CommunityDragon)                                                    |
| League Client API (LCU, local) and Live Client Data API (local)                    | Import runes/spells/item set at player's request; read the player's own in-game state (visible information only)             |

**Estimated request volume** (adjust with real numbers before sending):

> Initial release: up to ~300 invited users, ~60 concurrent at peak. A typical session does about 5 requests at start (account, rank, mastery, match ids, status) and about 20 match/timeline lookups for the post-game review, plus one active-game lookup per game (cached 15 s). Estimated peak: **below 10 requests/second**, daily average **below 40,000 requests/day**. A scheduled job collects aggregate meta data (public matches of high-elo players) and is capped to **≤20% of the rate limit** through configuration.

**Caching and rate limiting:**

> All Riot requests go through our own backend (a serverless proxy that is part of this single product). It enforces a sliding-window limit per routing region below the real limit of the key (configurable via environment variables) and honors `Retry-After` on 429. Responses are cached: finished matches and timelines 30 days (they never change), rank 10 min, leagues 30 min, mastery 1 h, accounts 24 h, active game 15 s. Cache hits do not consume quota. Per-user and global quotas prevent any single installation from exhausting the key, and there is a kill switch. The API key is only stored in server environment variables, never in the distributed app.

**Data storage and privacy:**

> The player's Riot ID, match history and settings are stored locally on their PC. The backend stores only cached public API responses (up to 30 days), the invitation code, and per-code usage counters. No data is sold or shared for advertising. Players can request deletion at any time (contact above). See the Privacy Policy.

**Compliance with Riot policies (summary for reviewers):**

> The product only highlights decisions and always offers multiple options; it never decides or automates for the player. It does not use any information that is not already available to the player in the client, does not de-anonymize hidden players (champion select identities are not looked up), does not display win rates for Augments or Arena items, does not compute MMR/ELO, shows the required legal boilerplate on the website and in the app, and uses only Data Dragon / allowed assets. We will register any new feature through the product page before releasing it.

**Legal boilerplate (already shown in the site footer and in the app, «Acerca de»):**

> Nahizu Sensei isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

## 3. Qué mostrarle a Riot (flujo de usuario)

Riot necesita ver el flujo del jugador. Prepará: (1) el sitio con el botón «Descargar gratis»; (2) la pantalla de bienvenida con el código de invitación; (3) un código de revisión (`pnpm proxy:invite crear "Riot review" --vence 60d`); (4) las capturas de `docs/sim-verify/` y `apps/site/public/shots/`. El simulador (`pnpm dev:mock`) permite recorrer lobby → selección → partida → post-partida sin tener el juego abierto.

## 4. Después de la aprobación: cambiar de key solo con variables de entorno

Nada de código. La key de producción reemplaza a la personal y los límites se ajustan por variable:

| Dónde                                                 | Variable                                                             | Ejemplo con Production Key (500/10 s y 30.000/10 min por región)                 |
| ----------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Proxy** (Vercel → Settings → Environment Variables) | `RIOT_API_KEY`                                                       | la key nueva                                                                     |
|                                                       | `RIOT_LIMITS` (ventanas por región de routing, `pedidos/segundos,…`) | `400/10,24000/600` (un margen del 20 % por debajo del real)                      |
|                                                       | `DEFAULT_RIOT_PER_MIN`, `GLOBAL_RIOT_PER_MIN`                        | por ejemplo `120` y `4000`                                                       |
| **Cron de la meta** (GitHub)                          | secret `RIOT_API_KEY`                                                | la key nueva                                                                     |
|                                                       | variable de repo `RIOT_LIMITS` (el cron la lee como `RIOT_LIMITS`)   | `100/10,6000/600` (el cron se queda en ≈ 20 % para no competir con los usuarios) |
| **PC del autor** (`.env`)                             | `RIOT_API_KEY`, `RIOT_LIMITS`                                        | igual que arriba                                                                 |

- Con el límite de Riot (500/10 s ≈ 50 req/s por región) ya no hace falta que `meta:collect` espere: sube la cantidad de partidas por corrida sin tocar código.
- Si Riot devuelve 429, el cliente respeta `Retry-After`; si ves 429 seguidos, bajá `RIOT_LIMITS`.
- Rotá la key en el portal si se filtra, y cambiala en Vercel y en el secret de GitHub (no hay que republicar la app).

## 5. Riesgos que tenés que conocer antes de enviar

1. **Aumentos y Arena**: Riot prohíbe winrates de aumentos y de ítems de Arena. La app ya no los muestra, pero el servidor **sigue calculándolos** (tablas internas). Si Riot lo objeta, se pueden dejar de recolectar quitando `arena`/`mayhem` de `META_MODE_SHARE`.
2. **«Highlight, not remove decisions»**: el texto «Comprá ahora» y el ítem protagonista pueden leerse como «dictar decisiones». Mitigación: siempre hay alternativas y explicación. Si el revisor lo marca, hay que bajar el tono («Opción destacada»).
3. **Proxy y «no sublicensing»**: el proxy debe ser claramente parte del _mismo_ producto. Evitá permitir que terceros construyan sobre él. Si Riot lo cuestiona, la alternativa es que cada usuario use su propia key personal.
4. **Picos de poder / ventanas de poder** y cualquier alerta de timing enemigo: apagado por defecto y **no mencionado** en el pedido. No lo actives para producción sin consultarlo con Riot.
5. **Live Client Data API**: mostramos solo lo que ya está visible. No confirmamos todavía con el juego abierto si la API local expone los aumentos ofrecidos: si lo hace, es información que el jugador ya ve en pantalla.
6. **Datos en el sitio**: la política de privacidad describe lo que hace hoy la app. Si agregás analítica, cookies o nuevos datos, **actualizala antes**.
