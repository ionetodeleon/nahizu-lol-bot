import type { Metadata } from 'next';
import { Page } from '@/components/Chrome';
import { CONTACT_EMAIL, DISCORD_USER, LAST_UPDATED } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Política de privacidad',
  description:
    'Qué datos usa Nahizu Sensei, dónde se guardan, por cuánto tiempo y cómo pedir que se borren.',
  alternates: { canonical: '/privacidad' },
};

export default function Privacidad() {
  return (
    <Page>
      <main className="prose-legal mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="text-4xl font-extrabold tracking-tight">Política de privacidad</h1>
        <p>Última actualización: {LAST_UPDATED}.</p>
        <p>
          Nahizu Sensei es una herramienta gratuita para jugadores de League of Legends. Esta
          política explica, sin vueltas, qué datos usa, dónde viven y cómo podés pedir que los
          borremos. Si algo no queda claro, escribinos (al final).
        </p>

        <h2>1. Quién es el responsable</h2>
        <p>
          Nahizu Sensei es un proyecto independiente, mantenido por una sola persona. Contacto:
          Discord <strong>{DISCORD_USER}</strong> o{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>

        <h2>2. Qué datos usa</h2>
        <ul>
          <li>
            <strong>Tu Riot ID</strong> (nombre y tag) y su identificador interno (PUUID), que la
            API de Riot devuelve a partir del Riot ID.
          </li>
          <li>
            <strong>Datos de partidas y de cuenta que ofrece la API oficial de Riot</strong>:
            historial y detalle de partidas, línea de tiempo, rango, maestría y la partida en curso.
            Son los mismos datos que el juego y sitios como op.gg ya muestran.
          </li>
          <li>
            <strong>Datos del cliente de juego en tu PC</strong>: fase de la partida, selección de
            campeones y la API local del juego, solo mientras la app está abierta.
          </li>
          <li>
            <strong>Tu código de invitación</strong> y el nombre con que se creó, para saber que tu
            acceso es válido y cuánto usaste.
          </li>
          <li>
            <strong>Lo que escribís o decís al asistente</strong>, si lo usás: preguntas de texto o
            audio de voz, para generar la respuesta.
          </li>
        </ul>
        <p>
          No pedimos tu contraseña de Riot, ni tu email, ni datos de pago. La app no guarda tu
          contraseña de nada.
        </p>

        <h2>3. Qué se guarda en tu PC y qué pasa por el proxy</h2>
        <p>
          <strong>En tu PC</strong> (carpeta de datos de la app): tu configuración, tu historial y
          estadísticas de partidas, las recomendaciones que te dio la app, el token de tu código de
          invitación y las copias locales de datos del parche. Eso no se sube a ningún servidor
          nuestro.
        </p>
        <p>
          <strong>Por el proxy</strong> (un servicio propio en Vercel con Upstash Redis): la app le
          pide los datos de Riot y de la IA para que la clave de Riot no tenga que estar dentro de
          la app. El proxy guarda:
        </p>
        <ul>
          <li>
            Una copia temporal (caché) de respuestas de la API de Riot: de 15 segundos a 30 días
            según el tipo de dato (por ejemplo, partidas terminadas 30 días, rango 10 minutos).
          </li>
          <li>
            Tu código de invitación, el nombre con que se creó, cuántas instalaciones lo usaron y
            los contadores de consumo (pedidos por minuto y por día).
          </li>
          <li>
            <strong>Métricas anónimas</strong> (se pueden apagar en Configuración): contadores por
            día («se analizó una partida», modo, campeón, funciones usadas) y la versión de la app.
            No incluyen tu Riot ID, tu código ni ningún dato personal; para contar usuarios activos
            se guarda un hash corto del identificador aleatorio de la instalación.
          </li>
          <li>
            <strong>Reportes de problemas</strong>, solo si vos los mandás: el texto, la captura
            que adjuntes y el estado de la app y el registro reciente con tu Riot ID y rutas
            personales ya quitados. Se conservan hasta 180 días.
          </li>
          <li>
            Registros técnicos del hosting (fecha, ruta y dirección IP del pedido) por el tiempo que
            el proveedor los conserva; los usamos solo para detectar abusos y errores.
          </li>
        </ul>
        <p>
          Las preguntas al asistente y el audio se reenvían al proveedor de IA para generar la
          respuesta. No los guardamos nosotros. Se envía el contexto mínimo (campeones, ítems, tu
          pregunta) y no tu Riot ID.
        </p>

        <h2>4. La meta (estadísticas agregadas)</h2>
        <p>
          Para saber qué builds ganan, un proceso propio lee partidas públicas de la API de Riot y
          publica <strong>solo promedios por campeón y rol</strong> (porcentajes de victoria, ítems,
          runas). Esos archivos no contienen nombres, Riot IDs ni identificadores de jugadores.
        </p>

        <h2>5. Para qué lo usamos</h2>
        <ul>
          <li>Mostrarte recomendaciones y tu resumen de partida.</li>
          <li>
            Controlar que el acceso sea válido y que nadie agote los límites de la API de Riot.
          </li>
          <li>Mejorar la herramienta con estadísticas agregadas.</li>
        </ul>
        <p>
          No vendemos ni compartimos datos con terceros con fines comerciales ni publicitarios, y la
          app no tiene publicidad ni rastreadores.
        </p>

        <h2>6. Terceros</h2>
        <ul>
          <li>
            <strong>Riot Games</strong>: fuente de los datos de juego (API oficial). Ver su política
            de privacidad.
          </li>
          <li>
            <strong>Vercel</strong> y <strong>Upstash</strong>: alojan el proxy y la caché.
          </li>
          <li>
            <strong>Proveedor de IA</strong> (compatible con la API de OpenAI): genera las
            respuestas del asistente y transcribe la voz.
          </li>
          <li>
            <strong>GitHub</strong>: aloja las descargas de la app y de la meta agregada.
          </li>
        </ul>

        <h2>7. Cuánto tiempo los conservamos</h2>
        <ul>
          <li>Caché de Riot en el proxy: hasta 30 días y luego se borra sola.</li>
          <li>
            Código de invitación y contadores: mientras tengas acceso. Al revocarlo se invalida y
            podemos borrar el registro si lo pedís.
          </li>
          <li>
            Datos en tu PC: hasta que los borres (desinstalar la app o borrar su carpeta de datos).
          </li>
        </ul>

        <h2>8. Tus derechos y cómo pedir que borremos tus datos</h2>
        <p>
          Podés pedir ver, corregir o <strong>borrar</strong> los datos que tengamos sobre vos
          escribiendo por Discord a <strong>{DISCORD_USER}</strong> o a{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Indicá tu Riot ID y tu código de
          invitación. Respondemos en un plazo de 30 días. Lo que está solo en tu PC lo controlás
          vos: alcanza con desinstalar la app y borrar su carpeta de datos.
        </p>

        <h2>9. Menores</h2>
        <p>
          La herramienta no está dirigida a menores de 13 años. Si creés que un menor nos dio datos,
          avisanos y los borramos.
        </p>

        <h2>10. Cambios</h2>
        <p>
          Si cambiamos esta política, actualizamos la fecha de arriba y, si el cambio es importante,
          avisamos en la app.
        </p>
      </main>
    </Page>
  );
}
