# Proxy de Nahizu Sensei (Vercel + Upstash)

Sirve para **compartir la app con un grupo chico de amigos sin darles tus keys**: las keys de Riot y de la IA viven solo en Vercel, y la app instalada las usa a través del proxy con un **código de invitación** (`NAHIZU-XXXX-XXXX`). El recolector de la meta (`pnpm meta:collect`) sigue corriendo en tu PC con tu key.

> La key personal de Riot es para productos "intended for just the developer or a small private community": alcanza para un grupo chico y cerrado. Si algún día se abre al público hace falta la Production Key. Tiene que ser una key personal **que no venza** (las de desarrollo vencen cada 24 h).

## Qué hace

- `POST /api/auth/redeem` canjea un código por un token de sesión (una sola vez por instalación; hasta 10 intentos fallidos por hora por IP). `GET /api/auth/me` devuelve nombre y consumo.
- `GET /api/riot/<host>/<ruta de Riot>`: solo lo que usa la app (account, league, mastery, match, timeline, spectator, status). Valida los parámetros y la forma de la respuesta con zod. Cualquier otra ruta es 404.
  - Límite de Riot compartido en Redis (ventana deslizante por región de routing, por defecto 18/1 s y 90/2 min: un poco debajo del real de 20/1 s y 100/2 min).
  - Caché: partidas y timelines 30 días, rango 10 min, ligas 30 min, maestría 1 h, cuenta 24 h, partida en vivo 15 s. Los aciertos de caché no gastan cuota.
- `POST /api/llm/v1/chat/completions` y `/api/llm/v1/audio/transcriptions`: compatibles con OpenAI. Modelos permitidos y tope de tokens fijados por vos; sin `stream`.
- Cuotas por código (IA por día y Riot por minuto) más un tope global. Al llegar al tope diario de IA la app muestra "Llegaste al límite de IA de hoy, seguís con recomendaciones del motor" y sigue andando.
- Kill switch: `PROXY_DISABLED=1` apaga todo (503) sin tocar Riot ni la IA.

## Deploy

1. **Upstash**: creá una base Redis gratis (https://console.upstash.com) y copiá `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` (pestaña REST API).
2. **Vercel**: importá el repo, _Root Directory_ = `apps/proxy`, framework "Other". Cargá las variables de entorno de abajo y desplegá. La URL queda como `https://<tu-proyecto>.vercel.app`.
3. **La app**: editá `DEFAULT_PROXY_URL` en `apps/server/src/access/store.ts` con esa URL (o definí `PROXY_URL` en el entorno) y sacá un release. En el instalador el modo `proxy` es el de fábrica; en desarrollo se usa `local` (con tus keys). `ACCESS_MODE=proxy|local` fuerza uno u otro.

## Variables de entorno (Vercel)

| Variable                                             | Para qué                                         | Por defecto                      |
| ---------------------------------------------------- | ------------------------------------------------ | -------------------------------- |
| `RIOT_API_KEY`                                       | tu key personal de Riot                          | — (obligatoria)                  |
| `LLM_API_KEY`                                        | key de la IA (Groq u otra compatible con OpenAI) | — (obligatoria para la IA)       |
| `LLM_BASE_URL`                                       | URL del proveedor                                | `https://api.groq.com/openai/v1` |
| `LLM_MODELS`                                         | modelos permitidos (coma)                        | `openai/gpt-oss-120b`            |
| `LLM_MAX_TOKENS`                                     | tope de respuesta                                | `2000`                           |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Redis                                            | — (obligatorias)                 |
| `RIOT_LIMITS`                                        | ventanas `pedidos/segundos` (con Production Key ver `docs/RIOT-PRODUCTION-KEY.md`) | `18/1,90/120`                    |
| `DEFAULT_RIOT_PER_MIN`                               | pedidos a Riot por minuto por código             | `40`                             |
| `DEFAULT_LLM_PER_DAY`                                | pedidos de IA por día por código                 | `400`                            |
| `GLOBAL_RIOT_PER_MIN`                                | tope global de Riot por minuto                   | `90`                             |
| `GLOBAL_LLM_PER_DAY`                                 | tope global de IA por día                        | `3000`                           |
| `QUOTA_TZ_OFFSET_MIN`                                | cuándo empieza "el día" (LAS = −180)             | `-180`                           |
| `PROXY_DISABLED`                                     | `1` = kill switch                                | apagado                          |

## Códigos de invitación

Desde tu PC, con `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` en el `.env` de la raíz:

```bash
pnpm proxy:invite crear "Juan"
pnpm proxy:invite crear "Pareja" --usos 2 --vence 30d --ia-dia 200 --riot-min 30
pnpm proxy:invite listar
pnpm proxy:invite revocar Juan
```

- Cada código sirve para **1 instalación** por defecto (`--usos N` para más) y puede vencer (`--vence 30d`, `12h` o `2026-12-31`).
- `listar` muestra nombre, estado (sin usar / activo / revocado / vencido), primer y último uso, instalaciones, y el consumo de hoy y total (Riot/IA).
- **Revocar** invalida el código y todas sus sesiones: en el próximo pedido la app vuelve a la pantalla de bienvenida.
- El amigo pega el código **una sola vez** al abrir la app; el token queda en `access.json` (carpeta de datos) y sobrevive a las actualizaciones. En Configuración ve "Acceso: <nombre> · activo" y "Cerrar sesión".

## Desarrollo y pruebas

- La lógica está en `apps/proxy/src` y no depende de Vercel: los tests (`pnpm test`) usan Redis en memoria y servidores falsos de Riot y de IA, y `apps/server/test/access-proxy.test.ts` prueba la app y el proxy juntos por HTTP.

## Controles del panel de admin, métricas y feedback

- `admin:control` (Redis): kill switch y versión mínima en caliente (pisan `PROXY_DISABLED` y `MIN_APP_VERSION`; el proxy los relee cada 5 s).
- `POST /api/metrics` (sesión): contadores anónimos `{ events: [{ type: game|mode|champion|feature, key, n }] }`.
- `POST /api/feedback` (sesión, 5 por día y código): `{ text, category, screenshot?, state?, log?, appVersion? }` → ticket.
- Registro del proxy para el panel: `ver:<versión>` / `install:<id>:ver` (instalaciones por versión), `err:*` (errores 7 días), `qd:<día>:<tope>` (topes alcanzados).
- Quién los lee y cómo desplegarlo: `docs/ADMIN.md`.


## Disparo de la corrida de meta (cron-job.org + Vercel Cron de respaldo)

El `schedule` del workflow de GitHub nunca llegó a correr, así que la corrida se dispara desde afuera con `GET /api/cron/meta`: la función lanza `meta.yml` por `workflow_dispatch` con `minutes=120` y `publish=true` en `main`. Si ya hay una corrida en curso o en cola no lanza otra (además el workflow serializa con `concurrency`). El último resultado queda en Redis (`cron:meta:last`, 30 días).

El proxy está en **Vercel Hobby**, donde un cron propio solo puede correr **una vez por día**. Por eso:

- **Respaldo diario:** `vercel.json` llama al endpoint una vez al día (`23 3 * * *`, UTC). Con eso la meta se actualiza aunque nada más funcione.
- **Principal cada 6 h:** [cron-job.org](https://cron-job.org) (gratis) llama al mismo endpoint cada 6 horas.

Las dos vías pueden convivir: si una corrida sigue en curso, la segunda llamada no lanza otra.

### Variables en Vercel (proyecto del proxy, Production)

| Variable | Valor |
|---|---|
| `CRON_SECRET` | una cadena larga al azar (por ejemplo `openssl rand -hex 32`). Vercel la manda sola como `Authorization: Bearer …` a su cron; cron-job.org la manda con el header que configures abajo. Sin ella el endpoint responde 503. |
| `META_DISPATCH_TOKEN` | token **fine-grained** de GitHub: solo el repo `ionetodeleon/nahizu-lol-bot`, permiso **Actions: Read and write** (y nada más; Metadata de solo lectura se agrega solo). |
| `META_DISPATCH_REPO`, `META_DISPATCH_WORKFLOW`, `META_DISPATCH_MINUTES` | opcionales (por defecto `ionetodeleon/nahizu-lol-bot`, `meta.yml`, `120`). |

Después de cargarlas hay que **redeployar** el proxy.

### Configurar cron-job.org (cada 6 horas)

1. Creá una cuenta gratis en cron-job.org y entrá a **Cronjobs → Create cronjob**.
2. **Title:** `Nahizu meta`. **URL:** `https://<tu-proxy>.vercel.app/api/cron/meta`.
3. **Execution schedule → User-defined:** minutos `23`, horas `0, 6, 12, 18`, todos los días, todos los meses. (O «Every 6 hours».) Zona horaria: la que quieras; es solo la hora de disparo.
4. Pestaña **Advanced:**
   - **Request method:** `GET`.
   - **Headers → Add:** nombre `Authorization`, valor `Bearer <el mismo CRON_SECRET>`.
   - **Timeout:** 30 s (la función responde rápido; solo consulta y lanza el workflow).
5. **Notifications:** activá el aviso por mail «on failure» para enterarte si el proxy contesta distinto de 200.
6. Guardá y usá **Test run**. La respuesta esperada es `{"ok":true,"action":"dispatched"}` (o `"skipped-running"` si ya había una corrida). Un 401 es el secreto mal copiado; un 503, que falta `CRON_SECRET` o `META_DISPATCH_TOKEN` en Vercel; un 502, que GitHub rechazó el token o el permiso.

Prueba a mano desde una terminal:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<tu-proxy>.vercel.app/api/cron/meta
```

El secreto va solo en el header (nunca en la URL, para que no quede en logs) y no hace falta guardarlo en ningún archivo del repo.
