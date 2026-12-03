# Pedido de Production Key de Riot — Nahizu Sensei

Todo lo que hace falta para completar el formulario de **Register Product** en https://developer.riotgames.com. Los textos a pegar van en inglés (el portal está en inglés). Revisado contra las políticas vigentes el **3 de diciembre de 2026**: _General Policies_ (actualizadas el 29/05/2025), _League of Legends Developer API Policy_, _Developer Portal_ y _FAQs_. **Volvé a leerlas el día que lo envíes.**

> **Aviso sobre los campos.** El formulario está detrás del login y no pude verlo. Los campos de la sección 3 salen de lo que Riot documenta que pide (nombre, descripción detallada, sitio, ToS y privacidad, flujo de usuario, endpoints, volumen) y de cómo lo piden los productos registrados. Si el formulario real tiene otro orden o campos extra, copiá de acá lo que corresponda.

## 1. Datos para copiar

| Dato                        | Valor                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| **Nombre del producto**     | `Nahizu Sensei`                                                                                   |
| **Sitio web**               | `https://nahizu-lol-bot-landing.vercel.app`                                                       |
| **Política de privacidad**  | `https://nahizu-lol-bot-landing.vercel.app/privacidad`                                            |
| **Términos de uso**         | `https://nahizu-lol-bot-landing.vercel.app/terminos`                                              |
| **Descarga**                | `https://github.com/ionetodeleon/nahizu-lol-bot-releases/releases/latest` (instalador de Windows) |
| **Verificación de dominio** | `https://nahizu-lol-bot-landing.vercel.app/riot.txt` (ver sección 4)                              |
| **Contacto**                | ionetodeleon@gmail.com · Discord: Nahizu                                                          |
| **Región objetivo**         | LAS (la2), también funciona en otras regiones                                                     |
| **Tipo**                    | Production (no «personal»)                                                                        |
| **Capturas**                | `docs/riot-screenshots/` (6 imágenes, ver sección 5)                                              |

## 2. Decisión: producto nuevo «Nahizu Sensei» (no reutilizar «LOL NAHIZU BOT»)

**Recomendación: registrá un producto nuevo de tipo Production llamado «Nahizu Sensei» y dejá «LOL NAHIZU BOT» (key personal) vivo hasta que te aprueben.**

- **El tipo se elige al registrar.** Riot distingue dos caminos: _personal_ (para «el desarrollador o una comunidad privada chica»; se registra sin verificación y **no puede recibir aumento de límites**) y _production_ (requiere sitio verificado y prototipo funcional). «LOL NAHIZU BOT» es el primero. Un producto personal no se convierte en production: se registra otro.
- **Un producto por key.** Cada proyecto se registra y se aprueba por separado. Seguís usando la key personal para el proxy y el cron mientras el nuevo está en revisión; después cambiás las variables (sección 7) y retirás el producto viejo.
- **El nombre tiene que coincidir con todo lo demás**: el sitio, la app, el aviso legal («Nahizu Sensei isn't endorsed by Riot Games…») y el instalador ya dicen «Nahizu Sensei». Un nombre distinto en el formulario obliga a explicar la diferencia.
- **«LOL» en el nombre es un riesgo innecesario.** League of Legends® es una Riot Mark; las políticas limitan el uso de sus marcas y piden no sugerir respaldo. «Nahizu Sensei» no usa ninguna.
- No hace falta tocar el nombre de la app: ya es «Nahizu Sensei». Lo único que cambia es el nombre del _producto en el portal_. Mencioná en la descripción que reemplaza al producto personal «LOL NAHIZU BOT» del mismo desarrollador (así no parece un duplicado).
- Si el portal te deja editar el nombre del producto viejo, igual conviene el nuevo: el viejo quedó registrado como personal.

## 3. Texto campo por campo (pegar tal cual)

### Product name

```
Nahizu Sensei
```

### Short description (one line)

```
Free Spanish-language companion for League of Legends: runes, items and post-game review that adapt to your match, with no automation.
```

### Detailed product description

```
Nahizu Sensei is a free desktop companion for League of Legends players in Latin America (LAS), written in Spanish. It runs on the player's second monitor (or on their phone, over their home network) and recommends runes, summoner spells, item builds and skill order, based on the current patch's aggregate data and on the champions visible in the game. Each recommendation comes with a one-sentence explanation so the player learns, and the app always shows several options: the player makes every decision.

What it does, by stage:
- Lobby: the player's own profile (rank, recent matches, most played champions, weekly goals).
- Champion select: suggested runes, summoner spells and item set for the locked champion, and the expected lane opponent. A button imports the rune page, spells and item set into the client through the documented League Client API. It only acts when the player clicks (or ticks an optional "import when I lock in" box).
- In game: next item and the rest of the build, adapted to the visible enemy team (for example, anti-heal or armor against what the enemies built); skill order; objective timers that the player enters manually or by voice; an Arena / ARAM Mayhem augment browser that lists augment names, rarity, description and how often each is picked (it does NOT show win rates).
- Post-game: a short review with three learning points (CS vs. a per-role reference, build vs. the recommendation).

What it does not do: it does not read game memory, does not capture or analyze the screen, does not inject code, does not send keystrokes or clicks, does not show hidden information (it does not look up opponents in champion select) and does not track enemy cooldowns automatically. It does not compute MMR/ELO or replace the ranked ladder.

The product is free, has no ads and no monetization. During this initial release access is by invitation code. It replaces the personal-key product "LOL NAHIZU BOT" registered by the same developer, which will be retired once this product is approved.
```

### Product website / Privacy Policy / Terms of Service

```
https://nahizu-lol-bot-landing.vercel.app
https://nahizu-lol-bot-landing.vercel.app/privacidad
https://nahizu-lol-bot-landing.vercel.app/terminos
```

### How do players access the product? (user flow)

```
1. The player opens the website and clicks "Descargar gratis", which downloads the Windows installer from the project's public GitHub releases.
2. On first launch the app asks for an invitation code (one-time redeem; the code is obtained from the developer by Discord or email). No Riot credentials are ever requested.
3. With the League client open, the app detects the lobby, champion select and game by itself, using the local League Client API and the Live Client Data API.
4. Riot API data (rank, match history, mastery, current game) is requested through the developer's own backend, which holds the API key; the key never ships inside the app.
5. After each game the app shows a short review.
Screenshots of each step are attached.
```

### Riot API endpoints used and why

| Endpoint                                                                   | Why                                                                                                                                                          |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `account-v1` `by-riot-id/{gameName}/{tagLine}`                             | Resolve the player's own Riot ID to a PUUID                                                                                                                  |
| `league-v4` `entries/by-puuid`                                             | The player's own rank                                                                                                                                        |
| `league-v4` `challengerleagues`, `grandmasterleagues`, `masterleagues`     | Choose the high-elo sample for the aggregate meta (no individual profiles are shown)                                                                         |
| `champion-mastery-v4` `by-puuid`, `by-champion`                            | The player's own mastery                                                                                                                                     |
| `match-v5` `by-puuid/{puuid}/ids`, `matches/{id}`, `matches/{id}/timeline` | The player's own match history and post-game review; aggregate statistics (builds and runes per champion and role, published without any player identifiers) |
| `spectator-v5` `active-games/by-summoner/{puuid}`                          | The player's current game: the champions on both teams, only while the player is in game, to adapt the item recommendation                                   |
| `lol-status-v4` `platform-data`                                            | Show the Riot API status to the player                                                                                                                       |
| Data Dragon (and CommunityDragon for augment names)                        | Names, icons, items, runes, champions                                                                                                                        |
| League Client API (local)                                                  | Import a rune page, summoner spells and an item set when the player asks; read the current phase and picks                                                   |
| Live Client Data API (local)                                               | Read the player's own in-game state (items, level, gold, events)                                                                                             |

### Estimated request volume

```
Initial release: up to ~300 invited users, ~60 concurrent at peak. A typical session makes about 5 requests at start (account, rank, mastery, match ids, status) and about 20 match and timeline lookups for the post-game review, plus one active-game lookup per game (cached 15 s). Estimated peak: below 10 requests per second; daily average below 40,000 requests per day. A scheduled job collects aggregate meta data from public high-elo matches and is configured to use at most ~20% of the rate limit.
```

_(Ajustá los números a tu expectativa real antes de enviar. Es una estimación honesta del uso, no una promesa de Riot.)_

### Rate limiting and caching

```
All Riot requests go through our own backend (a serverless proxy that is part of this single product). It enforces a sliding-window limit per routing region below the real limit (configurable through environment variables) and honors Retry-After on 429 responses. Responses are cached: finished matches and timelines for 30 days (they never change), rank 10 min, leagues 30 min, mastery 1 h, account lookups 24 h, active game 15 s. Cache hits do not consume quota. Per-user and global quotas prevent any single installation from exhausting the key, and a kill switch can disable the backend instantly. The API key is stored only in server environment variables and in a repository secret for the scheduled job; it is never in the distributed app.
```

### Data storage and privacy

```
The player's Riot ID, match history and settings are stored locally on their PC. The backend stores only cached public API responses (up to 30 days), the invitation code, and per-code usage counters. Voice or text questions to the in-app assistant are forwarded to an AI provider to generate the answer; they do not include the Riot ID. No data is sold or shared for advertising. Players can ask for deletion at any time (contact above). The Privacy Policy details everything.
```

### Policy compliance (summary for reviewers)

```
- Highlights decisions, never removes them: several options are always shown (for example, item slots 4-6 with alternatives) and the player chooses. Nothing is bought, picked or clicked for them.
- No hidden information: no memory reading, no screen analysis, no automatic tracking of enemy cooldowns (enemy summoner and objective timers are entered by the player). The app does not look up opponents in champion select; role guesses use only the champions visible to the player.
- No automation: the only action on the client is importing runes, spells or an item set, and only when the player clicks.
- No win rates for Augments or Arena items: the app shows names, rarity, descriptions and pick rate ("how often it is chosen") instead.
- No MMR/ELO calculators; rank shown is Riot's.
- Legal boilerplate shown on the website footer and in the app's About dialog.
- Uses only Data Dragon / allowed assets; no Riot logos.
- Free, no ads, no gambling, no monetization.
- Own backend only: it serves this single product; no third parties get API access (no data broker).
- Any new feature will be registered through the product page before release.
```

### Legal boilerplate (already on the site footer and in «Acerca de» of the app)

```
Nahizu Sensei isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
```

## 4. Verificación del sitio (`riot.txt`)

Riot exige un sitio verificado: después de enviar la solicitud te dan un **texto (código)** que hay que subir a tu dominio. Dejé `apps/site/public/riot.txt` con un marcador; el deploy lo sirve en `/riot.txt`.

1. Enviá la solicitud (sección 6). El portal te muestra el código de verificación.
2. Abrí `apps/site/public/riot.txt`, **reemplazá todo el contenido por el código exacto** (una sola línea, sin espacios extra) y commiteá a `main`.
3. Esperá el redeploy de Vercel y comprobá que `https://nahizu-lol-bot-landing.vercel.app/riot.txt` muestra ese código.
4. Volvé al portal y tocá verificar. Mientras diga «unverified», Riot no procesa la solicitud.

Si Riot te pide otro nombre de archivo o una ruta distinta (por ejemplo dentro de `.well-known/`), se cambia en `apps/site/public/`.

## 5. Capturas para adjuntar (`docs/riot-screenshots/`)

Salen del simulador con íconos reales de Data Dragon, sin «MODO MOCK», sin «[IA simulada]» y sin el panel de scouting vacío (`pnpm dev:mock` y `pnpm site:shots`). El simulador no tiene una key de Riot, por eso no hay scouting; **las capturas representan la interfaz real, no datos reales de una cuenta**. Decilo si Riot pregunta.

| Archivo                        | Qué muestra                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| `1-lobby-perfil.png`           | Perfil propio: rango, historial de LP y últimas 20 partidas                          |
| `2-seleccion-de-campeones.png` | Runas, hechizos e item set sugeridos y el botón «Importar todo» (acción del jugador) |
| `3-en-partida.png`             | Próximo ítem con explicación, resto de la build y objetivos; opciones, no órdenes    |
| `4-aumentos-arena.png`         | Aumentos de Arena: nombre, rareza, cantidad y «uso» (**sin winrate**)                |
| `5-post-partida.png`           | Revisión de fin de partida con tres puntos para mejorar                              |
| `6-celular.png`                | La misma pantalla en el celular, como segundo monitor                                |

## 6. Pasos en orden

1. **Esperá a que el sitio esté arriba**: abrí `https://nahizu-lol-bot-landing.vercel.app`, `/privacidad`, `/terminos`; revisá que el botón de descarga lleve a la v0.8.0.
2. **Instalá la v0.8.0** en tu PC y comprobá que abre y que el ícono es el nuevo.
3. **Creá un código de invitación para Riot** (`pnpm proxy:invite crear "Riot review" --vence 60d`): lo piden para probar el producto.
4. En developer.riotgames.com: **Register Product** → tipo **Production** → nombre **Nahizu Sensei**.
5. Pegá los textos de la sección 3 (campo por campo) y los enlaces de la sección 1. Adjuntá las 6 capturas.
6. Enviá. Riot te da el código de verificación.
7. Hacé la sección 4 (`riot.txt`) y verificá.
8. Respondé los mensajes de Developer Relations en el portal (es el canal oficial). Si piden el código de revisión, pasalo ahí.
9. Mientras esperás, seguí con la key personal y **no abras el producto al público** (una key personal no puede sostener un producto público, ni siquiera una beta abierta).
10. Cuando aprueben: sección 7.

## 7. Después de la aprobación: cambiar de key solo con variables

Nada de código. La key de producción reemplaza a la personal y los límites se ajustan por variable:

| Dónde                                                 | Variable                                                  | Ejemplo con Production Key (500/10 s y 30.000/10 min por región)              |
| ----------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Proxy** (Vercel → Settings → Environment Variables) | `RIOT_API_KEY`                                            | la key nueva                                                                  |
|                                                       | `RIOT_LIMITS` (ventanas por región, `pedidos/segundos,…`) | `400/10,24000/600` (20 % por debajo del real)                                 |
|                                                       | `DEFAULT_RIOT_PER_MIN`, `GLOBAL_RIOT_PER_MIN`             | por ejemplo `120` y `4000`                                                    |
| **Cron de la meta** (GitHub)                          | secret `RIOT_API_KEY`                                     | la key nueva                                                                  |
|                                                       | variable de repo `RIOT_LIMITS`                            | `100/10,6000/600` (el cron queda en ≈ 20 % para no competir con los usuarios) |
| **PC del autor** (`.env`)                             | `RIOT_API_KEY`, `RIOT_LIMITS`                             | igual que arriba                                                              |

- Si Riot devuelve 429 seguidos, bajá `RIOT_LIMITS`.
- Si la key se filtra, rotala en el portal y cambiala en Vercel y en el secret de GitHub (no hace falta republicar la app).
- Retirá el producto personal «LOL NAHIZU BOT» cuando todo ande con la nueva.

## 8. Qué mira Riot y cómo lo cumplimos

Riot evalúa si el caso de uso es bueno y si demostrás que lo vas a cumplir (prototipo funcional, sitio completo, flujo claro). Nuestro caso cae en usos aprobados de su lista: _training tools that allow players to view their own match histories and aggregate stats_, _game overlays that provide static data available before the game_ y _aggregate player stats (no specific players)_.

| Regla de Riot                                                                             | Cómo lo cumplimos                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No usar información fuera del cliente que dé ventaja (ej.: cooldowns enemigos)            | No lee memoria ni pantalla; los temporizadores los anota el jugador. **Ventanas y picos de poder: apagados por defecto y fuera de este pedido**         |
| No automatizar inputs ni alterar el objetivo del juego                                    | Cero teclas o clicks automáticos; «Importar todo» usa la LCU documentada y la dispara el jugador                                                        |
| «Should not remove game decisions, but may highlight decisions and give multiple choices» | Siempre varias opciones y explicación; nunca elige por el jugador                                                                                       |
| No des-anonimizar jugadores que el juego no muestra                                       | En la selección de campeones no se consulta quién es cada rival. El scouting sale de la partida en curso, cuando los nombres ya son visibles para todos |
| **No winrates de aumentos ni de ítems de Arena**                                          | No se muestran. Solo nombre, rareza, descripción y porcentaje de uso (`SHOW_AUGMENT_WINRATES = false`)                                                  |
| No ser «data broker» entre la API y otra empresa                                          | El proxy es backend propio de este único producto                                                                                                       |
| No alternativas al ranking oficial (MMR/ELO)                                              | No existen; solo se muestra el rango de Riot                                                                                                            |
| Aviso legal visible                                                                       | Pie del sitio y «Acerca de» de la app                                                                                                                   |
| Solo assets permitidos                                                                    | Data Dragon; logo propio, sin logos de Riot                                                                                                             |
| Key segura (HTTPS, nunca en el código)                                                    | Variables de entorno en Vercel y secret en GitHub; HTTPS siempre                                                                                        |
| Historial de custom games no público                                                      | El historial es local y solo del propio jugador                                                                                                         |

## 9. Riesgos que tenés que conocer antes de enviar

1. **Porcentaje de uso de aumentos**: Riot prohíbe winrates, no habla de popularidad. Es una interpretación razonable pero no una aprobación explícita; si el revisor lo objeta, se quita sin tocar el resto.
2. **El servidor sigue calculando winrates de aumentos** (internamente, para la meta). Si Riot lo cuestiona, se deja de recolectar quitando `arena` y `mayhem` de `META_MODE_SHARE`.
3. **«Highlight, not remove decisions»**: el «Comprá ahora» y el ítem protagonista pueden leerse como «dictar». Mitigación: alternativas y explicación siempre visibles; si lo marcan, se baja el tono.
4. **Proxy y sublicencia**: debe verse como parte del mismo producto; no permitas que terceros se apoyen en él.
5. **Prototipo**: Riot no acepta GitHub en lugar de una app/sitio funcional. El sitio y el instalador tienen que andar el día del envío.
6. **Privacidad**: la política describe lo que hace hoy la app. Si sumás analítica, cookies o datos nuevos, actualizala antes.
7. **No usar la key personal para público**: mientras esté en revisión, la app sigue siendo para un grupo chico e invitado.
