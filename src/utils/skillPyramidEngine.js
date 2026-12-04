/**
 * Motor puro determinista para el Método Pirámide de 5 Habilidades Independientes.
 * Sin dependencias de React ni Firebase para ejecutarse tanto en cliente como en Node tests.
 */

export const VALID_LEARNING_METHODS = ['official_cefr', 'skill_pyramid'];
export const DEFAULT_LEARNING_METHOD = 'official_cefr';

export const SKILL_IDS = ['vocabulary', 'reading', 'listening', 'writing', 'speaking'];

export const SKILL_MAX_LEVELS = Object.freeze({
  vocabulary: 3,
  reading: 5,
  listening: 4,
  writing: 5,
  speaking: 4,
});

export const TECHNICAL_SPECIALTIES = Object.freeze([
  {
    id: 'elektro_solar',
    label: 'Electricidad e Instalaciones Indoor (Enpal)',
    shortLabel: 'Elektro / Solar Indoor',
    description: 'Inversores, baterías, cuadros eléctricos, wallbox y cableado técnico interior.',
    chapterIds: [18, 20],
  },
  {
    id: 'auto_stvo',
    label: 'Automoción y Conducción (StVO)',
    shortLabel: 'Auto & StVO',
    description: 'Normativa vial, vehículos, taller, documentación y maniobras en carretera.',
    chapterIds: [13, 21],
  },
  {
    id: 'post_bank',
    label: 'Correos, Bancos y Finanzas',
    shortLabel: 'Post & Bank',
    description: 'Transferencias, cuentas, contratos bancarios, paquetes y ventanilla.',
    chapterIds: [14],
  },
  {
    id: 'gesundheit',
    label: 'Salud, Médico y Farmacia',
    shortLabel: 'Salud & Médico',
    description: 'Citas médicas, síntomas, recetas, seguro médico y urgencias.',
    chapterIds: [15],
  },
  {
    id: 'schule_beruf',
    label: 'Trabajo, Burocracia y Familia',
    shortLabel: 'Trabajo & DTZ',
    description: 'Entrevistas, escuela, Ausländerbehörde, contratos laborales y trámites.',
    chapterIds: [16],
  },
  {
    id: 'it_digital',
    label: 'Informática, Oficina y Digital',
    shortLabel: 'IT & Digital',
    description: 'Redes, software, tickets técnicos, videollamadas y entorno digital.',
    chapterIds: [17],
  },
]);

export const TECHNICAL_SPECIALTY_IDS = TECHNICAL_SPECIALTIES.map((s) => s.id);
const TECHNICAL_SPECIALTY_SET = new Set(TECHNICAL_SPECIALTY_IDS);
const ALL_TECHNICAL_CHAPTER_IDS = new Map();
for (const spec of TECHNICAL_SPECIALTIES) {
  for (const chId of spec.chapterIds) {
    ALL_TECHNICAL_CHAPTER_IDS.set(Number(chId), spec.id);
  }
}

export const getTechnicalSpecialtyById = (specialtyId) =>
  TECHNICAL_SPECIALTIES.find((s) => s.id === specialtyId) || TECHNICAL_SPECIALTIES[0];

export const DEFAULT_SKILL_PYRAMID_STATE = Object.freeze({
  levels: {
    vocabulary: 1,
    reading: 1,
    listening: 1,
    writing: 1,
    speaking: 1,
  },
  technicalSpecialty: 'elektro_solar',
  diagnosticCompleted: false,
  diagnosticSkipped: false,
  manualValidations: [],
  completedMissions: [],
  transcriptionMinutes: 0,
  shadowingSessions: 0,
  serializedEpisodesRead: 0,
  longEssaysCompleted: 0,
  readAloudSessions: 0,
  updatedAt: 0,
});

export const SKILL_PYRAMID_CATALOG = Object.freeze({
  vocabulary: {
    id: 'vocabulary',
    titleEs: '1. Vocabulario',
    layerGroup: 'input_base',
    layerLabelEs: 'Base de comprensión',
    subtitleEs: 'Palabras esenciales de uso diario y vocabulario técnico profesional',
    maxLevel: 3,
    steps: [
      {
        level: 1,
        titleEs: 'Primeras 1,000 palabras esenciales (Supervivencia + Redemittel)',
        goalEs: 'Domina 400 tarjetas esenciales de uso diario.',
        thresholdLabelEs: '400 tarjetas esenciales',
        thresholdTarget: 400,
        actionLabelEs: 'Practicar Bloque 1 (Básico)',
        actionType: 'flashcards_tier',
        targetId: 'tier_1',
        preset: { tier: 1 },
      },
      {
        level: 2,
        titleEs: 'Segundas 1,000 palabras clave (Expansión A2–B1)',
        goalEs: 'Alcanza 850 tarjetas estudiadas combinando contexto A2–B1.',
        thresholdLabelEs: '850 tarjetas estudiadas',
        thresholdTarget: 850,
        actionLabelEs: 'Practicar Bloque 2 (Intermedio)',
        actionType: 'flashcards_tier',
        targetId: 'tier_2',
        preset: { tier: 2 },
      },
      {
        level: 3,
        titleEs: 'Especialidad Técnica Activa',
        goalEs: 'Domina el vocabulario específico de tu especialidad elegida.',
        thresholdLabelEs: 'Vocabulario de especialidad',
        thresholdTarget: 60,
        actionLabelEs: 'Entrenar Especialidad',
        actionType: 'flashcards_tier',
        targetId: 'tier_3',
        preset: { tier: 3 },
      },
    ],
  },
  reading: {
    id: 'reading',
    titleEs: '2. Lectura',
    layerGroup: 'input_core',
    layerLabelEs: 'Comprensión lectora',
    subtitleEs: 'De frases cortas hasta novelas y manuales técnicos en alemán',
    maxLevel: 5,
    steps: [
      {
        level: 1,
        titleEs: 'Frases y Diálogos Cortos',
        goalEs: 'Completa 3 lecturas de frases cotidianas con audio y glosario.',
        thresholdLabelEs: '3 lecturas cortas',
        thresholdTarget: 3,
        actionLabelEs: 'Ir a Diálogos y Frases',
        actionType: 'special',
        targetId: 'phrase',
        preset: {},
      },
      {
        level: 2,
        titleEs: 'Lecturas Cortas y Goethe Lesen',
        goalEs: 'Acumula 6 lecturas comprensivas o simulacros de lectura.',
        thresholdLabelEs: '6 lecturas comprensivas',
        thresholdTarget: 6,
        actionLabelEs: 'Abrir Leselabor IA',
        actionType: 'special',
        targetId: 'reading',
        preset: {},
      },
      {
        level: 3,
        titleEs: 'Libro Corto Serializado (5 episodios)',
        goalEs: 'Lee una serie corta de 5 capítulos con continuidad narrativa.',
        thresholdLabelEs: '5 episodios serializados',
        thresholdTarget: 5,
        actionLabelEs: 'Leer Libro Corto (5 ep.)',
        actionType: 'pyramid_tool',
        targetId: 'serialized_book',
        preset: { bookLength: 'short' },
      },
      {
        level: 4,
        titleEs: 'Libro Largo Serializado (10 episodios)',
        goalEs: 'Supera 10 episodios de lectura extendida sin traducir todo.',
        thresholdLabelEs: '10 episodios serializados',
        thresholdTarget: 10,
        actionLabelEs: 'Leer Libro Largo (10 ep.)',
        actionType: 'pyramid_tool',
        targetId: 'serialized_book',
        preset: { bookLength: 'long' },
      },
      {
        level: 5,
        titleEs: 'Libro Técnico de Especialidad',
        goalEs: 'Completa episodios técnicos especializados según tu rama.',
        thresholdLabelEs: '15 episodios / libro técnico',
        thresholdTarget: 15,
        actionLabelEs: 'Abrir Libro Técnico',
        actionType: 'pyramid_tool',
        targetId: 'serialized_book',
        preset: { bookLength: 'technical' },
      },
    ],
  },
  listening: {
    id: 'listening',
    titleEs: '3. Escucha',
    layerGroup: 'input_core',
    layerLabelEs: 'Comprensión auditiva',
    subtitleEs: 'Retirada progresiva de subtítulos hacia la escucha pura a 1.0x',
    maxLevel: 4,
    steps: [
      {
        level: 1,
        titleEs: 'Contenido + Subtítulos Completos (0.75x)',
        goalEs: 'Alcanza 15 pts de escucha apoyándote en el karaoke alemán.',
        thresholdLabelEs: '15 pts escucha',
        thresholdTarget: 15,
        actionLabelEs: 'Podcast (+ Subtítulos 0.75x)',
        actionType: 'special',
        targetId: 'podcast',
        preset: { subtitleMode: 'full', speed: 0.75 },
      },
      {
        level: 2,
        titleEs: 'Subtítulos Difuminados (Tocar si dudas)',
        goalEs: 'Alcanza 35 pts entrenando el oído antes de mirar el texto.',
        thresholdLabelEs: '35 pts escucha',
        thresholdTarget: 35,
        actionLabelEs: 'Podcast (± Subtítulos Blur)',
        actionType: 'special',
        targetId: 'podcast',
        preset: { subtitleMode: 'blur', speed: 0.85 },
      },
      {
        level: 3,
        titleEs: 'Sin Subtítulos (Comprensión Activa)',
        goalEs: 'Alcanza 60 pts comprendiendo audio directo sin texto en pantalla.',
        thresholdLabelEs: '60 pts escucha',
        thresholdTarget: 60,
        actionLabelEs: 'Podcast (- Subtítulos 1.0x)',
        actionType: 'special',
        targetId: 'podcast',
        preset: { subtitleMode: 'hidden', speed: 1.0 },
      },
      {
        level: 4,
        titleEs: 'Escucha Pura 1.0x y Fahrmodus',
        goalEs: 'Inmersión auditiva manos libres sin apoyo visual.',
        thresholdLabelEs: '90 pts escucha',
        thresholdTarget: 90,
        actionLabelEs: 'Abrir Fahrmodus 1.0x',
        actionType: 'special',
        targetId: 'driving',
        preset: { subtitleMode: 'hidden', speed: 1.0 },
      },
    ],
  },
  writing: {
    id: 'writing',
    titleEs: '4. Escritura',
    layerGroup: 'output_mid',
    layerLabelEs: 'Expresión escrita',
    subtitleEs: 'De la transcripción motora a redacciones largas de 120–200+ palabras',
    maxLevel: 5,
    steps: [
      {
        level: 1,
        titleEs: 'Transcripción (Libreta Física o Activa)',
        goalEs: 'Acumula 15 minutos copiando alemán real para fijar ortografía.',
        thresholdLabelEs: '15 min transcripción',
        thresholdTarget: 15,
        actionLabelEs: 'Abrir Taller Transcripción',
        actionType: 'pyramid_tool',
        targetId: 'transcription',
        preset: {},
      },
      {
        level: 2,
        titleEs: 'Frases Cortas Dirigidas',
        goalEs: 'Suma 15 pts de escritura construyendo oraciones prácticas.',
        thresholdLabelEs: '15 pts escritura',
        thresholdTarget: 15,
        actionLabelEs: 'Practicar Frases Escritas',
        actionType: 'special',
        targetId: 'phrase',
        preset: {},
      },
      {
        level: 3,
        titleEs: 'Transformación Sintáctica (V2 / Nebensatz)',
        goalEs: 'Alcanza 35 pts dominando orden verbal y conectores.',
        thresholdLabelEs: '35 pts escritura',
        thresholdTarget: 35,
        actionLabelEs: 'Abrir Lab Sintaxis',
        actionType: 'special',
        targetId: 'syntax_lab',
        preset: {},
      },
      {
        level: 4,
        titleEs: 'Párrafos, Correos y Casos Reales',
        goalEs: 'Alcanza 60 pts redactando emails formales e informales.',
        thresholdLabelEs: '60 pts escritura',
        thresholdTarget: 60,
        actionLabelEs: 'Simulador Correos DTZ',
        actionType: 'special',
        targetId: 'reading',
        preset: { openEmailTab: true },
      },
      {
        level: 5,
        titleEs: 'Textos Largos (120–200+ palabras B1)',
        goalEs: 'Completa al menos 1 ensayo o informe técnico largo evaluado por IA.',
        thresholdLabelEs: '1 ensayo largo B1',
        thresholdTarget: 1,
        actionLabelEs: 'Escribir Ensayo 120–200w',
        actionType: 'pyramid_tool',
        targetId: 'long_essay',
        preset: { initialLevel: 'B1' },
      },
    ],
  },
  speaking: {
    id: 'speaking',
    titleEs: '5. Habla',
    layerGroup: 'output_peak',
    layerLabelEs: 'Cima de la Pirámide',
    subtitleEs: 'Articulación, ritmo guiado, diálogo real y misiones en la vida diaria',
    maxLevel: 4,
    steps: [
      {
        level: 1,
        titleEs: 'Lectura en Voz Alta (Read-Aloud STT)',
        goalEs: 'Completa 3 sesiones leyendo alemán en voz alta para soltar la boca.',
        thresholdLabelEs: '3 sesiones voz alta',
        thresholdTarget: 3,
        actionLabelEs: 'Iniciar Lectura en Voz Alta',
        actionType: 'pyramid_tool',
        targetId: 'read_aloud',
        preset: {},
      },
      {
        level: 2,
        titleEs: 'Shadowing / Repetición en Eco',
        goalEs: 'Completa 3 sesiones imitando entonación y ritmo natural en alemán.',
        thresholdLabelEs: '3 sesiones Shadowing',
        thresholdTarget: 3,
        actionLabelEs: 'Abrir Shadowing Trainer',
        actionType: 'pyramid_tool',
        targetId: 'shadowing',
        preset: {},
      },
      {
        level: 3,
        titleEs: 'Interacción Guiada (Tándem y Llamada)',
        goalEs: 'Alcanza 30 pts en conversaciones guiadas y llamadas IA.',
        thresholdLabelEs: '30 pts habla / 3 diálogos',
        thresholdTarget: 3,
        actionLabelEs: 'Abrir Roleplay / Tándem',
        actionType: 'special',
        targetId: 'roleplay',
        preset: {},
      },
      {
        level: 4,
        titleEs: 'Inmersión en la Vida Real (Misiones)',
        goalEs: 'Completa 1 misión en la vida real y evalúa tu soltura.',
        thresholdLabelEs: '1 misión real completada',
        thresholdTarget: 1,
        actionLabelEs: 'Ver Misiones Reales',
        actionType: 'pyramid_tool',
        targetId: 'real_missions',
        preset: {},
      },
    ],
  },
});

export const PYRAMID_DIAGNOSTIC_STEPS = Object.freeze([
  {
    skillId: 'vocabulary',
    stepIndex: 1,
    titleEs: 'Vocabulario Activo',
    questionEs: '¿Cuántas palabras y expresiones en alemán reconoces hoy con seguridad?',
    options: [
      {
        id: 'voc_1',
        labelEs: 'Menos de 400 palabras básicas',
        descriptionEs: 'Empezaremos consolidando las primeras 1,000 palabras más importantes.',
        recommendedLevel: 1,
      },
      {
        id: 'voc_2',
        labelEs: 'Entre 400 y 1,200 palabras cotidianas',
        descriptionEs: 'Pasamos directo al Escalón 2: expansión A2–B1.',
        recommendedLevel: 2,
      },
      {
        id: 'voc_3',
        labelEs: 'Ya domino lo cotidiano, necesito mi especialidad técnica',
        descriptionEs: 'Activamos el Escalón 3 enfocado en tu área profesional.',
        recommendedLevel: 3,
      },
    ],
  },
  {
    skillId: 'reading',
    stepIndex: 2,
    titleEs: 'Lectura Comprensiva',
    questionEs: '¿Qué tipo de textos en alemán entiendes sin traducir cada palabra?',
    options: [
      {
        id: 'read_1',
        labelEs: 'Frases sueltas, carteles y saludos',
        descriptionEs: 'Escalón 1: diálogos breves con traducción de apoyo.',
        recommendedLevel: 1,
      },
      {
        id: 'read_2',
        labelEs: 'Mensajes cortos, emails simples y avisos',
        descriptionEs: 'Escalón 2: lecturas cortas graduadas y Leselabor.',
        recommendedLevel: 2,
      },
      {
        id: 'read_3',
        labelEs: 'Historias de varios párrafos con contexto',
        descriptionEs: 'Escalón 3: libro corto serializado de 5 episodios.',
        recommendedLevel: 3,
      },
      {
        id: 'read_4',
        labelEs: 'Textos extensos o manuales técnicos',
        descriptionEs: 'Escalón 4: libros largos y lectura profesional.',
        recommendedLevel: 4,
      },
    ],
  },
  {
    skillId: 'listening',
    stepIndex: 3,
    titleEs: 'Escucha Real',
    questionEs: '¿Cómo te sientes escuchando alemán hablado a velocidad normal?',
    options: [
      {
        id: 'list_1',
        labelEs: 'Necesito subtítulos y velocidad lenta (0.75x)',
        descriptionEs: 'Escalón 1: voz natural en alemán + texto sincronizado visible.',
        recommendedLevel: 1,
      },
      {
        id: 'list_2',
        labelEs: 'Entiendo la idea si solo miro subtítulos en dudas',
        descriptionEs: 'Escalón 2: subtítulos difuminados con toque para revelar.',
        recommendedLevel: 2,
      },
      {
        id: 'list_3',
        labelEs: 'Capto audios cotidianos sin leer en pantalla',
        descriptionEs: 'Escalón 3: comprensión sin subtítulos.',
        recommendedLevel: 3,
      },
      {
        id: 'list_4',
        labelEs: 'Listo para escucha pura a 1.0x / Fahrmodus',
        descriptionEs: 'Escalón 4: inmersión continua sin texto.',
        recommendedLevel: 4,
      },
    ],
  },
  {
    skillId: 'writing',
    stepIndex: 4,
    titleEs: 'Escritura Activa',
    questionEs: '¿Cuál es tu punto de partida escribiendo en alemán?',
    options: [
      {
        id: 'writ_1',
        labelEs: 'Me cuesta la ortografía, mayúsculas y signos (ß, ä, ö, ü)',
        descriptionEs: 'Escalón 1: transcripción guiada física o en pantalla.',
        recommendedLevel: 1,
      },
      {
        id: 'writ_2',
        labelEs: 'Escribo frases cortas con algunas dudas de orden',
        descriptionEs: 'Escalón 2: frases dirigidas y patrones básicos.',
        recommendedLevel: 2,
      },
      {
        id: 'writ_3',
        labelEs: 'Conecto oraciones pero dudo en Nebensatz o casos',
        descriptionEs: 'Escalón 3: laboratorio de transformación sintáctica.',
        recommendedLevel: 3,
      },
      {
        id: 'writ_4',
        labelEs: 'Ya redacto correos breves y quiero textos largos B1',
        descriptionEs: 'Escalón 4: redacción formal e informes extensos.',
        recommendedLevel: 4,
      },
    ],
  },
  {
    skillId: 'speaking',
    stepIndex: 5,
    titleEs: 'Habla y Pronunciación',
    questionEs: '¿Qué nivel de soltura tienes al hablar alemán en voz alta?',
    options: [
      {
        id: 'spk_1',
        labelEs: 'Me trabo al pronunciar o apenas hablo aún',
        descriptionEs: 'Escalón 1: lectura en voz alta sin presión conversacional.',
        recommendedLevel: 1,
      },
      {
        id: 'spk_2',
        labelEs: 'Leo bien pero necesito ritmo y entonación natural',
        descriptionEs: 'Escalón 2: repetición en eco sobre voz natural en alemán.',
        recommendedLevel: 2,
      },
      {
        id: 'spk_3',
        labelEs: 'Puedo responder frases y quiero practicar diálogos',
        descriptionEs: 'Escalón 3: Roleplay Tándem y llamada simulada con IA.',
        recommendedLevel: 3,
      },
      {
        id: 'spk_4',
        labelEs: 'Ya converso y quiero retos en la calle / trabajo',
        descriptionEs: 'Escalón 4: misiones de inmersión en la vida real.',
        recommendedLevel: 4,
      },
    ],
  },
]);

export const safePyramidCardId = (str) => {
  if (!str) return '';
  try {
    return btoa(encodeURIComponent(String(str)))
      .replace(/[/+=]/g, '_')
      .substring(0, 150);
  } catch {
    return '';
  }
};

const clampInt = (value, min, max, fallback) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
};

const clampMetricNumber = (value, max) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, Math.round(num * 100) / 100);
};

const sanitizeStringArray = (raw, maxLen) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 64);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxLen) break;
  }
  return out;
};

export const normalizeLearningMethod = (raw) =>
  raw === 'skill_pyramid' ? 'skill_pyramid' : DEFAULT_LEARNING_METHOD;

export const normalizeSkillPyramidState = (raw = null) => {
  const src = raw && typeof raw === 'object' ? raw : {};
  const srcLevels = src.levels && typeof src.levels === 'object' ? src.levels : {};

  const levels = {};
  for (const skillId of SKILL_IDS) {
    levels[skillId] = clampInt(
      srcLevels[skillId],
      1,
      SKILL_MAX_LEVELS[skillId],
      DEFAULT_SKILL_PYRAMID_STATE.levels[skillId]
    );
  }

  const technicalSpecialty = TECHNICAL_SPECIALTY_SET.has(src.technicalSpecialty)
    ? src.technicalSpecialty
    : DEFAULT_SKILL_PYRAMID_STATE.technicalSpecialty;

  return {
    levels,
    technicalSpecialty,
    diagnosticCompleted: Boolean(src.diagnosticCompleted),
    diagnosticSkipped: Boolean(src.diagnosticSkipped),
    manualValidations: sanitizeStringArray(src.manualValidations, 25),
    completedMissions: sanitizeStringArray(src.completedMissions, 50),
    transcriptionMinutes: clampMetricNumber(src.transcriptionMinutes, 100000),
    shadowingSessions: clampMetricNumber(src.shadowingSessions, 100000),
    serializedEpisodesRead: clampMetricNumber(src.serializedEpisodesRead, 10000),
    longEssaysCompleted: clampMetricNumber(src.longEssaysCompleted, 10000),
    readAloudSessions: clampMetricNumber(src.readAloudSessions, 100000),
    updatedAt: Number.isFinite(Number(src.updatedAt)) && Number(src.updatedAt) >= 0 ? Math.trunc(Number(src.updatedAt)) : 0,
  };
};

export const serializeSkillPyramidState = (state) =>
  JSON.stringify(normalizeSkillPyramidState(state));

export const parseSkillPyramidState = (raw) => {
  if (!raw) return null;
  if (typeof raw === 'object') return normalizeSkillPyramidState(raw);
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizeSkillPyramidState(parsed);
  } catch {
    return null;
  }
};

export const classifyWordVocabularyTier = (word, chapterId, specialtyId = 'elektro_solar') => {
  const numChapterId = Number(chapterId);
  const specChapterOwner = ALL_TECHNICAL_CHAPTER_IDS.get(numChapterId);

  if (specChapterOwner) {
    const activeSpecId = TECHNICAL_SPECIALTY_SET.has(specialtyId) ? specialtyId : 'elektro_solar';
    return {
      tier: 3,
      isSpecialtyMatch: specChapterOwner === activeSpecId,
      specialtyId: specChapterOwner,
      badgeLabel:
        specChapterOwner === activeSpecId
          ? `Escalón 3 · ${getTechnicalSpecialtyById(specChapterOwner).shortLabel}`
          : 'Escalón 3 · Técnica',
    };
  }

  const levelNorm = String(word?.level || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

  const isTier1Level =
    levelNorm === '' ||
    levelNorm === 'A1' ||
    levelNorm === 'A1-A2' ||
    levelNorm === 'A1–A2' ||
    levelNorm === 'A1-B1' ||
    levelNorm === 'A1–B1';

  if (isTier1Level) {
    return {
      tier: 1,
      isSpecialtyMatch: false,
      specialtyId: null,
      badgeLabel: 'Escalón 1 · Bloque 1',
    };
  }

  return {
    tier: 2,
    isSpecialtyMatch: false,
    specialtyId: null,
    badgeLabel: 'Escalón 2 · Bloque 2',
  };
};

export const computeVocabularyTierStats = (
  chaptersList = [],
  studiedCardIds = [],
  specialtyId = 'elektro_solar'
) => {
  const studiedSet = studiedCardIds instanceof Set ? studiedCardIds : new Set(studiedCardIds || []);
  const tier1Ids = new Set();
  const tier2Ids = new Set();
  const tier3SpecialtyIds = new Set();

  for (const ch of Array.isArray(chaptersList) ? chaptersList : []) {
    const chId = Number(ch?.id);
    for (const w of Array.isArray(ch?.words) ? ch.words : []) {
      const id = safePyramidCardId(w?.de);
      if (!id) continue;
      const cls = classifyWordVocabularyTier(w, chId, specialtyId);
      if (cls.tier === 1) {
        tier1Ids.add(id);
      } else if (cls.tier === 2) {
        tier2Ids.add(id);
      } else if (cls.tier === 3 && cls.isSpecialtyMatch) {
        tier3SpecialtyIds.add(id);
      }
    }
  }

  let tier1Studied = 0;
  for (const id of tier1Ids) {
    if (studiedSet.has(id)) tier1Studied += 1;
  }
  let tier2Studied = 0;
  for (const id of tier2Ids) {
    if (studiedSet.has(id)) tier2Studied += 1;
  }
  let tier3SpecialtyStudied = 0;
  for (const id of tier3SpecialtyIds) {
    if (studiedSet.has(id)) tier3SpecialtyStudied += 1;
  }

  return {
    tier1Total: tier1Ids.size,
    tier1Studied,
    tier2Total: tier2Ids.size,
    tier2Studied,
    tier3SpecialtyTotal: tier3SpecialtyIds.size,
    tier3SpecialtyStudied,
    totalStudiedCount: studiedSet.size,
  };
};

const getObservedStepMetric = ({
  skillId,
  stepLevel,
  vocabStats,
  skillPoints,
  completedReadingCount,
  pyramidState,
}) => {
  const getPts = (val) => (typeof val === 'object' && val !== null ? Number(val.points || 0) : Number(val || 0));
  const listeningPts = getPts(skillPoints?.listening);
  const writingPts = getPts(skillPoints?.writing);
  const speakingPts = getPts(skillPoints?.speaking);
  const readingPts = getPts(skillPoints?.reading);
  const shortReadingsCount = Math.max(Math.floor(readingPts / 5), completedReadingCount);
  const speakingSessions = Math.floor(speakingPts / 10);

  if (skillId === 'vocabulary') {
    if (stepLevel === 1) return { current: vocabStats.tier1Studied, target: 400, unit: 'tarjetas' };
    if (stepLevel === 2) return { current: vocabStats.totalStudiedCount, target: 850, unit: 'tarjetas' };
    const specTarget = Math.max(30, Math.round((vocabStats.tier3SpecialtyTotal || 60) * 0.6));
    return { current: vocabStats.tier3SpecialtyStudied, target: specTarget, unit: 'técnicas' };
  }
  if (skillId === 'reading') {
    if (stepLevel === 1) return { current: shortReadingsCount, target: 3, unit: 'lecturas' };
    if (stepLevel === 2) return { current: shortReadingsCount, target: 6, unit: 'lecturas' };
    if (stepLevel === 3) return { current: pyramidState.serializedEpisodesRead, target: 5, unit: 'episodios' };
    if (stepLevel === 4) return { current: pyramidState.serializedEpisodesRead, target: 10, unit: 'episodios' };
    return { current: pyramidState.serializedEpisodesRead, target: 15, unit: 'episodios' };
  }
  if (skillId === 'listening') {
    if (stepLevel === 1) return { current: listeningPts, target: 15, unit: 'pts' };
    if (stepLevel === 2) return { current: listeningPts, target: 35, unit: 'pts' };
    if (stepLevel === 3) return { current: listeningPts, target: 60, unit: 'pts' };
    return { current: listeningPts, target: 90, unit: 'pts' };
  }
  if (skillId === 'writing') {
    if (stepLevel === 1) return { current: pyramidState.transcriptionMinutes, target: 15, unit: 'min' };
    if (stepLevel === 2) return { current: writingPts, target: 15, unit: 'pts' };
    if (stepLevel === 3) return { current: writingPts, target: 35, unit: 'pts' };
    if (stepLevel === 4) return { current: writingPts, target: 60, unit: 'pts' };
    return { current: pyramidState.longEssaysCompleted, target: 1, unit: 'ensayos' };
  }
  // speaking
  if (stepLevel === 1) return { current: pyramidState.readAloudSessions, target: 3, unit: 'sesiones' };
  if (stepLevel === 2) return { current: pyramidState.shadowingSessions, target: 3, unit: 'sesiones' };
  if (stepLevel === 3) return { current: speakingSessions, target: 3, unit: 'sesiones' };
  return { current: pyramidState.completedMissions.length, target: 1, unit: 'misiones' };
};

export const computePyramidMetrics = ({
  pyramidState = null,
  studiedCardIds = [],
  chapters = [],
  srsStats = {},
  skillPoints = {},
  completedModuleIds = [],
} = {}) => {
  const normalizedState = normalizeSkillPyramidState(pyramidState);
  const manualSet = new Set(normalizedState.manualValidations);
  const vocabStats = computeVocabularyTierStats(
    chapters,
    studiedCardIds,
    normalizedState.technicalSpecialty
  );

  const completedReadingCount = Array.isArray(completedModuleIds)
    ? completedModuleIds.filter((id) => String(id).includes('reading') || String(id).includes('lesen')).length
    : 0;

  const effectiveLevels = {};
  const skills = {};
  let completedStepsTotal = 0;
  let totalStepsCount = 0;

  for (const skillId of SKILL_IDS) {
    const catalog = SKILL_PYRAMID_CATALOG[skillId];
    totalStepsCount += catalog.maxLevel;
    const baseLevel = normalizedState.levels[skillId] || 1;

    // Evaluar promoción secuencial objetiva + validaciones manuales sin bajar nivel manual
    let computedLevel = baseLevel;
    const stepSummaries = catalog.steps.map((step) => {
      const metric = getObservedStepMetric({
        skillId,
        stepLevel: step.level,
        vocabStats,
        skillPoints,
        completedReadingCount,
        pyramidState: normalizedState,
      });
      const isManuallyValidated = manualSet.has(`${skillId}:${step.level}`);
      const isObjectiveComplete = metric.target > 0 ? metric.current >= metric.target : false;
      const pct = metric.target > 0
        ? Math.min(100, Math.round((metric.current / metric.target) * 100))
        : 0;

      return {
        ...step,
        currentValue: metric.current,
        targetValue: metric.target,
        unit: metric.unit,
        progressPct: isManuallyValidated || isObjectiveComplete ? 100 : pct,
        isManuallyValidated,
        isObjectiveComplete,
      };
    });

    for (let lvl = 1; lvl < catalog.maxLevel; lvl += 1) {
      const stepInfo = stepSummaries[lvl - 1];
      if (computedLevel === lvl && (stepInfo.isObjectiveComplete || stepInfo.isManuallyValidated)) {
        computedLevel = lvl + 1;
      }
    }

    effectiveLevels[skillId] = computedLevel;
    const currentStep = stepSummaries[computedLevel - 1] || stepSummaries[0];
    const completedForSkill = stepSummaries.filter(
      (s) => s.level < computedLevel || (s.level === catalog.maxLevel && (s.isObjectiveComplete || s.isManuallyValidated))
    ).length;
    completedStepsTotal += completedForSkill;

    skills[skillId] = {
      ...catalog,
      currentLevel: computedLevel,
      currentStep,
      steps: stepSummaries,
      completedSteps: completedForSkill,
      isMastered:
        computedLevel >= catalog.maxLevel &&
        (currentStep.isObjectiveComplete || currentStep.isManuallyValidated),
    };
  }

  const overallProgressPct =
    totalStepsCount > 0 ? Math.min(100, Math.round((completedStepsTotal / totalStepsCount) * 100)) : 0;

  return {
    normalizedState,
    effectiveLevels,
    vocabularyTiers: vocabStats,
    srsDueCount: Number(srsStats?.dueNow ?? srsStats?.dueCount ?? 0),
    skills,
    completedStepsTotal,
    totalStepsCount,
    overallProgressPct,
  };
};

export const validateAndAdvanceSkillStep = (pyramidState, skillId, stepLevel = null) => {
  const normalized = normalizeSkillPyramidState(pyramidState);
  if (!SKILL_IDS.includes(skillId)) return normalized;

  const maxLevel = SKILL_MAX_LEVELS[skillId];
  const currentLevel = normalized.levels[skillId] || 1;
  const targetStep = clampInt(stepLevel ?? currentLevel, 1, maxLevel, currentLevel);

  const marker = `${skillId}:${targetStep}`;
  const manualValidations = normalized.manualValidations.includes(marker)
    ? normalized.manualValidations
    : [...normalized.manualValidations, marker].slice(-25);

  const nextLevel = targetStep < maxLevel ? Math.max(currentLevel, targetStep + 1) : maxLevel;

  return normalizeSkillPyramidState({
    ...normalized,
    levels: {
      ...normalized.levels,
      [skillId]: nextLevel,
    },
    manualValidations,
    updatedAt: Date.now(),
  });
};

export const evaluatePyramidDiagnostic = (answers = {}, previousState = null) => {
  const base = normalizeSkillPyramidState(previousState);
  const nextLevels = { ...base.levels };

  for (const step of PYRAMID_DIAGNOSTIC_STEPS) {
    const rawAns = answers?.[step.skillId];
    let resolved = 1;
    if (typeof rawAns === 'number') {
      resolved = rawAns;
    } else if (typeof rawAns === 'string') {
      const opt = step.options.find((o) => o.id === rawAns);
      resolved = opt ? opt.recommendedLevel : 1;
    } else if (rawAns && typeof rawAns === 'object' && typeof rawAns.recommendedLevel === 'number') {
      resolved = rawAns.recommendedLevel;
    }
    nextLevels[step.skillId] = clampInt(resolved, 1, SKILL_MAX_LEVELS[step.skillId], 1);
  }

  return normalizeSkillPyramidState({
    ...base,
    levels: nextLevels,
    technicalSpecialty: TECHNICAL_SPECIALTY_SET.has(answers?.technicalSpecialty)
      ? answers.technicalSpecialty
      : base.technicalSpecialty,
    diagnosticCompleted: true,
    diagnosticSkipped: false,
    updatedAt: Date.now(),
  });
};

const GRAMMAR_BRIDGE_RULES = Object.freeze({
  word_order: {
    category: 'word_order',
    labelEs: 'Orden de Palabras (V2 / Nebensatz)',
    badgeEs: 'PincerSwitch & Sintaxis',
    actionType: 'special',
    targetId: 'syntax_lab',
    secondaryActionType: 'studyPlan',
    secondaryTargetId: 'sp_4',
    actionLabelEs: 'Entrenar Sintaxis V2',
    explanationEs: 'Detectamos dudas recurrentes en la posición del verbo. Refuerza la estructura de pinza verbal.',
  },
  preposition: {
    category: 'preposition',
    labelEs: 'Verbos y Preposiciones Regidas',
    badgeEs: 'Lab Preposiciones',
    actionType: 'special',
    targetId: 'verb_prep_lab',
    secondaryActionType: 'studyPlan',
    secondaryTargetId: 'sp_a2_1',
    actionLabelEs: 'Practicar Verbo + Preposición',
    explanationEs: 'Tu repaso inteligente acumula fallos en preposiciones fijas (warten auf, denken an...). Practícalas en contexto.',
  },
  article: {
    category: 'article',
    labelEs: 'Género y Artículos (der / die / das)',
    badgeEs: 'Clase Magistral 2',
    actionType: 'studyPlan',
    targetId: 'sp_2',
    actionLabelEs: 'Repasar Artículos',
    explanationEs: 'Refuerza los patrones de género nominal antes de que se fijen en tu producción libre.',
  },
  case_error: {
    category: 'case_error',
    labelEs: 'Casos Gramaticales (Akkusativ / Dativ)',
    badgeEs: 'Clase Magistral 3',
    actionType: 'studyPlan',
    targetId: 'sp_3',
    actionLabelEs: 'Repasar Akkusativ y Dativ',
    explanationEs: 'Un repaso breve de pronombres y casos desbloqueará mayor precisión al escribir y hablar.',
  },
  modal_verb: {
    category: 'modal_verb',
    labelEs: 'Verbos Modales y Präteritum',
    badgeEs: 'Puente A2 · Modales',
    actionType: 'studyPlan',
    targetId: 'sp_a2_3',
    actionLabelEs: 'Repasar Modales',
    explanationEs: 'Consolida müssen, können, wollen y sus formas pasadas para citas y trabajo.',
  },
  passive_voice: {
    category: 'passive_voice',
    labelEs: 'Voz Pasiva Técnica y Procesos (Passiv)',
    badgeEs: 'Clase B1 · Pasiva',
    actionType: 'studyPlan',
    targetId: 'sp_13',
    actionLabelEs: 'Repasar Voz Pasiva',
    explanationEs: 'Clave para explicar instalaciones, procesos técnicos y textos largos B1.',
  },
});

export const computeGrammarBridgeRecommendations = (srsErrorSummary = null) => {
  const counts =
    srsErrorSummary?.countsByCategory && typeof srsErrorSummary.countsByCategory === 'object'
      ? srsErrorSummary.countsByCategory
      : srsErrorSummary && typeof srsErrorSummary === 'object'
        ? srsErrorSummary
        : {};

  const recommendations = [];
  for (const [category, rule] of Object.entries(GRAMMAR_BRIDGE_RULES)) {
    const errorCount = Math.max(0, Math.trunc(Number(counts[category]) || 0));
    if (errorCount > 0) {
      recommendations.push({
        ...rule,
        errorCount,
      });
    }
  }

  recommendations.sort((a, b) => b.errorCount - a.errorCount);

  return {
    hasActiveAlerts: recommendations.length > 0,
    totalTrackedErrors: recommendations.reduce((sum, r) => sum + r.errorCount, 0),
    recommendations: recommendations.slice(0, 3),
    statusMessageEs:
      recommendations.length > 0
        ? 'Tu repaso inteligente detectó patrones gramaticales para reforzar de forma puntual sin estudiar teoría innecesaria.'
        : 'Sin puntos ciegos gramaticales activos. Mantén tu ritmo diario de comprensión y expresión.',
  };
};
