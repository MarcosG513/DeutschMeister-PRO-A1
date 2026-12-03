/**
 * Catálogo centralizado y puro (0 dependencias React/DOM) para el Centro de Ayuda,
 * botones contextuales `?` y Tour de Bienvenida de DeutschMeister PRO A1–B1.
 */

export const HELP_TABS = Object.freeze([
  {
    id: 'start',
    label: 'Empieza Aquí',
    shortLabel: 'Inicio',
    description: 'Elige tu camino, rutina diaria y leyenda de colores.',
    iconName: 'compass',
  },
  {
    id: 'presentations',
    label: 'Clases y 24 PDFs',
    shortLabel: '24 PDFs',
    description: 'Las 20 Clases Magistrales A1–B1 y las 4 Guías Goethe dentro del visor seguro.',
    iconName: 'file-text',
  },
  {
    id: 'tools',
    label: 'Atlas de Herramientas',
    shortLabel: 'Herramientas',
    description: 'Qué es, cuándo usar y truco clave de cada módulo de la app.',
    iconName: 'grid',
  },
  {
    id: 'faq',
    label: 'Preguntas Frecuentes',
    shortLabel: 'FAQ',
    description: 'Modo avión, caché LRU de PDFs, audio WSOLA e instalación PWA.',
    iconName: 'help-circle',
  },
]);

export const HELP_ZONES = Object.freeze([
  { id: 'all', label: 'Todas' },
  { id: 'clases', label: 'Clases' },
  { id: 'practica_ia', label: 'Práctica IA' },
  { id: 'examenes', label: 'Exámenes' },
  { id: 'offline', label: 'Offline' },
]);

export const HELP_ACTION_IDS = Object.freeze({
  OPEN_STUDY_PLAN_CAP1: 'open_study_plan_cap1',
  OPEN_GOETHE_HOREN: 'open_goethe_horen',
  OPEN_FLASHCARDS: 'open_flashcards',
  OPEN_TABLE_REDEMITTEL: 'open_table_redemittel',
  OPEN_CHAPTER_STORY: 'open_chapter_story',
  OPEN_LESELABOR: 'open_leselabor',
  OPEN_VERB_PREP_LAB: 'open_verb_prep_lab',
  OPEN_SYNTAX_LAB: 'open_syntax_lab',
  OPEN_TUTOR_AI: 'open_tutor_ai',
  OPEN_ROLEPLAY: 'open_roleplay',
  OPEN_CALL_MODE: 'open_call_mode',
  OPEN_PHOTO_MODE: 'open_photo_mode',
  OPEN_PODCASTS: 'open_podcasts',
  OPEN_FAHRMODUS: 'open_fahrmodus',
  OPEN_EMAIL_SIMULATOR: 'open_email_simulator',
  OPEN_QUIZ_SRS: 'open_quiz_srs',
  OPEN_PROFILE_OFFLINE: 'open_profile_offline',
  SWITCH_OFFICIAL_CEFR: 'switch_official_cefr',
  SWITCH_SKILL_PYRAMID: 'switch_skill_pyramid',
  OPEN_ONBOARDING: 'open_onboarding',
});

export const START_GUIDE = Object.freeze({
  title: 'Tu hoja de ruta en DeutschMeister PRO A1–B1',
  subtitle:
    'Todo el ecosistema está abierto sin candados: elige tu ruta principal, sigue una rutina diaria de 15–30 min y apóyate en el código visual de artículos.',
  paths: [
    {
      id: 'official_cefr',
      title: 'Plan Oficial A1–B1',
      audience: 'Ideal si buscas progresión estructurada de gramática, vocabulario y examen Goethe/DTZ.',
      highlights: [
        '20 Clases Magistrales paso a paso (A1 → Puente A2/DTZ → B1).',
        '22 Capítulos de vocabulario con 2,687 entradas únicas y tablas maestras.',
        'Acceso directo a los 4 Módulos Goethe con simuladores oficiales.',
      ],
      actionId: HELP_ACTION_IDS.SWITCH_OFFICIAL_CEFR,
      actionLabel: 'Usar Plan Oficial A1–B1',
    },
    {
      id: 'pyramid',
      title: 'Pirámide de 5 Habilidades',
      audience: 'Ideal si priorizas soltura real: transcripción, lectura serial, escucha, habla y misiones.',
      highlights: [
        'Balance equilibrado en 5 niveles prácticos con validación real de cada reto.',
        'Especialidades técnicas (Solar/Indoor, Automatización, Logística o Vida diaria).',
        'Puente gramatical inteligente que te envía solo la clase necesaria según tus errores.',
      ],
      actionId: HELP_ACTION_IDS.SWITCH_SKILL_PYRAMID,
      actionLabel: 'Cambiar a Pirámide 5 Habilidades',
    },
  ],
  dailyRoutine: [
    {
      step: 1,
      title: '1. Clase Magistral + PDF visual',
      detail: 'Abre un capítulo del Plan de Estudios y revisa su presentación PDF ilustrada (16 láminas) antes de hacer los simuladores.',
    },
    {
      step: 2,
      title: '2. Flashcards 3D y Repaso SRS',
      detail: 'Escucha la voz HD Charon (0.75x / 0.85x / 1.0x), practica con el micrófono y despeja tus tarjetas vencidas en SRS.',
    },
    {
      step: 3,
      title: '3. Práctica activa (IA, Labs o Leselabor)',
      detail: 'Consolida estructuras con Verbos + Preposición, Sintaxis A2–B1, Leselabor o una misión en Roleplay / Tutor IA.',
    },
    {
      step: 4,
      title: '4. Audio o Fahrmodus al volante',
      detail: 'Aprovecha trayectos con Micro-Pódcasts o las 4 olas del Modo Conducción 100 % offline.',
    },
  ],
  colorLegend: [
    {
      article: 'der',
      colorName: 'Azul',
      meaning: 'Masculino (Maskulinum)',
      example: 'der Wechselrichter',
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
    },
    {
      article: 'die',
      colorName: 'Rojo',
      meaning: 'Femenino (Femininum)',
      example: 'die Anlage',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    },
    {
      article: 'das',
      colorName: 'Verde',
      meaning: 'Neutro (Neutrum)',
      example: 'das Kabel',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    },
    {
      article: 'plural',
      colorName: 'Naranja',
      meaning: 'Plural / Expresiones (die Pl.)',
      example: 'die Module (Pl.)',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    },
  ],
});

export const PRESENTATIONS_GUIDE = Object.freeze({
  totalCount: 24,
  studyPlanCount: 20,
  goetheCount: 4,
  slidesPerPresentation: 16,
  offlineLruLimit: 5,
  offlineLruApproxMb: 110,
  title: 'Tus 24 Presentaciones PDF Privadas (Zero-Trust)',
  subtitle:
    'Cada una de las 20 Clases Magistrales (Capítulos 1 al 20) y de los 4 Módulos Goethe incluye su propia presentación PDF de 16 láminas ilustradas dentro del visor interno seguro.',
  badge: '24 PDFs Privados · Visor Interno Seguro',
  breakdown: [
    {
      id: 'a1',
      cefr: 'A1',
      title: 'Capítulos 1–12 · Cimientos A1',
      count: 12,
      detail: 'Posición V2, género, acusativo, dativo, tiempos verbales base y comunicación cotidiana.',
    },
    {
      id: 'a2',
      cefr: 'A2 / DTZ',
      title: 'Capítulos 13–16 · Puente A2 & DTZ',
      count: 4,
      detail: 'Verbos con preposición, da-/wo-, ob/W-Frage, modales en Präteritum y trámites reales.',
    },
    {
      id: 'b1',
      cefr: 'B1',
      title: 'Capítulos 17–20 · Dominio B1 & Técnica',
      count: 4,
      detail: 'Nebensätze (weil, obwohl, damit), cohesión lógica, Plusquamperfekt y Vorgangspassiv.',
    },
    {
      id: 'goethe',
      cefr: 'Goethe / DTZ',
      title: '4 Guías Oficiales de Examen',
      count: 4,
      detail: 'Hören, Lesen, Schreiben y Sprechen con estrategias visuales y criterios oficiales.',
    },
  ],
  steps: [
    {
      step: 1,
      title: '1. Abre cualquier Clase Magistral o Módulo Goethe',
      detail: 'Desde la Portada (Explorador) o desde las Zonas 2 y 4 del Menú Lateral.',
    },
    {
      step: 2,
      title: '2. Toca el botón «Presentación PDF»',
      detail:
        'Se abrirán sus 16 láminas ilustradas en el visor seguro con swipe horizontal, zoom hasta 2.5x, botón «Actualizar PDF» y soporte nativo del botón Atrás.',
    },
    {
      step: 3,
      title: '3. Pasa de la teoría visual a la práctica interactiva',
      detail:
        'Cierra el visor PDF y sigue al instante con las diapositivas interactivas, audios Charon y simuladores del mismo capítulo.',
    },
  ],
  offlineCacheNote:
    'Privacidad y modo offline: los PDFs se descargan bajo demanda con token Zero-Trust y se guardan en una caché privada por usuario (LRU de los últimos 5 PDFs recientes, ~110 MB) dentro de IndexedDB. Al cerrar sesión, la caché se purga automáticamente.',
  quickActions: [
    {
      label: 'Abrir Capítulo 1 (A1) + PDF',
      actionId: HELP_ACTION_IDS.OPEN_STUDY_PLAN_CAP1,
    },
    {
      label: 'Abrir Goethe Hören + PDF',
      actionId: HELP_ACTION_IDS.OPEN_GOETHE_HOREN,
    },
  ],
});

export const TOOLS_ATLAS = Object.freeze([
  {
    id: 'study_plan_pdfs',
    zone: 'clases',
    title: 'Plan de Estudios + 20 Presentaciones PDF',
    badge: '20 Clases · A1–B1',
    whatIs:
      'Recorrido de 20 Clases Magistrales (Capítulos 1–12 A1, 13–16 A2/DTZ y 17–20 B1) con explicaciones interactivas y 20 presentaciones PDF privadas de 16 láminas cada una.',
    whenToUse:
      'Cuando necesites entender una regla gramatical desde cero antes de memorizar tarjetas o hacer ejercicios.',
    proTip:
      'Pulsa «Presentación PDF» en la cabecera de la clase para ver el resumen visual completo con swipe y zoom 2.5x.',
    keywords: ['plan de estudio', 'clases magistrales', 'pdf', 'capitulos', 'a1', 'a2', 'b1', 'teoria', 'gramatica', 'presentaciones'],
    actionId: HELP_ACTION_IDS.OPEN_STUDY_PLAN_CAP1,
    actionLabel: 'Abrir ahora',
  },
  {
    id: 'flashcards',
    zone: 'clases',
    title: 'Flashcards 3D + Micrófono + SRS',
    badge: '22 Capítulos · Voz Charon',
    whatIs:
      'Tarjetas interactivas por capítulo con género por color, pronunciación HD Charon (WSOLA 0.75x / 0.85x / 1.0x), evaluación por micrófono y repetición espaciada SRS.',
    whenToUse:
      'Todos los días durante 10 minutos para fijar artículos, plurales, pronunciación y vocabulario técnico o cotidiano.',
    proTip:
      'Usa 0.75x o 0.85x cuando una palabra compuesta sea larga y activa el filtro SRS cuando tengas tarjetas pendientes.',
    keywords: ['flashcards', 'tarjetas', 'srs', 'microfono', 'pronunciacion', 'charon', 'wsola', 'der die das', 'vocabulario'],
    actionId: HELP_ACTION_IDS.OPEN_FLASHCARDS,
    actionLabel: 'Abrir ahora',
  },
  {
    id: 'tables_redemittel',
    zone: 'clases',
    title: 'Tablas Maestras + Redemittel A1+ (Kap. 22)',
    badge: 'Vista Tabla · Kap. 22',
    whatIs:
      'Listado estructurado de los 22 capítulos para consulta rápida y bloque especializado Kapitel 22 con conectores, cortesía y frases clave para conversación y DTZ.',
    whenToUse:
      'Para repasar bloques enteros de un vistazo, buscar estructuras comunicativas útiles o consultar vocabulario en tabla.',
    proTip:
      'Combina el buscador superior global con Kapitel 22 antes de entrar al Simulador de Rol o a escribir un correo.',
    keywords: ['tablas maestras', 'redemittel', 'kapitel 22', 'conectores', 'frases hechas', 'tabla', 'consulta'],
    actionId: HELP_ACTION_IDS.OPEN_TABLE_REDEMITTEL,
    actionLabel: 'Abrir ahora',
  },
  {
    id: 'leselabor',
    zone: 'practica_ia',
    title: 'Cuentos IA con Karaoke y Leselabor',
    badge: 'Lectura Interactiva',
    whatIs:
      'Lecturas graduadas A1–B1 y cuentos por capítulo con audio sincronizado tipo karaoke; al tocar cualquier palabra ves su traducción, artículo o conjugador.',
    whenToUse:
      'Cuando quieras entrenar comprensión lectora y ampliar vocabulario en contexto sin depender de diccionarios externos.',
    proTip:
      'Toca cualquier verbo dentro del texto en Leselabor para abrir su conjugación completa y guardarlo si te cuesta.',
    keywords: ['leselabor', 'lectura', 'cuentos', 'karaoke', 'conjugador', 'leer', 'comprension lectora'],
    actionId: HELP_ACTION_IDS.OPEN_LESELABOR,
    actionLabel: 'Abrir ahora',
    secondaryActionId: HELP_ACTION_IDS.OPEN_CHAPTER_STORY,
    secondaryActionLabel: 'Cuento Cap. 1',
  },
  {
    id: 'grammar_labs',
    zone: 'practica_ia',
    title: 'Laboratorios de Gramática (Verbos + Prep y Sintaxis)',
    badge: 'Puente A2–B1 · SRS',
    whatIs:
      'Dos gimnasios intensivos conectados al SRS: rección de verbos con preposición (Akk/Dat y da-/wo-) y transformación sintáctica (ob, obwohl, deshalb y Passiv).',
    whenToUse:
      'Al preparar el salto A2 → B1/DTZ o cada vez que notes fallos repetidos con casos y orden verbal.',
    proTip:
      'Los errores cometidos aquí alimentan el seguimiento SRS para que la app te recomiende exactamente lo que debes reforzar.',
    keywords: ['verbos', 'preposicion', 'rektion', 'da-', 'wo-', 'sintaxis', 'nebensatze', 'passiv', 'obwohl', 'laboratorio'],
    actionId: HELP_ACTION_IDS.OPEN_VERB_PREP_LAB,
    actionLabel: 'Abrir ahora',
    secondaryActionId: HELP_ACTION_IDS.OPEN_SYNTAX_LAB,
    secondaryActionLabel: 'Lab Sintaxis',
  },
  {
    id: 'conversational_ai',
    zone: 'practica_ia',
    title: 'Suite Conversacional IA (Tutor, Rol, Llamada, Foto, Pódcasts)',
    badge: '5 Modos IA + Audio',
    whatIs:
      'Ecosistema de práctica activa con Tutor Socrático 24/7, Roleplay con misiones, Modo Llamada manos libres, Modo Foto multimodal, Frase/Diálogo y Micro-Pódcasts.',
    whenToUse:
      'Para perder el miedo a hablar, describir objetos de tu trabajo real o practicar diálogos cotidianos y laborales.',
    proTip:
      'Usa Modo Foto para fotografiar herramientas o carteles en alemán y convertirlos al instante en tarjetas de estudio.',
    keywords: ['tutor ia', 'roleplay', 'rol', 'llamada', 'foto', 'podcasts', 'frase', 'dialogo', 'conversacion', 'hablar'],
    actionId: HELP_ACTION_IDS.OPEN_TUTOR_AI,
    actionLabel: 'Abrir ahora',
    secondaryActionId: HELP_ACTION_IDS.OPEN_ROLEPLAY,
    secondaryActionLabel: 'Ir a Roleplay',
  },
  {
    id: 'fahrmodus',
    zone: 'practica_ia',
    title: 'Modo Conducción (Fahrmodus + Android Auto)',
    badge: '4 Olas · Manos Libres',
    whatIs:
      'Entrenador auditivo de manos libres diseñado en 4 olas (escucha guiada, repetición activa, cola SRS al volante y compatibilidad Android Auto).',
    whenToUse:
      'Mientras conduces, caminas o haces tareas sin poder mirar la pantalla.',
    proTip:
      'Descarga previamente tus audios en Perfil para que Fahrmodus funcione 100 % estable incluso sin cobertura en túneles o carreteras.',
    keywords: ['fahrmodus', 'conduccion', 'coche', 'android auto', 'manos libres', 'audio', 'olas', 'srs'],
    actionId: HELP_ACTION_IDS.OPEN_FAHRMODUS,
    actionLabel: 'Abrir ahora',
  },
  {
    id: 'goethe_exams',
    zone: 'examenes',
    title: 'Módulos Goethe / DTZ + 4 PDFs + Evaluador de Correos IA',
    badge: '4 PDFs · Simulacros',
    whatIs:
      'Preparación integral para las 4 destrezas oficiales (Hören, Lesen, Schreiben, Sprechen), cada una con su PDF privado de 16 láminas, más el simulador y corrector de correos.',
    whenToUse:
      'Cuando quieras familiarizarte con el formato oficial de examen o evaluar tus redacciones formales/informales con rúbrica IA.',
    proTip:
      'Combina Goethe Schreiben y su PDF guía con el Evaluador de Correos IA para pulir encabezados, conectores y cierre formal.',
    keywords: ['goethe', 'dtz', 'horen', 'lesen', 'schreiben', 'sprechen', 'correos', 'email', 'examen', '4 pdfs'],
    actionId: HELP_ACTION_IDS.OPEN_GOETHE_HOREN,
    actionLabel: 'Abrir ahora',
    secondaryActionId: HELP_ACTION_IDS.OPEN_EMAIL_SIMULATOR,
    secondaryActionLabel: 'Correos IA',
  },
  {
    id: 'offline_profile',
    zone: 'offline',
    title: 'Perfil y Descarga 100 % Offline (Modo Avión)',
    badge: 'IndexedDB · WSOLA',
    whatIs:
      'Panel de cuenta, estadísticas diarias, velocidad WSOLA guardada, diagnóstico inicial, gestor de descargas offline (audios, cuentos, imágenes) y panel Admin si eres administrador.',
    whenToUse:
      'Antes de viajar o trabajar en zonas sin cobertura para pre-descargar recursos, o cuando quieras repetir tu diagnóstico de nivel.',
    proTip:
      'Recuerda que los PDFs se guardan automáticamente al abrirlos hasta un máximo LRU de 5 archivos por usuario.',
    keywords: ['perfil', 'offline', 'modo avion', 'descarga', 'indexeddb', 'racha', 'diagnostico', 'admin', 'velocidad'],
    actionId: HELP_ACTION_IDS.OPEN_PROFILE_OFFLINE,
    actionLabel: 'Abrir ahora',
  },
]);

export const FAQ_ITEMS = Object.freeze([
  {
    id: 'faq_path_choice',
    question: '¿Cómo elijo entre Plan Oficial A1–B1 y Pirámide de 5 Habilidades?',
    answer:
      'Puedes cambiar de método en cualquier momento sin perder progreso. El Plan Oficial A1–B1 ordena el temario en 20 clases magistrales (Cap. 1–20), 22 capítulos de vocabulario y los 4 módulos Goethe. La Pirámide organiza tu entrenamiento diario por 5 habilidades prácticas con retos medibles y especialidad técnica.',
  },
  {
    id: 'faq_offline_travel',
    question: '¿Cómo preparo la app para usarla 100 % offline en modo avión?',
    answer:
      'Entra a Perfil y Modo Offline y ejecuta la descarga de audios Charon, cuentos e imágenes en IndexedDB. Además, abre antes los hasta 5 PDFs que quieras llevar contigo: el visor seguro los guarda en tu caché privada LRU por usuario.',
  },
  {
    id: 'faq_refresh_pdf',
    question: '¿Para qué sirve el botón «Actualizar PDF» dentro del visor seguro?',
    answer:
      'Si ya habías abierto una presentación y se ha publicado una versión actualizada, al pulsar «Actualizar PDF» dentro del visor se descarta esa copia local en IndexedDB y se descarga de nuevo la versión más reciente desde Firebase Storage privado.',
  },
  {
    id: 'faq_wsola_audio',
    question: '¿Por qué el audio a 0.75x o 0.85x sigue sonando natural?',
    answer:
      'La app combina locuciones de alta fidelidad (voz Charon) con el motor DSP WSOLA en el navegador, que ralentiza la velocidad del habla preservando el tono y el timbre humano sin efecto robótico ni grave distorsionado.',
  },
  {
    id: 'faq_install_pwa',
    question: '¿Cómo instalo DeutschMeister PRO como aplicación en iPhone o Android?',
    answer:
      'En iPhone (Safari) abre Compartir y elige «Añadir a pantalla de inicio». En Android Chrome pulsa «Instalar App» en el menú lateral (Zona 5) o instala el APK oficial firmado si prefieres la versión Android con puente para Android Auto.',
  },
]);

export const REPLAY_TOUR_META = Object.freeze({
  label: 'Volver a ver el Tour de Bienvenida (3 pasos)',
  description: 'Repasa en 30 segundos cómo elegir tu ruta, abrir tus 24 PDFs privados y usar los botones ?.',
});

export const WELCOME_TOUR_STEPS = Object.freeze([
  {
    id: 'choose_path',
    stepNumber: 1,
    badge: 'Paso 1 de 3 · Tu Ruta',
    title: 'Elige tu camino sin candados',
    description:
      'Alterna cuando quieras entre el Plan Oficial A1–B1 (gramática y examen Goethe/DTZ) y la Pirámide de 5 Habilidades (inmersión práctica y técnica).',
    bullets: [
      'Retoma exactamente donde lo dejaste desde «Continuar».',
      'Accede al Menú Lateral organizado en 5 zonas claras.',
    ],
  },
  {
    id: 'presentations_24',
    stepNumber: 2,
    badge: 'Paso 2 de 3 · 24 PDFs Privados',
    title: 'Tus 24 Presentaciones PDF dentro de la app',
    description:
      'Todas las Clases Magistrales (Capítulos 1 al 20) y las 4 Guías Goethe integran su presentación visual de 16 láminas dentro del visor seguro.',
    bullets: [
      'Toca «Presentación PDF» en cualquier módulo para verla con swipe y zoom 2.5x.',
      'Los últimos 5 PDFs abiertos quedan guardados offline por usuario (LRU).',
    ],
  },
  {
    id: 'contextual_help',
    stepNumber: 3,
    badge: 'Paso 3 de 3 · Ayuda ? Instantánea',
    title: 'Resuelve dudas al momento con el botón ?',
    description:
      'Siempre tienes un botón ? en la barra superior y dentro de las vistas principales para ir directo a la explicación y abrir cualquier herramienta en un toque.',
    bullets: [
      'Incluye buscador de herramientas, filtros por zona y FAQ offline.',
      'Puedes repetir este tour cuando quieras desde Preguntas Frecuentes.',
    ],
  },
]);

export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterToolsAtlas(query = '', zone = 'all') {
  const cleanZone = typeof zone === 'string' && zone.trim() ? zone.trim() : 'all';
  const cleanQuery = normalizeSearchText(query);
  const terms = cleanQuery ? cleanQuery.split(/\s+/).filter(Boolean) : [];

  return TOOLS_ATLAS.filter((tool) => {
    if (cleanZone !== 'all' && tool.zone !== cleanZone) {
      return false;
    }
    if (terms.length === 0) {
      return true;
    }
    const haystack = normalizeSearchText(
      [
        tool.title,
        tool.badge,
        tool.whatIs,
        tool.whenToUse,
        tool.proTip,
        ...(Array.isArray(tool.keywords) ? tool.keywords : []),
      ].join(' ')
    );
    return terms.every((term) => haystack.includes(term));
  });
}
