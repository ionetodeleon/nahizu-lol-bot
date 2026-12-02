import type { Metadata } from 'next';
import { Page } from '@/components/Chrome';
import { CONTACT_EMAIL, DISCORD_USER, LAST_UPDATED, RIOT_LEGAL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Términos de uso',
  description:
    'Condiciones para usar Nahizu Sensei, la herramienta gratuita de runas e ítems para League of Legends.',
  alternates: { canonical: '/terminos' },
};

export default function Terminos() {
  return (
    <Page>
      <main className="prose-legal mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="text-4xl font-extrabold tracking-tight">Términos de uso</h1>
        <p>Última actualización: {LAST_UPDATED}.</p>

        <h2>1. Qué es Nahizu Sensei</h2>
        <p>
          Una herramienta gratuita y de terceros que recomienda runas, hechizos e ítems para League
          of Legends y muestra estadísticas de tus partidas. Al instalarla o usarla aceptás estos
          términos.
        </p>

        <h2>2. No es un producto de Riot Games</h2>
        <p>{RIOT_LEGAL}</p>

        <h2>3. Qué hace y qué no hace</h2>
        <ul>
          <li>
            Solo <strong>recomienda y muestra información</strong> que ya tenés en el juego o que
            ofrece la API oficial de Riot.
          </li>
          <li>
            No lee la memoria del juego, no analiza la pantalla, no inyecta código y no automatiza
            ninguna acción (clicks, teclas, compras).
          </li>
          <li>
            Las únicas acciones sobre el cliente son las que vos pedís, como importar runas,
            hechizos o un item set con la API local documentada.
          </li>
          <li>Las recomendaciones son orientativas. Las decisiones de la partida son tuyas.</li>
        </ul>

        <h2>4. Acceso con código de invitación</h2>
        <p>
          Mientras el acceso sea limitado, se necesita un código de invitación personal. No lo
          compartas ni lo vendas. Podemos revocarlo si se usa de forma abusiva, si afecta los
          límites de la API de Riot o por cualquier razón justificada.
        </p>

        <h2>5. Uso aceptable</h2>
        <ul>
          <li>
            No uses la herramienta para hacer trampa, ni para acosar, identificar o perjudicar a
            otros jugadores.
          </li>
          <li>
            No intentes eludir los límites de uso, extraer las claves del servicio ni usar el proxy
            con otro fin.
          </li>
          <li>No revendas ni redistribuyas la app como propia.</li>
          <li>Cumplí siempre las reglas y los términos de League of Legends y de Riot Games.</li>
        </ul>

        <h2>6. Gratuidad</h2>
        <p>
          La herramienta es gratuita y sin publicidad. Si algún día se ofrece una opción paga,
          siempre habrá un nivel gratuito.
        </p>

        <h2>7. Sin garantías</h2>
        <p>
          Se ofrece «tal cual», sin garantías de disponibilidad, exactitud o resultado. Los datos
          pueden tener retrasos o errores y las estadísticas pueden cambiar con cada parche. No nos
          hacemos responsables por derrotas, pérdida de puntos de liga ni sanciones de cuenta. En la
          medida que la ley lo permita, nuestra responsabilidad total se limita a lo que pagaste por
          la herramienta (cero).
        </p>

        <h2>8. Datos personales</h2>
        <p>
          El tratamiento de datos se explica en la <a href="/privacidad">Política de privacidad</a>,
          que forma parte de estos términos.
        </p>

        <h2>9. Cambios, suspensión y baja</h2>
        <p>
          Podemos cambiar estos términos, modificar la herramienta o suspender el servicio, por
          ejemplo si Riot lo pide o cambia sus políticas. Si hay cambios importantes avisamos en la
          app. Seguir usándola implica aceptarlos.
        </p>

        <h2>10. Contacto</h2>
        <p>
          Discord: <strong>{DISCORD_USER}</strong> ·{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </main>
    </Page>
  );
}
