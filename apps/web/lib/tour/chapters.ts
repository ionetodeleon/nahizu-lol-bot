/**
 * Contenido del tour de introducción: 11 capítulos de ~20 s sobre la app real (con escenas del simulador).
 * Textos cortos, en es_MX, sin jerga. `essential` marca lo que muestra el tour corto (preset Simple).
 * `target`: selectores CSS (el primero que exista y se vea); sin `target` la tarjeta va al centro.
 * `try`: acción que el usuario puede hacer en la app y que hace avanzar el tour solo.
 */
export type SceneId =
  | 'lobby'
  | 'champ_select'
  | 'champ_select_jungle'
  | 'in_game'
  | 'in_game_complete'
  | 'in_game_caos'
  | 'in_game_arena'
  | 'post_game';

export type TryAction = 'import' | 'ptt' | 'preset' | 'flash';

export interface TourStep {
  id: string;
  /** Escena de la app que se muestra (si falta, la del paso anterior / la del capítulo). */
  scene?: SceneId;
  /** Selectores: el primero visible es el que se resalta. */
  target?: string[];
  /** Pestaña del dock del HUD que hay que abrir antes de buscar el elemento. */
  dock?: string;
  /** Abre Configuración (los elementos de ese capítulo viven ahí). */
  ui?: 'settings';
  title: string;
  text: string;
  try?: { action: TryAction; hint: string };
  essential?: boolean;
  /** Palabras para el buscador de ayuda («¿cómo importo runas?»). */
  keywords?: string;
  /** Panel especial en vez de la tarjeta (el checklist final). */
  panel?: 'setup';
}

export interface TourChapter {
  id: string;
  title: string;
  scene: SceneId;
  steps: TourStep[];
}

const T = (id: string) => `[data-testid="${id}"]`;

export const CHAPTERS: TourChapter[] = [
  {
    id: 'bienvenida',
    title: 'Bienvenida',
    scene: 'lobby',
    steps: [
      {
        id: 'que-es',
        title: 'Tu coach en tiempo real',
        text: 'Te dice qué runas llevar, qué comprar y qué vigilar, partida a partida. Recomienda: nunca juega por vos.',
        essential: true,
        keywords: 'que es coach app como funciona recomienda',
      },
      {
        id: 'donde',
        title: 'Dónde mirarla',
        text: 'Ponela en un segundo monitor, en una ventana al costado o en tu celular (lo vemos en «Extras»).',
        essential: true,
        keywords: 'segundo monitor ventana costado celular donde usar',
      },
      {
        id: 'sin-bordes',
        title: 'LoL en «Sin bordes»',
        text: 'En LoL: Ajustes → Video → Modo de ventana → Sin bordes. Así podés mirar la app sin que el juego se minimice.',
        essential: true,
        keywords: 'sin bordes pantalla completa ventana modo video borderless',
      },
    ],
  },
  {
    id: 'champ-select',
    title: 'Selección de campeón',
    scene: 'champ_select',
    steps: [
      {
        id: 'roles',
        target: [T('lane-opponent'), T('role-label'), T('enemies')],
        title: 'Draft, roles y rival de línea',
        text: 'Qué le falta a tu equipo, el rol estimado de cada rival y quién te toca enfrente.',
        essential: true,
        keywords: 'roles enemigos rival linea oponente',
      },
      {
        id: 'runas',
        target: [T('pregame')],
        title: 'Runas, hechizos e ítems',
        text: 'Una recomendación lista para tu campeón y tu rival, con el motivo.',
        essential: true,
        keywords: 'runas hechizos item set recomendacion build inicial',
      },
      {
        id: 'importar',
        target: [T('import-all')],
        title: 'Importar todo',
        text: 'Pasa runas, hechizos y compras al cliente de LoL. Vos decidís qué elegir.',
        try: { action: 'import', hint: 'Probalo: tocá «Importar todo».' },
        essential: true,
        keywords: 'importar runas importo hechizos item set cliente todo',
      },
      {
        id: 'auto-importar',
        target: [T('auto-import')],
        title: 'Auto-importar',
        text: 'Si lo activás, importa solo cuando bloqueás campeón.',
        keywords: 'auto importar automatico bloquear campeon',
      },
      {
        id: 'flash',
        target: [T('flash-key')],
        title: 'Tecla de Destello',
        text: 'Elegí D o F según tengas Destello. Las recomendaciones lo respetan.',
        try: { action: 'flash', hint: 'Probalo: elegí la tecla donde tenés Destello.' },
        keywords: 'destello flash tecla d f hechizos',
      },
      {
        id: 'matchup',
        target: [T('matchup')],
        title: 'Ficha del enfrentamiento',
        text: 'Pocas líneas para jugar tu línea: qué hace tu rival y cómo aprovecharlo.',
        keywords: 'matchup enfrentamiento ficha linea consejos',
      },
      {
        id: 'jungla',
        scene: 'champ_select_jungle',
        target: [T('jungle-route')],
        title: 'Ruta de jungla',
        text: 'Si vas de jungla, te sugiere la ruta del primer campamento y los tiempos.',
        keywords: 'jungla jungle ruta campamentos',
      },
    ],
  },
  {
    id: 'carga',
    title: 'Pantalla de carga',
    scene: 'in_game',
    steps: [
      {
        id: 'scouting',
        target: [T('scouting'), T('side-content')],
        title: 'Rivales a la vista',
        text: 'Mientras carga, mirá cómo vienen tus rivales (rango, campeón, racha) y los datos útiles del lobby.',
        keywords: 'scouting rivales jugadores historial carga',
      },
    ],
  },
  {
    id: 'partida',
    title: 'En partida',
    scene: 'in_game',
    steps: [
      {
        id: 'proximo-item',
        target: [T('build-row')],
        title: 'Tu build en una fila',
        text: 'Los seis ítems y las botas, en orden: los comprados llenos, el siguiente resaltado y los pendientes punteados. Pasá el mouse por uno para ver su nombre y por qué.',
        essential: true,
        keywords: 'proximo item comprar ahora oro build',
      },
      {
        id: 'estructura',
        target: [T('stage-label'), T('build-why')],
        title: 'De dónde sale cada ítem',
        text: 'Arriba dice la etapa y la fuente (meta o plantilla, con su n). Abajo, el «por qué» con el % de compra y de victorias. Un ⇄ chico avisa que la composición enemiga cambió ese ítem.',
        keywords: 'estructura build iniciales core botas situacionales',
      },
      {
        id: 'meta',
        target: [T('meta-profile'), T('meta-line')],
        title: 'Perfil de la meta',
        text: 'Mirá si los datos son de «Estándar» o «High elo» y cuántas partidas (n) los respaldan.',
        keywords: 'meta perfil estandar high elo muestra n partidas',
      },
      {
        id: 'ia',
        target: [T('source-badge')],
        title: '«Elegido por la IA»',
        text: 'Cuando la IA ajusta la recomendación, lo aclara y te explica por qué.',
        keywords: 'ia inteligencia artificial elegido por que motivo',
      },
      {
        id: 'habilidad',
        target: [T('skill-order'), T('skill-hint')],
        title: 'Habilidad a subir',
        text: 'Te avisa cuando tenés puntos sin gastar y cuál conviene.',
        keywords: 'habilidad subir skill puntos orden',
      },
      {
        id: 'objetivos',
        target: [T('objectives')],
        title: 'Timers de objetivos',
        text: 'Dragón, barón y heraldo: los tiempos de reaparición. Los marcás vos.',
        essential: true,
        keywords: 'timers objetivos dragon baron heraldo tiempos',
      },
      {
        id: 'amenazas',
        target: [T('threat'), T('team-peak'), T('power-card')],
        title: 'Amenazas y picos',
        text: 'Quién viene fuerte y qué daño tiene el rival. Las ventanas de poder están apagadas por defecto.',
        keywords: 'amenazas picos poder ventanas rival peligro',
      },
      {
        id: 'vision',
        dock: 'avisos',
        target: [T('vision-reminders'), T('vision-trinket')],
        title: 'Visión',
        text: 'Recordatorios para comprar Guardián de control y cambiar el amuleto.',
        keywords: 'vision guardian control amuleto wards',
      },
      {
        id: 'completa',
        scene: 'in_game_complete',
        target: [T('build-complete'), T('swap'), T('build-complete-ok')],
        title: 'Build completa e intercambios',
        text: 'Con seis ítems, te dice si algún cambio mejora contra este equipo: «Vendé X → comprá Y».',
        keywords: 'build completa intercambios vender swap',
      },
      {
        id: 'avisos',
        scene: 'in_game',
        target: [T('hud-notices'), T('toasts')],
        title: 'Avisos y modo pelea',
        text: 'Pocos avisos, nunca en medio de una pelea: ahí la pantalla muestra solo lo esencial.',
        keywords: 'avisos notificaciones modo pelea fight',
      },
    ],
  },
  {
    id: 'voz',
    title: 'Voz y teclas',
    scene: 'in_game',
    steps: [
      {
        id: 'ptt',
        dock: 'voz',
        target: [T('ptt-hint'), T('ptt-button'), T('voice-commands')],
        title: 'Tecla para hablar',
        text: 'Mantené F9 y hablá: preguntale al asistente o avisá «jhin gastó flash» para armar el timer.',
        try: { action: 'ptt', hint: 'Probalo: apretá F9.' },
        essential: true,
        keywords: 'voz f9 hablar tecla asistente flash timer microfono',
      },
      {
        id: 'confirmar',
        dock: 'voz',
        target: [T('callouts'), T('callout-pending')],
        title: 'Confirmar, descartar y avisos',
        text: 'F10 confirma el aviso pendiente y F8 lo descarta, con el juego en primer plano. La app solo te habla si importa.',
        keywords: 'confirmar descartar f10 f8 hechizo pendiente',
      },
    ],
  },
  {
    id: 'modos',
    title: 'Otros modos',
    scene: 'in_game_caos',
    steps: [
      {
        id: 'caos',
        scene: 'in_game_caos',
        dock: 'aug',
        target: [T('augments-card'), T('augments-list')],
        title: 'Aumentos de Caos',
        text: 'Te mostramos cuánto se elige cada aumento (% de uso). No damos tasa de victoria.',
        essential: true,
        keywords: 'caos aumentos mayhem augments uso porcentaje',
      },
      {
        id: 'arena',
        scene: 'in_game_arena',
        dock: 'aug',
        target: [T('augments-card'), T('arena-items')],
        title: 'Arena',
        text: 'Lo mismo en Arena: aumentos más elegidos y los ítems que se llevan con tu campeón.',
        keywords: 'arena aumentos items pareja',
      },
      {
        id: 'otros',
        scene: 'in_game',
        title: 'ARAM, Swiftplay y práctica',
        text: 'ARAM usa datos propios del modo. Swiftplay y la práctica usan la meta de la Grieta.',
        keywords: 'swiftplay practica herramienta jade modos',
      },
    ],
  },
  {
    id: 'despues',
    title: 'Después de la partida',
    scene: 'post_game',
    steps: [
      {
        id: 'post',
        target: [T('postgame-focus'), T('pg-focus'), T('postgame-screen'), T('postgame')],
        title: 'Qué mejorar',
        text: 'Tres puntos concretos para la próxima, sacados de tu partida.',
        essential: true,
        keywords: 'postpartida despues partida mejorar puntos analisis',
      },
      {
        id: 'compartir',
        target: [T('share-card'), T('share-preview')],
        title: 'Tarjeta para compartir',
        text: 'Una imagen de tu partida para guardar o mandar a tus amigos.',
        keywords: 'compartir tarjeta imagen guardar',
      },
      {
        id: 'personal',
        target: [T('personal-build'), T('my-stats')],
        title: 'Tu build personal',
        text: 'Con tus partidas ranked, la app aprende qué te funciona y lo marca como «Para vos».',
        keywords: 'build personal para vos estadisticas mis partidas',
      },
    ],
  },
  {
    id: 'lobby',
    title: 'Lobby',
    scene: 'lobby',
    steps: [
      {
        id: 'perfil',
        target: [T('profile'), T('profile-rank')],
        title: 'Perfil, radar y objetivos',
        text: 'Rango, historial con una nota por partida, tu radar y los objetivos semanales que te fijás.',
        keywords: 'perfil historial rango lp partidas',
      },
      {
        id: 'tilt',
        target: [T('anti-tilt'), T('tilt')],
        title: 'Anti-tilt',
        text: 'Si perdés varias seguidas o jugás mucho tiempo, te sugiere una pausa (nunca en partida).',
        keywords: 'anti tilt pausa derrotas descanso',
      },
      {
        id: 'parche',
        target: [T('tab-patch'), T('view-tabs')],
        title: 'Parche y campeones',
        text: 'El resumen del parche te cuenta qué cambió para tus campeones, y el explorador te deja ver cualquier build.',
        keywords: 'parche resumen explorador campeones cambios',
      },
    ],
  },
  {
    id: 'extras',
    title: 'Extras',
    scene: 'lobby',
    steps: [
      {
        id: 'celular',
        ui: 'settings',
        target: [T('lan-section')],
        title: 'Celular por QR',
        text: 'Activá el acceso desde tu red, escaneá el QR y tu celular es el segundo monitor.',
        keywords: 'celular qr red local telefono movil lan',
      },
      {
        id: 'duo',
        ui: 'settings',
        target: [T('duo-section')],
        title: 'Modo dúo',
        text: 'Conectate con tu dúo para ver lo que ve el otro (sin servidores: se conectan entre ustedes).',
        keywords: 'duo companero conectar pareja',
      },
    ],
  },
  {
    id: 'config',
    title: 'Configuración',
    scene: 'lobby',
    steps: [
      {
        id: 'hud',
        ui: 'settings',
        target: [T('hud-settings')],
        title: 'Presets del HUD',
        text: 'Simple muestra lo esencial; Completo, todo. Cambialo si te falta o te sobra información.',
        try: { action: 'preset', hint: 'Probalo: cambiá el preset.' },
        essential: true,
        keywords: 'preset hud simple completo informacion pantalla',
      },
      {
        id: 'avisos-cfg',
        ui: 'settings',
        target: [T('notices-section')],
        title: 'Avisos por tipo',
        text: 'Elegí qué avisos querés y cuáles no, tipo por tipo.',
        keywords: 'avisos tipo notificaciones apagar',
      },
      {
        id: 'voz-cfg',
        ui: 'settings',
        target: [T('voice-section')],
        title: 'Voz',
        text: 'Elegí la voz y activala o apagala. Probala con el botón de prueba.',
        keywords: 'voz audio hablar elegir probar',
      },
      {
        id: 'teclas-cfg',
        ui: 'settings',
        target: [T('hotkeys-section')],
        title: 'Teclas',
        text: 'Cambiá las teclas de hablar, confirmar y descartar. Mejor una tecla F o con Ctrl/Alt/Shift.',
        keywords: 'teclas atajos hotkeys cambiar f9',
      },
      {
        id: 'destello-cfg',
        scene: 'champ_select',
        target: [T('flash-key')],
        title: 'Tecla de Destello',
        text: 'Se cambia en la selección de campeón: si tenés Destello en F en vez de D, elegilo ahí.',
        keywords: 'destello flash tecla',
      },
      {
        id: 'auto-cfg',
        scene: 'champ_select',
        target: [T('auto-import')],
        title: 'Auto-importar',
        text: 'También está ahí: activalo para ahorrarte el botón en cada selección de campeón.',
        keywords: 'auto importar automatico',
      },
      {
        id: 'region',
        ui: 'settings',
        target: [T('region')],
        title: 'Región',
        text: 'Tu servidor de LoL (por ejemplo LAS). Cambialo solo si jugás en otra región.',
        keywords: 'region servidor las la2 plataforma',
      },
      {
        id: 'metricas',
        ui: 'settings',
        target: [T('telemetry')],
        title: 'Métricas anónimas',
        text: 'Solo contadores, sin tu nombre ni datos personales. Podés apagarlas.',
        keywords: 'metricas anonimas telemetria privacidad datos',
      },
      {
        id: 'acceso',
        ui: 'settings',
        target: [T('access')],
        title: 'Tu código de invitación',
        text: 'Con tu código la app funciona sin que pongas ninguna clave. Acá ves si sigue activo y podés probar la conexión.',
        keywords: 'codigo invitacion acceso diagnostico conexion probar riot ia',
      },
      {
        id: 'reportar',
        ui: 'settings',
        target: [T('open-report'), T('show-intro')],
        title: 'Reportar un problema',
        text: 'Contanos qué falló desde «Acerca de». Acá también podés volver a ver esta introducción.',
        keywords: 'reportar problema error bug ayuda introduccion tour',
      },
    ],
  },
  {
    id: 'checklist',
    title: 'Puesta a punto',
    scene: 'lobby',
    steps: [
      {
        id: 'setup',
        panel: 'setup',
        title: 'Listo para jugar',
        text: 'Revisá estas cinco cosas y entrá a una partida.',
        essential: true,
        keywords: 'checklist puesta a punto sin bordes destello preset voz',
      },
    ],
  },
];

export interface NewsEntry {
  /** Una marca por versión (se guarda en `newsSeen`). */
  id: string;
  version: string;
  title: string;
  steps: TourStep[];
}

/** «Novedades»: un mini-tour por versión con lo nuevo. Se ofrece una vez, después de actualizar. */
export const NEWS: NewsEntry[] = [
  {
    id: '0.9.2',
    version: '0.9.2',
    title: 'Novedades de la 0.9.2',
    steps: [
      {
        id: 'news-ptt',
        scene: 'in_game',
        dock: 'voz',
        target: [T('ptt-hint'), T('voice-commands')],
        title: 'Tecla para hablar global',
        text: 'F9 ahora anda con el juego en primer plano, con un tono al empezar y al terminar.',
      },
      {
        id: 'news-swap',
        scene: 'in_game_complete',
        target: [T('build-complete'), T('swap'), T('build-complete-ok')],
        title: 'Build completa',
        text: 'Con seis ítems te sugiere un intercambio solo si mejora claramente.',
      },
    ],
  },
];

/** Pasos de un capítulo para un tour corto (solo lo esencial) o completo. */
export function stepsOf(ch: TourChapter, essentialOnly: boolean): TourStep[] {
  return essentialOnly ? ch.steps.filter((s) => s.essential) : ch.steps;
}

/** Escena de un paso (el paso, o la del capítulo). */
export function sceneOf(ch: TourChapter, step: TourStep): SceneId {
  return step.scene ?? ch.scene;
}
