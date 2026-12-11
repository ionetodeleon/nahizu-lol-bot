/** «Novedades»: qué trae cada versión, en lenguaje de jugador. Lo más nuevo va primero. `id` = lo que se guarda en `newsSeen`. */
export interface NewsItem {
  kind: 'Nuevo' | 'Mejora' | 'Arreglo';
  title: string;
  text: string;
}
export interface NewsRelease {
  id: string;
  version: string;
  headline: string;
  items: NewsItem[];
}

export const WHATS_NEW: NewsRelease[] = [
  {
    id: '0.11.0',
    version: '0.11.0',
    headline: 'Estilo U.GG completo: filtros, orden de subida real y perfil completo',
    items: [
      {
        kind: 'Nuevo',
        title: 'Tier list y ficha renovadas',
        text: 'Filtros de rango (Esmeralda+ / Master+) y parche (vigente o anterior), vista tabla o grilla, habilidades con tooltip y el color de win rate unificado.',
      },
      {
        kind: 'Nuevo',
        title: 'Orden de subida real',
        text: 'La ficha muestra el camino de habilidades más común nivel por nivel, con su win rate y partidas, apenas haya muestra.',
      },
      {
        kind: 'Nuevo',
        title: 'Perfil completo',
        text: 'Ícono de invocador, pestañas, «Jugaste con» y, al abrir una partida, los 10 jugadores con KDA, ítems, daño y súbditos.',
      },
      {
        kind: 'Arreglo',
        title: 'Nombres siempre visibles',
        text: 'Nunca más un número en lugar del nombre: si falta el catálogo se reintenta solo.',
      },
    ],
  },
  {
    id: '0.10.7',
    version: '0.10.7',
    headline: 'MetaSRC/U.GG carga y se cierra, y runas y picks más sensatos',
    items: [
      {
        kind: 'Arreglo',
        title: 'Ventana de MetaSRC y U.GG',
        text: 'Ya no queda en blanco y se cierra siempre con la X, Alt+F4 o Esc, aunque la página no haya cargado.',
      },
      {
        kind: 'Arreglo',
        title: 'Catálogo de campeones e imágenes',
        text: 'Si el catálogo no estaba listo al abrir, la app lo reintenta sola en vez de dejar «#81» e íconos sin cargar.',
      },
      {
        kind: 'Mejora',
        title: 'Runas y mejores picks',
        text: 'La página de runas se elige por popularidad y win rate (como el core), con piso de muestra. Un campeón sin partidas ya no puntúa: se muestra aparte como «sin datos».',
      },
    ],
  },
  {
    id: '0.10.6',
    version: '0.10.6',
    headline: 'MetaSRC y U.GG a un clic',
    items: [
      {
        kind: 'Nuevo',
        title: 'Botones MetaSRC y U.GG',
        text: 'En Equipamiento y en la ficha del campeón: abren la página de tu campeón y rol en una ventana aparte, que recuerda tamaño y posición y puede quedar siempre visible. Si no carga, hay un botón para abrirla en el navegador.',
      },
    ],
  },
  {
    id: '0.10.5',
    version: '0.10.5',
    headline: 'Teclas más confiables y objetivos al día',
    items: [
      {
        kind: 'Arreglo',
        title: 'Un solo juego de teclas',
        text: 'Al cambiar una tecla de voz se reemplaza todo lo anterior: sin registros viejos ni repetidos. Las teclas se escuchan desde que abrís la app.',
      },
      {
        kind: 'Nuevo',
        title: 'Probar teclado',
        text: 'En Configuración → Voz ves en vivo la última tecla que le llega a Nahizu, y si el gancho de teclado se instaló bien o con qué error.',
      },
      {
        kind: 'Arreglo',
        title: 'Objetivos del parche 26.24',
        text: 'Al inicio el primer aviso son las Larvas del Vacío (8:00), no el Heraldo (15:00). Barón a los 20:00 y Dragón Ancestral 6 minutos después del alma.',
      },
    ],
  },
  {
    id: '0.10.4',
    version: '0.10.4',
    headline: 'Teclas de voz libres',
    items: [
      {
        kind: 'Nuevo',
        title: 'Elegí cualquier tecla para hablar',
        text: 'Apretá una tecla, una combinación (Ctrl + Espacio, Ctrl + <, Alt + X) o un botón lateral del mouse. Mantenés para hablar y cortás al soltar cualquiera de las teclas.',
      },
      {
        kind: 'Nuevo',
        title: 'Iniciar como administrador (opcional)',
        text: 'Con el LoL como administrador, Windows bloquea las teclas de las apps normales. En Configuración → Voz podés relanzar Nahizu con permisos y dejarlo así en el acceso directo.',
      },
      {
        kind: 'Mejora',
        title: 'Probá tu tecla sin entrar a partida',
        text: '«Tecla detectada ✓» se prende al apretar cada atajo. Si dos funciones usan la misma tecla o la usa otro programa, te lo avisa.',
      },
    ],
  },
  {
    id: '0.10.3',
    version: '0.10.3',
    headline: 'Botas y asistente más precisos',
    items: [
      {
        kind: 'Arreglo',
        title: 'Botas por defecto: las más compradas',
        text: 'La recomendación base ya no depende del rival ni de un win rate con pocas partidas; las botas situacionales aparecen solo cuando la partida lo pide.',
      },
      {
        kind: 'Mejora',
        title: 'El asistente no inventa acciones',
        text: 'Solo anota un hechizo o consulta cuando decís un verbo claro (gastó, usó, sin…). Los avisos como «viene el jungla» no crean temporizadores.',
      },
    ],
  },
  {
    id: '0.10.2',
    version: '0.10.2',
    headline: 'Iniciales y botas más acertados',
    items: [
      {
        kind: 'Arreglo',
        title: 'Iniciales de apoyo y jungla',
        text: 'Los apoyos vuelven a ver el Mapamundi en el inicial, aunque lo hayan mejorado en el primer minuto, y la jungla muestra la cría correcta.',
      },
      {
        kind: 'Mejora',
        title: 'Botas con muestra chica',
        text: 'Cuando faltan partidas con botas, se usan las propias, las de High elo o una plantilla por clase, y la app te avisa que la muestra es chica.',
      },
    ],
  },
  {
    id: '0.10.1',
    version: '0.10.1',
    headline: 'Recomendaciones más confiables',
    items: [
      {
        kind: 'Mejora',
        title: 'Cada paso del core necesita muestra suficiente',
        text: 'Si un tercer o cuarto ítem no tiene suficientes partidas, ya no se recomienda: preferimos un core más corto pero confiable.',
      },
      {
        kind: 'Mejora',
        title: 'Solo el parche actual (o los dos últimos)',
        text: 'Cuando el parche nuevo todavía tiene pocas partidas, se suman los dos últimos parches y la app te avisa. Nunca se usan parches más viejos.',
      },
      {
        kind: 'Arreglo',
        title: 'Botas de los tiradores',
        text: "Las botas de Jinx, Kai'Sa y otros tiradores casi no se registraban. Ahora se leen de las compras de la partida; se corrige solo a medida que entran partidas nuevas.",
      },
      {
        kind: 'Arreglo',
        title: 'Campeones: opciones con muestra chica',
        text: 'La ficha del campeón ya no muestra iniciales o runas con apenas unas partidas en lugar de la opción más jugada.',
      },
    ],
  },
  {
    id: '0.10.0',
    version: '0.10.0',
    headline: 'Rediseño completo y más datos de la meta',
    items: [
      {
        kind: 'Nuevo',
        title: 'Un diseño nuevo, con barra lateral y buscador',
        text: 'Barra lateral de íconos, barra superior con buscador, estado de conexión y tu Riot ID. La pantalla de la fase actual se resalta sola, pero podés ir a cualquier sección y volver.',
      },
      {
        kind: 'Nuevo',
        title: 'Buscador de jugadores',
        text: 'Escribí un Riot ID (Nombre#TAG) y abrí su perfil: rango, últimas partidas con hechizos y runas, campeones y maestría. Necesita la conexión con Riot.',
      },
      {
        kind: 'Nuevo',
        title: 'Letras de tier (S+ a C)',
        text: 'En Campeones, cada campeón tiene su letra según win rate, pick rate y ban rate de la meta. Los bans se juntan de a poco: mientras no haya muestra, la letra usa solo win rate y pick rate.',
      },
      {
        kind: 'Nuevo',
        title: 'Recomendado vs High elo, lado a lado',
        text: 'En Equipamiento del champ select, una pestaña compara runas, hechizos, ítems y habilidades de los dos perfiles y marca qué cambia.',
      },
      {
        kind: 'Nuevo',
        title: 'Ítems 4.º a 6.º con win rate y partidas',
        text: 'Las opciones de cada ranura con su win rate y la cantidad de partidas (te avisa si la muestra es chica). En Arena y aumentos solo se muestra el % de uso.',
      },
      {
        kind: 'Nuevo',
        title: 'Cara a cara por rival',
        text: 'En partida, una tarjeta por rival con su rango y win rate, y cómo le va a tu campeón contra el suyo en la meta. Sin datos o con muestra chica, te lo dice.',
      },
      {
        kind: 'Mejora',
        title: 'Corregí los roles rivales arrastrando',
        text: 'En la selección, arrastrá un rival sobre otro (o usá ▲ ▼) para intercambiar sus roles si la app se equivocó.',
      },
      {
        kind: 'Mejora',
        title: 'Historial con hechizos y runas',
        text: 'Cada partida del historial muestra los hechizos y la runa clave que llevaste.',
      },
      {
        kind: 'Mejora',
        title: 'Configuración en pestañas',
        text: 'General, HUD en partida, Privacidad y bienestar, Voz y atajos, Conexión y datos, y Diagnóstico, cada una en su panel.',
      },
      {
        kind: 'Arreglo',
        title: 'Rivales con espacios o tildes en el nombre',
        text: 'Se corrigió una validación que podía mostrar «No encontré la cuenta» para Riot IDs con caracteres que no eran ASCII.',
      },
    ],
  },
  {
    id: '0.9.2',
    version: '0.9.2',
    headline: 'Tecla para hablar global y build completa',
    items: [
      {
        kind: 'Nuevo',
        title: 'Tecla para hablar global',
        text: 'F9 anda con el juego en primer plano, con un tono al empezar y al terminar.',
      },
      {
        kind: 'Mejora',
        title: 'Build completa',
        text: 'Con seis ítems te sugiere un intercambio solo si mejora claramente.',
      },
    ],
  },
];
