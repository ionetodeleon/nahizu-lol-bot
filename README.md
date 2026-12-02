# Nahizu Sensei

Asistente de **runas, hechizos e ítems en tiempo real** para League of Legends (LAS), pensado para un segundo monitor. Todo en español (es_MX).

- En el **champ select** te muestra las runas, los hechizos y la build recomendados (con datos reales del parche) y los **importa al cliente** con un botón.
- **En partida** te dice qué ítem comprar ahora, con cuánto oro, y se adapta a lo que compran los rivales.
- Si querés, **scouting** de los rivales: rango, maestría y etiquetas (OTP, primera vez, en racha, smurf probable).

## Qué hace y qué NO hace (reglas de Riot)

Nahizu Sensei **solo recomienda**. No manda ninguna tecla ni clic al juego, no lee la memoria del juego y no muestra información que el juego te esconde
(por ejemplo no calcula los cooldowns de los hechizos enemigos ni "des-anonimiza" a nadie en el champ select). Lo único que escribe en el cliente es lo que vos pedís
importar: **runas, hechizos e item set**.

## Instalación (Windows)

1. Bajá el instalador `Nahizu Sensei_x.y.z_x64-setup.exe` de la última versión en
   **[Releases](https://github.com/ionetodeleon/nahizu-lol-bot-releases/releases/latest)**.
2. Ejecutalo. **Windows puede mostrar un aviso azul de SmartScreen** ("Windows protegió su PC"), porque la app no está firmada con un certificado de pago:
   tocá **Más información → Ejecutar de todas formas**.
3. Abrí **Nahizu Sensei** desde el menú Inicio. Se instala solo para tu usuario (no pide permisos de administrador).
4. Abrí League of Legends. La app detecta el cliente sola; cuando entres a la selección de campeones aparecen las runas y los hechizos.

La app **se actualiza sola**: cuando hay una versión nueva aparece un botón "Actualización" arriba a la derecha (o en ⓘ → Buscar actualizaciones).

### La meta (runas y builds con datos reales del parche)

Las estadísticas salen de partidas reales de alto elo (Challenger / Grandmaster / Master) recolectadas con la API oficial de Riot. **Las recolecta el autor en su PC** y las publica ya agregadas
(solo cantidades de partidas y victorias: sin partidas, sin nombres, sin datos personales). Tu app las descarga al iniciar y cada 6 horas, **verifica su hash**, las guarda en
`%APPDATA%\Nahizu Sensei\meta-cache` y funciona sin conexión con lo último que bajó. En ⚙ Configuración podés ver el estado y tocar "Buscar ahora".

### Segundo monitor y modo sin bordes

Poné la ventana de Nahizu Sensei en tu segundo monitor (está pensada para 1920×1080). **League of Legends tiene que estar en "Sin bordes"** (Configuración → Video → Modo de ventana)
para que puedas mirar la app sin que el juego se minimice; en "Pantalla completa" Windows saca el juego al cambiar de ventana.

### Las keys (opcionales)

**La app no necesita ninguna key para la meta**: al abrirse descarga sola las estadísticas del parche (runas, builds, botas) que publica el autor; sin internet usa lo último que bajó, y si nunca bajó nada, el motor y las plantillas por tipo de campeón. Para sacarle más jugo, abrí **⚙ Configuración** y pegá:

- **Key de la IA (gratis, recomendada)**: entrá a [console.groq.com](https://console.groq.com) → _API Keys_ → _Create API Key_ y pegala en "Key de la IA". La IA solo elige dentro de las opciones que arma el motor.
- **Key de Riot (opcional)**: para el **scouting** de rivales. En [developer.riotgames.com](https://developer.riotgames.com) se pide una _Development API Key_ gratis (vence cada 24 h: hay que renovarla).
  Para la meta propia (`pnpm meta:collect`) hace falta una key _Personal_; los amigos no la necesitan.

Las keys se guardan **solo en tu equipo** (`%APPDATA%\uy.nahizu.sensei\secrets.json`), nunca viajan a ningún lado salvo a Riot o a tu proveedor de IA, y no están dentro del instalador.
Después de guardar, tocá **Reiniciar ahora** para aplicarlas.

### Si algo no anda

- El log del server está en `%LOCALAPPDATA%\uy.nahizu.sensei\logs\server.log`.
- La app usa el puerto **4000** de tu PC: si otro programa lo ocupa, cerralo.
- "Abrí el cliente de League of Legends" aunque esté abierto: el cliente tiene que haber arrancado **antes o después** de la app, no importa; si persiste, cerrá y abrí el cliente.

## El celular como segundo monitor

Si no tenés segundo monitor, podés abrir la app en el celular (mismo Wi-Fi que la PC): **Configuración → «Celular como segundo monitor»**. Está **apagado por defecto**. Al activarlo aparece un código QR: escanealo con la cámara del celular y listo. Cosas a saber:

- **Windows Firewall te va a pedir permiso la primera vez** que lo actives (para que el celular llegue a la app). Elegí **«Redes privadas»**, nada más.
- Solo entra quien escanee el QR (lleva un código secreto de un solo uso por celular, que queda guardado en una cookie). «Generar un código nuevo» deja afuera a los celulares que ya habían entrado.
- Tus keys (Riot, IA) **nunca salen de la PC**: desde el celular no se pueden ver ni cambiar, ni reiniciar la app.
- Si tenés más de una red (VPN, WSL, Hyper-V…) la app elige la de tu Wi-Fi o cable y podés cambiarla en el mismo menú.
- El celular mantiene la pantalla encendida durante la partida y se reconecta solo si se bloquea y vuelve.
- Por la red local la conexión es HTTP (no HTTPS): el celular lo abre como una página normal o como acceso directo en la pantalla de inicio; la instalación como app completa (PWA con modo sin conexión) solo funciona con HTTPS.

## Aviso legal

Nahizu Sensei no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie que esté oficialmente involucrado en la producción o la administración de League of Legends.
League of Legends y Riot Games son marcas comerciales o marcas registradas de Riot Games, Inc. (También está en la pantalla ⓘ Acerca de.)

---

## Para desarrolladores

### Requisitos

- **Node 22.13 o más nuevo** (`node --version`). Usa el SQLite que ya trae Node: no hace falta instalar Visual Studio, Python ni compilar nada.
- **pnpm** (`npm i -g pnpm`).

### Desarrollo rápido

```bash
pnpm install
cp .env.example .env
pnpm dev          # server :4000 + web :3000
pnpm typecheck && pnpm lint && pnpm test
pnpm ddragon:sync  # descarga/cachea Data Dragon (es_MX + en_US)
pnpm ddragon:audit # revisa la clasificación de ítems contra datos reales
pnpm lcu:check     # prueba la conexión con el cliente de LoL (abierto)
```

Uso diario sin el instalador: `pnpm build && pnpm start`, o en Windows `scripts\iniciar-nahizu.cmd` (abre la app en el navegador).

### Meta data: estadísticas reales del parche

Las builds y runas **no** salen del conocimiento de la IA (no conoce el parche actual): salen de partidas reales de Challenger / Grandmaster / Master recolectadas
con la API oficial de Riot (nada de scrapear otros sitios).

```bash
# .env:  RIOT_API_KEY=...   (opcional: META_PLATFORMS=la2,kr  META_CHAMPIONS=Yone,Ahri)
pnpm meta:collect    # se puede dejar corriendo horas; Ctrl+C guarda y sale; al volver a correrlo continúa
pnpm meta:status     # qué hay en la base y qué tan confiable es
pnpm meta:aggregate  # recalcula los agregados (rara vez hace falta)
```

- Respeta los límites de Riot (20 pedidos/1 s y 100/2 min por **región de routing**; usa 18 y 95) con una cola de ventana deslizante y prioridades: lo que ves en pantalla va antes que el recolector.
  `la2` y `na1` comparten la cola de `americas`; `kr` usa la de `asia`. Cada plataforma tiene su propio trabajador, **en paralelo**.
- **Con `META_CHAMPIONS` filtra por maestría**: antes de bajar partidas de un jugador, 1 pedido (`champion-mastery-v4`, top 5) decide si juega esos campeones; solo se bajan las partidas de los que sí, los **OTP primero**.
  El resultado se guarda (también el de los que no sirven) y se reevalúa cada 7 días o si cambiás los campeones. Sin `META_CHAMPIONS` se recolecta todo.
- No pide de más: la lista de partidas de cada jugador viene del más nuevo al más viejo, así que al aparecer una de un parche anterior se corta el resto, y `startTime` se ajusta solo al final del parche anterior. Siempre `queue=420`.
- El progreso muestra el avance por campeón contra la muestra mínima: `Yone 12/30 (MIDDLE) · Samira 7/30 (BOTTOM)`.
- Cada partida nueva con tus campeones cuesta ~2 pedidos (detalle + timeline). Solo ranked solo/duo del **parche vigente** (según Data Dragon); sin duplicados (por `matchId`); sin nombres ni puuids en las filas de partidas.
- Cada estadística lleva su cantidad de partidas; por debajo de `META_MIN_SAMPLE` no se usa. Si el parche actual no alcanza, la app usa el anterior y **te avisa**; mientras tanto la tarjeta muestra `Meta: 12/30 partidas`.
- Datos en `data/nahizu-sensei.sqlite` (se comparte con el server).

### Meta: retención, tamaño y publicación

- **No se guarda el JSON crudo** de partidas ni de timelines: se piden sin caché, se extraen las filas derivadas por participante (sin nombres ni puuids) y se descartan (hay un test que busca el cuerpo crudo en el archivo de la base).
- **Retención**: las filas por participante solo se conservan del **parche vigente y el anterior**; al terminar el recolector (y con `pnpm meta:prune`) se borran las de parches más viejos **manteniendo sus agregados** (`meta_agg`), y se hace `VACUUM`.
- `pnpm meta:status` muestra el **tamaño de la base** (en disco y por tabla).
- `pnpm meta:publish [--patch 16.23] [--dry-run]` exporta los agregados del parche (JSON comprimido, solo grupos con muestra suficiente) y los sube como asset del release **`meta`** del repo público
  `nahizu-lol-bot-releases` (con `meta-manifest.json`: parche, hash, tamaño, fecha). Variable `RELEASES_TOKEN` (fine-grained, escritura de contenido solo sobre ese repo). El release es _prerelease_ para no pisar el "latest" de la app.
  El repo de releases necesita al menos un commit (por ejemplo un README). Las instalaciones que **recolectan sus propios datos de un parche no lo pisan** con los descargados (`META_IMPORT=0` desactiva la descarga).

### Probar sin el juego (modo mock)

```bash
# .env:  MOCK=1   (opcional: MOCK_SCENARIO=yone-mid-vs-ad-tank  MOCK_SPEED=4  MOCK_LOOP=1)
pnpm dev
```

Reproduce lobby → champ select → cargando → partida → fin con fixtures de `fixtures/`, por el mismo camino que usa el cliente real.
Incluye `yone-mid-vs-ap` y `yone-mid-vs-ad-tank` (sintéticos; `pnpm fixtures:build` los regenera).

### Grabar tus propias partidas

Con el cliente abierto, en otra terminal: `pnpm record` (opciones: `--name`, `--interval 5000`, `--keep-names`).
Graba champ select y partida a `fixtures/` **anonimizados**; Ctrl+C guarda y sale. Después: `MOCK=1 MOCK_SCENARIO=<nombre>`.

### LLM (opcional)

Cualquier endpoint OpenAI-compatible, configurable en `.env` o desde la pantalla de Configuración: `LLM_BASE_URL` (por defecto Groq), `LLM_API_KEY`, `LLM_MODEL`
(por defecto `openai/gpt-oss-120b`). Sin `LLM_API_KEY` la app usa solo el motor. Las variables de entorno ganan sobre lo guardado en la app.

### App de escritorio (Tauri 2) y releases

La app de escritorio es **Tauri 2**: la web exportada como archivos estáticos + el server de Node como _sidecar_ (el Node del instalador ejecuta `server.mjs`; Rust lo arranca, lo supervisa y lo cierra).
Todo el empaquetado se hace en **GitHub Actions** (no hace falta Rust en tu PC); los releases se publican en el repo público **`ionetodeleon/nahizu-lol-bot-releases`**.

```bash
pnpm desktop:dev        # app de escritorio con el server de Node del repo (necesita Rust y los requisitos de Tauri)
pnpm desktop:build      # instalador local (Windows: .exe NSIS)
pnpm release:version 0.2.0   # cambia la versión en tauri.conf.json, Cargo.toml y package.json
git tag v0.2.0 && git push origin v0.2.0   # dispara .github/workflows/release.yml
```

**Una sola vez** (auto-update): `pnpm desktop:signer` genera el par de claves del updater, deja la **pública** en `apps/desktop/src-tauri/tauri.updater.conf.json` (commitearla) e imprime dónde quedó la **privada**:
su contenido va al secret **`TAURI_SIGNING_PRIVATE_KEY`** del repo privado (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` si le pusiste contraseña). Nunca se commitea. Además hace falta el secret **`RELEASES_TOKEN`**
(token fine-grained con permiso de escritura de contenido solo sobre el repo de releases). Sin la clave de firma, el workflow igual publica el instalador, pero sin auto-update.

## Aviso legal (desarrollo)

Ver arriba.
