# Panel de admin (`apps/admin`)

Panel privado, solo para el dueño (`ionetodeleon`). Next 15 en Vercel (gratis). **No está enlazado desde la app ni desde la web pública.**

## Qué tiene

| Sección | Qué muestra / permite |
| --- | --- |
| **Inicio** | Usuarios activos hoy, partidas analizadas, estado del proxy, última meta publicada, última versión, tickets abiertos. |
| **Códigos** | Crear, listar, revocar y editar cuotas (IA/día, Riot/min). Por código: nombre, estado, versión de la app, último uso, pedidos de IA y Riot de hoy y gráfico de 7 días. |
| **Proxy** | `/api/health`, uso del límite de Riot por ventana y región (alerta desde 80 %), consumo de IA de hoy vs límite gratis, topes alcanzados, errores recientes y el **kill switch** (botón). |
| **Meta** | Parche, partidas y cobertura por perfil/modo (de `meta-status.json`), últimas corridas del workflow, **Lanzar corrida** y **Publicar ahora**. |
| **Releases** | Última versión, **versión mínima** editable, instalaciones por versión y **Sacar release**. |
| **Feedback** | Tickets de «Reportar un problema» (texto, captura, estado de la app y log): abierto / en curso / resuelto, nota interna, borrar. |
| **Métricas** | Usuarios activos por día y por semana, partidas analizadas, modos, campeones y funciones más usados. |
| **Auditoría** | Quién hizo qué y cuándo (1 año). |

## Seguridad

- **Login con GitHub limitado a tu usuario** (`ADMIN_GITHUB_USER`, por defecto `ionetodeleon`): OAuth hecho a mano, `state` anti-CSRF, cookie `httpOnly` + `secure` + `SameSite=Lax` firmada con HMAC (`ADMIN_SESSION_SECRET`), vence a las 8 h. El middleware pide sesión en todo menos `/login` y `/api/auth/*`; cada página y cada acción vuelve a comprobarla en el servidor.
- **Los tokens de GitHub y Upstash viven solo en el servidor del panel** (variables de entorno de Vercel): se usan en server components y server actions, nunca se mandan al navegador. Las capturas de los tickets se sirven desde `/api/shot/:id`, que pide sesión.
- **Acciones destructivas** (revocar código, kill switch, versión mínima, borrar ticket, lanzar corrida o release) piden confirmación en el navegador y el servidor **rechaza** la acción si no llega `confirmed=yes`. Todas quedan en la **Auditoría** (quién, qué, cuándo, detalle).
- `X-Frame-Options: DENY`, `noindex`, `Cache-Control: no-store`.

## Métricas y feedback desde la app

- **Métricas anónimas** (`Telemetry`, ajuste «Métricas anónimas», encendido por defecto): la app junta contadores (`game:analyzed`, `mode:<modo>`, `champion:<id>`, `feature:<función>`) y los manda juntos al proxy (`POST /api/metrics`) cada 5 minutos como mucho. No se manda Riot ID, código, nombre ni IP; para contar activos se guarda un hash corto del id aleatorio de la instalación. Se puede apagar en Configuración, y la política de privacidad del sitio lo explica.
- **Reportar un problema** (Acerca de → «Reportar un problema»): texto, tipo, captura opcional (reducida a ≤ 1280 px) y, si el usuario lo deja marcado, el estado de la app y las últimas líneas del log **depuradas** (Riot ID, puuid, tokens, códigos, keys y rutas de usuario se reemplazan antes de salir de la PC). Llega al panel como ticket.

## Variables de entorno (Vercel → Settings → Environment Variables)

| Variable | Para qué | Obligatoria |
| --- | --- | --- |
| `ADMIN_SESSION_SECRET` | Firma la cookie de sesión. Mínimo 16 caracteres; generá uno con `openssl rand -hex 32`. | Sí |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | OAuth App de GitHub (ver abajo). | Sí |
| `ADMIN_GITHUB_USER` | Único usuario que entra. Por defecto `ionetodeleon`. | No |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | **La misma** base de Upstash que usa el proxy. | Sí |
| `GITHUB_TOKEN` | Token fine-grained con acceso al repo `ionetodeleon/nahizu-lol-bot`: **Actions: Read and write** (corridas, lanzar meta y release). | Para Meta y Releases |
| `PROXY_URL` | Dirección del proxy. Por defecto `https://nahizu-lol-bot-proxy.vercel.app`. | No |
| `GITHUB_REPO` / `GITHUB_RELEASES_REPO` | Repos del código y de las releases. Por defecto `ionetodeleon/nahizu-lol-bot` y `…-releases`. | No |
| `LLM_FREE_PER_DAY` | Tope diario aproximado del plan gratis de la IA para la barra de consumo (por defecto 1000). | No |
| `RIOT_LIMITS`, `DEFAULT_RIOT_PER_MIN`, `DEFAULT_LLM_PER_DAY`, `GLOBAL_RIOT_PER_MIN`, `GLOBAL_LLM_PER_DAY`, `TZ_OFFSET_MIN`, `MIN_APP_VERSION` | **Copiá los mismos valores que tiene el proxy** (si no los cambiaste, no hace falta): el panel los usa para calcular porcentajes y topes. | No |

> No pongas `ADMIN_DEMO` en producción (carga datos de mentira cuando no hay Upstash: es para la verificación local).

## Deploy paso a paso

1. **OAuth App de GitHub**: GitHub → Settings → Developer settings → OAuth Apps → *New OAuth App*. Homepage: la URL que te dé Vercel (la podés poner después); *Authorization callback URL*: `https://<tu-panel>.vercel.app/api/auth/callback`. Copiá el *Client ID* y generá un *Client secret*.
2. **Token de GitHub**: Settings → Developer settings → Fine-grained tokens → repositorio `nahizu-lol-bot` → permiso *Actions: Read and write* (y *Metadata: Read*). Vence cuando quieras; renovalo en Vercel.
3. **Vercel**: *Add New → Project* → importá este repo → **Root Directory `apps/admin`** → framework Next.js. Activá «Include source files outside of the Root Directory» (el panel usa los módulos de `apps/proxy/src`). Cargá las variables de arriba y *Deploy*.
4. Si la URL final es distinta de la que pusiste en el paso 1, corregí el *callback URL* de la OAuth App.
5. Entrá a `https://<tu-panel>.vercel.app`: «Entrar con GitHub». Cualquier otra cuenta vuelve al login.
6. **Dominio privado (opcional)**: Vercel → Domains. El panel no está enlazado desde ningún lado y lleva `noindex`.

## Desarrollo y pruebas

```bash
pnpm --filter @lolcoach/admin dev          # http://localhost:3200 (necesita las variables en el entorno)
ADMIN_DEMO=1 ADMIN_SESSION_SECRET=… pnpm --filter @lolcoach/admin dev   # con datos de mentira, sin Upstash
pnpm --filter @lolcoach/admin build && node scripts/admin-verify.cjs     # escenario completo (Playwright)
pnpm exec vitest run apps/admin apps/proxy apps/server/test/feedback-telemetry.test.ts
```

`scripts/admin-verify.cjs` levanta el panel con datos de mentira y comprueba: sin sesión → login, usuario ajeno rechazado, las 8 pantallas, kill switch con confirmación (cancelar no hace nada, aceptar queda en la auditoría), crear código, celular sin scroll horizontal y 0 errores de consola. Capturas en `docs/admin-shots/`. Corre en CI (job `admin`).

## Cómo se conecta con el proxy

El panel y el proxy comparten Redis. El panel escribe `admin:control` (kill switch y versión mínima, que el proxy lee en caliente cada 5 s: sin redeploy), los tickets (`feedback:*`) y la auditoría (`audit:*`); el proxy escribe las métricas (`m:*`), las versiones (`ver:*`, `install:*:ver`), los errores (`err:*`) y los topes alcanzados (`qd:*`). Ver `docs/PROXY.md`.

## Velocidad (v0.9.1)
- Cada sección tiene `loading.tsx` y cada tarjeta su `Suspense`: el menú y el título aparecen enseguida y los datos van llegando. El menú marca la sección activa y muestra un spinner mientras navega; los botones de acción se deshabilitan con spinner mientras corren.
- Redis en lote (`mget` / `smembersMany`): de decenas o cientos de viajes por pantalla a 2–7. GitHub (corridas, releases) se cachea 90–120 s (etiqueta `gh`; las acciones del panel la invalidan), `meta-status.json` 90 s y la salud del proxy 30 s.
- `node scripts/admin-verify.cjs` mide cada sección (menú <300 ms, completa <1,5 s con datos de mentira). Con Upstash real el tiempo depende de la latencia: la región del admin tiene que ser la misma que la de Upstash (`gru1`).
- Meta muestra el último disparo del cron (hora, resultado, quién) y las colas vistas por modo.
