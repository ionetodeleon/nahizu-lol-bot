import { CopyButton } from '@/components/CopyButton';
import { Footer, Header } from '@/components/Chrome';
import { DownloadButton } from '@/components/DownloadButton';
import { Icon } from '@/components/Icon';
import { CONTACT_EMAIL, DISCORD_INVITE_URL, DISCORD_USER, SITE_URL } from '@/lib/site';

const STEPS = [
  {
    title: 'Runas e ítems que se adaptan a tu partida',
    body: 'Mira los campeones de ambos equipos y te muestra tu build completa en una fila (con el siguiente ítem resaltado), los hechizos rivales y el orden de habilidades. Cuando el rival cambia lo que necesitás (curación, mucho daño físico, un asesino adelantado), la recomendación cambia con él y te dice por qué.',
    img: 'en-partida',
    alt: 'Pantalla de partida: próximo ítem Filo del Infinito, resto de la build y equipo enemigo',
  },
  {
    title: '«Importar todo» en la selección de campeones',
    body: 'Con un click carga en el cliente las runas, los hechizos (con tu tecla de Destello) y el item set del campeón que elegiste, según el rival de tu línea. Vos revisás y jugás: la decisión es siempre tuya.',
    img: 'champ-select',
    alt: 'Selección de campeones con runas, hechizos, item set y el botón Importar todo',
  },
  {
    title: 'Un post-partida que enseña',
    body: 'Al terminar te deja tres puntos concretos para la próxima: farmeo contra una referencia, qué compraste contra lo que se recomendaba y por qué. Sin culpar a nadie y sin números inventados.',
    img: 'post-partida',
    alt: 'Resumen de fin de partida con tres puntos para mejorar, farmeo y build comparada',
  },
] as const;

const WHY = [
  {
    icon: 'bolt',
    title: 'Sin Overwolf',
    body: 'Es una app propia, liviana: no instala overlays ni inyecta nada en el juego.',
  },
  {
    icon: 'book',
    title: 'En español (LAS)',
    body: 'Pensada para jugadores de Latinoamérica Sur: textos, nombres e ítems en español de México.',
  },
  {
    icon: 'phone',
    title: 'Tu celular es el segundo monitor',
    body: 'Abrila en el teléfono por la red de tu casa y mirá la recomendación sin sacar los ojos del juego.',
  },
  {
    icon: 'sparkle',
    title: 'Una IA que explica el porqué',
    body: 'No solo «comprá esto»: te cuenta la razón en una frase, para que aprendas y puedas decidir distinto.',
  },
] as const;

const STAGES = [
  {
    stage: 'Lobby',
    items: [
      [
        'profile',
        'Perfil al estilo op.gg',
        'Rango, maestría, campeones más jugados y historial reciente.',
      ],
      ['users', 'Con quién jugás', 'Tus dúos habituales y cómo les va juntos.'],
    ],
  },
  {
    stage: 'Selección de campeones',
    items: [
      [
        'import',
        'Importar todo',
        'Runas, hechizos e item set al cliente con un click, o solo al bloquear campeón.',
      ],
      [
        'swords',
        'Rival de línea y roles',
        'Detecta contra quién jugás y qué rol hará cada uno, con su margen de duda.',
      ],
      [
        'target',
        'Ficha de matchup',
        'Qué esperar de la línea en pocas viñetas, con explicación de la IA.',
      ],
      ['map', 'Rutas de jungla', 'Las rutas más usadas de tu jungla según el lado del mapa.'],
      [
        'list',
        'Explorador de campeones',
        'Builds, runas y habilidades de la meta del parche, también en ARAM y modos rotativos.',
      ],
      [
        'users',
        'Dúo',
        'Conectá directo con tu compañero (de PC a PC) para ver su campeón y su próximo ítem.',
      ],
    ],
  },
  {
    stage: 'En partida',
    items: [
      [
        'sword',
        'Próximo ítem y build',
        'El ítem protagonista, el camino de componentes y las botas que te faltan.',
      ],
      [
        'shield',
        'Equipo enemigo',
        'Amenazas (daño físico o mágico, curación, asesinos) y qué hacer con ellas.',
      ],
      ['clock', 'Objetivos', 'Dragón, Heraldo y Barón con temporizadores que anotás vos.'],
      [
        'mic',
        'Voz y asistente',
        'Preguntá «¿qué me armo contra Malphite?» o anotá «jhin gastó flash».',
      ],
      [
        'sparkle',
        'Aumentos de Arena y ARAM Caos',
        'Lista buscable de aumentos con su descripción y cuánto se eligen.',
      ],
      ['phone', 'En tu celular', 'La misma pantalla en el teléfono, por tu red local.'],
    ],
  },
  {
    stage: 'Post-partida',
    items: [
      [
        'chart',
        'Farmeo contra referencia',
        'CS a los 10 minutos y por minuto, contra una referencia por rol.',
      ],
      [
        'shuffle',
        'Tu build contra la recomendada',
        'Qué compraste, qué se recomendaba y cuánto coincidieron.',
      ],
      [
        'graduation',
        'Modo aprendizaje',
        'El porqué de cada decisión de la partida, para repasarla tranquilo.',
      ],
      ['hourglass', 'Tus partidas', 'Historial con tendencias para ver si mejorás de verdad.'],
    ],
  },
] as const;

const SAFE = [
  [
    'Solo la API oficial de Riot',
    'Los datos vienen de la API pública de Riot Games y de Data Dragon. Nada de scraping ni de trucos.',
  ],
  [
    'No toca el juego',
    'No lee la memoria, no mira la pantalla, no inyecta código y no presiona teclas por vos.',
  ],
  [
    'No automatiza nada',
    'Recomienda y muestra lo que ya ves. Las acciones —comprar, subir habilidad, lanzar hechizos— son tuyas.',
  ],
  [
    'Sin información oculta',
    'No muestra cooldowns enemigos ni identidades que el juego no te muestra.',
  ],
] as const;

const FAQ = [
  [
    '¿Es segura?',
    'Sí. Usa únicamente la API oficial de Riot y la API local del cliente que Riot documenta para importar runas. No modifica el juego, no lee su memoria y no automatiza acciones.',
  ],
  [
    '¿Me pueden banear?',
    'No hay nada en la app que viole las reglas del juego: no inyecta código, no lee memoria ni automatiza inputs, y solo muestra información que ya tenés disponible. Aun así, no podemos hablar por Riot: lo que garantizamos es que la app se limita a lo que Riot permite para herramientas de terceros.',
  ],
  [
    '¿Qué datos usa?',
    'Tu Riot ID y tus partidas, que se consultan a la API oficial. Casi todo se guarda en tu PC. El proxy solo guarda en caché respuestas públicas de Riot y el consumo de tu código. Detalle completo en la política de privacidad.',
  ],
  [
    '¿Es gratis?',
    'Sí, es gratis y no tiene publicidad. Hoy se entra con un código de invitación mientras el acceso es limitado.',
  ],
  [
    '¿Cómo consigo un código?',
    `Pedilo por Discord a ${DISCORD_USER}. También podés escribir a ${CONTACT_EMAIL}.`,
  ],
  [
    '¿Funciona en ARAM y otros modos?',
    'Sí: Grieta del Invocador, ARAM, ARAM Caos, URF y Arena tienen recomendaciones propias con datos de cada modo. En modos sin datos suficientes te avisa en vez de inventar.',
  ],
] as const;

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <section className="glow" id="descargar">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-4 pb-14 pt-14 text-center sm:px-6 sm:pt-20">
            <h1 className="max-w-3xl text-4xl font-extrabold tracking-tight sm:text-6xl">
              Tu coach de LoL <span className="text-accent">GRATIS</span>
            </h1>
            <p className="max-w-2xl text-lg text-dim sm:text-xl">
              Runas, hechizos e ítems que se adaptan a tu partida, en español y sin Overwolf.
              Gratis, liviana y sin tocar el juego.
            </p>
            <div className="flex flex-col items-center gap-3">
              <DownloadButton />
              <p className="max-w-md text-sm text-dim" data-testid="invite-note">
                Para usarla necesitás un código de invitación. Pedilo por Discord:{' '}
                {DISCORD_INVITE_URL ? (
                  <a
                    href={DISCORD_INVITE_URL}
                    className="font-semibold text-accent underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {DISCORD_USER}
                  </a>
                ) : (
                  <strong className="text-ink">{DISCORD_USER}</strong>
                )}{' '}
                <CopyButton text={DISCORD_USER} />
              </p>
              <p className="text-xs text-dim">Windows 10/11 · Servidor LAS</p>
            </div>
            <img
              src="/shots/en-partida.webp"
              alt="Nahizu Sensei durante una partida: próximo ítem recomendado, resto de la build y el equipo enemigo"
              width={1600}
              height={783}
              fetchPriority="high"
              className="w-full max-w-5xl rounded-2xl border border-line shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]"
            />
          </div>
        </section>

        <section id="que-hace" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Qué hace</h2>
          <div className="mt-10 flex flex-col gap-16">
            {STEPS.map((s, i) => (
              <article
                key={s.title}
                className={`grid items-center gap-8 lg:grid-cols-2 ${i % 2 ? 'lg:[&>div]:order-2' : ''}`}
              >
                <div className="flex flex-col gap-3">
                  <span className="num text-sm font-bold text-accent">0{i + 1}</span>
                  <h3 className="text-2xl font-bold sm:text-3xl">{s.title}</h3>
                  <p className="text-lg leading-relaxed text-dim">{s.body}</p>
                </div>
                <img
                  src={`/shots/${s.img}.webp`}
                  alt={s.alt}
                  loading="lazy"
                  width={1600}
                  height={800}
                  className="w-full rounded-xl border border-line"
                />
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-line bg-panel/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Por qué es distinta</h2>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {WHY.map((w) => (
                <li key={w.title} className="rounded-2xl border border-line bg-panel p-5">
                  <span className="grid size-10 place-items-center rounded-lg bg-accent/15 text-accent">
                    <Icon name={w.icon} className="size-5" />
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{w.title}</h3>
                  <p className="mt-1 text-dim">{w.body}</p>
                </li>
              ))}
            </ul>
            <div className="mt-10 flex justify-center">
              <img
                src="/shots/telefono.webp"
                alt="Nahizu Sensei en un celular durante una partida"
                loading="lazy"
                width={390}
                height={844}
                className="max-h-[34rem] w-auto rounded-3xl border border-line"
              />
            </div>
          </div>
        </section>

        <section id="funciones" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Todo lo que trae</h2>
          <p className="mt-2 text-dim">Ordenado como jugás: del lobby al post-partida.</p>
          <div className="mt-10 flex flex-col gap-12">
            {STAGES.map((st) => (
              <div key={st.stage}>
                <h3 className="mb-4 text-sm font-bold uppercase tracking-[0.16em] text-accent">
                  {st.stage}
                </h3>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {st.items.map(([icon, title, body]) => (
                    <li
                      key={title}
                      className="flex gap-3 rounded-xl border border-line bg-panel p-4"
                    >
                      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-raised text-accent">
                        <Icon name={icon} className="size-5" />
                      </span>
                      <div>
                        <h4 className="font-bold">{title}</h4>
                        <p className="mt-0.5 text-sm text-dim">{body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section id="seguridad" className="border-y border-line bg-panel/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Seguridad y juego limpio
            </h2>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2">
              {SAFE.map(([t, b]) => (
                <li key={t} className="flex gap-3 rounded-2xl border border-line bg-panel p-5">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-ok/15 text-ok">
                    <Icon name="check" className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold">{t}</h3>
                    <p className="mt-1 text-dim">{b}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Preguntas frecuentes</h2>
          <div className="mt-8 flex flex-col gap-3">
            {FAQ.map(([q, a]) => (
              <details
                key={q}
                className="group rounded-xl border border-line bg-panel p-4 open:border-accent/60"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold">
                  {q}
                  <span className="text-accent transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 leading-relaxed text-dim">{a}</p>
              </details>
            ))}
          </div>
          <div className="mt-12 flex flex-col items-center gap-3 text-center">
            <DownloadButton />
            <p className="text-sm text-dim">
              ¿Dudas? Escribinos:{' '}
              <a className="text-accent underline" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>{' '}
              ·{' '}
              <a className="text-accent underline" href={SITE_URL}>
                {SITE_URL.replace('https://', '')}
              </a>
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
