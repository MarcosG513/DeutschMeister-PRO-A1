export const TELEMETRY_VERSION_CURRENT = 2;
export const SKILL_KEYS = ['speaking', 'listening', 'writing', 'reading'];

export const SKILL_VOLUME_TARGETS_BY_LEVEL = {
  A1: 50,
  A2: 80,
  B1: 120,
  DEFAULT: 60,
};

export const DEFAULT_SKILL_TELEMETRY = {
  speaking: { validEvents: 0, accuracySum: 0 },
  listening: { validEvents: 0, accuracySum: 0 },
  writing: { validEvents: 0, accuracySum: 0 },
  reading: { validEvents: 0, accuracySum: 0 },
};

const SKILL_LABELS_ES = {
  speaking: 'Hablar',
  listening: 'Escuchar',
  writing: 'Escribir',
  reading: 'Leer',
};

const SKILL_QUICK_TARGETS = {
  speaking: 'roleplay',
  listening: 'driving',
  writing: 'quiz',
  reading: 'reading',
};

const GOETHE_15_PT_MODULES = new Set(['g_horen', 'g_lesen', 'g_sprechen', 'g_schreiben']);

const FALLBACK_QUIZ_DISTRACTORS = [
  'el horario de la estación central',
  'la factura del suministro eléctrico',
  'el certificado de empadronamiento',
  'la cita con el médico de cabecera',
  'el contrato de alquiler mensual',
  'la herramienta de medición interior',
  'el formulario oficial de solicitud',
  'la confirmación de la entrevista',
];

const clampInt = (val, min, max, fallback = 0) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
};

export function resolveActiveCefrLevel(learningProfile = null) {
  const raw = String(
    learningProfile?.recommendedLevel || learningProfile?.startingLevel || ''
  )
    .trim()
    .toUpperCase();
  if (raw === 'A1' || raw === 'A2' || raw === 'B1') return raw;
  return null;
}

export function getSkillTargetVolume(_skill, activeLevel = null) {
  const levelKey = resolveActiveCefrLevel({ recommendedLevel: activeLevel });
  return levelKey
    ? SKILL_VOLUME_TARGETS_BY_LEVEL[levelKey]
    : SKILL_VOLUME_TARGETS_BY_LEVEL.DEFAULT;
}

export function normalizeSkillTelemetry(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const sk of SKILL_KEYS) {
    const entry = src[sk] && typeof src[sk] === 'object' ? src[sk] : {};
    const validEvents = clampInt(entry.validEvents, 0, 100000, 0);
    const maxAccSum = validEvents * 100;
    const rawAcc = Number(entry.accuracySum);
    const accuracySum = Number.isFinite(rawAcc)
      ? Math.max(0, Math.min(maxAccSum, Math.round(rawAcc)))
      : 0;
    out[sk] = { validEvents, accuracySum };
  }
  return out;
}

export function applySkillEvidence(currentTelemetry, skill, accuracyPct, weight = 1) {
  const normalized = normalizeSkillTelemetry(currentTelemetry);
  if (!SKILL_KEYS.includes(skill)) return normalized;
  const w = clampInt(weight, 1, 5, 1);
  const acc = clampInt(accuracyPct, 0, 100, 0);
  const prev = normalized[skill];
  const nextEvents = Math.min(100000, prev.validEvents + w);
  const deltaEvents = nextEvents - prev.validEvents;
  const nextAccSum = Math.min(nextEvents * 100, prev.accuracySum + Math.round(acc * deltaEvents));
  return {
    ...normalized,
    [skill]: {
      validEvents: nextEvents,
      accuracySum: nextAccSum,
    },
  };
}

export function computeSkillEvidenceScore(entry, targetVolume = SKILL_VOLUME_TARGETS_BY_LEVEL.DEFAULT) {
  const validEvents = clampInt(entry?.validEvents, 0, 100000, 0);
  const rawSum = Number(entry?.accuracySum);
  const accuracySum = Number.isFinite(rawSum)
    ? Math.max(0, Math.min(validEvents * 100, rawSum))
    : 0;
  const safeTarget = Math.max(1, clampInt(targetVolume, 1, 10000, SKILL_VOLUME_TARGETS_BY_LEVEL.DEFAULT));
  const avgAccuracyPct = validEvents > 0 ? clampInt(accuracySum / validEvents, 0, 100, 0) : 0;
  const volumeRatio = validEvents > 0 ? Math.min(1, validEvents / safeTarget) : 0;
  const score = validEvents > 0 ? clampInt(avgAccuracyPct * volumeRatio, 0, 100, 0) : 0;
  return {
    score,
    validEvents,
    targetVolume: safeTarget,
    avgAccuracyPct,
    volumeRatio,
  };
}

export function buildEvidenceSkillProgressSummary(skillTelemetry, learningProfile = null) {
  const normalized = normalizeSkillTelemetry(skillTelemetry);
  const activeLevel = resolveActiveCefrLevel(learningProfile);
  const targetVolume = getSkillTargetVolume(null, activeLevel);

  const summary = {};
  let sumPct = 0;

  for (const sk of SKILL_KEYS) {
    const metrics = computeSkillEvidenceScore(normalized[sk], targetVolume);
    summary[sk] = {
      id: sk,
      label: SKILL_LABELS_ES[sk],
      percent: metrics.score,
      validEvents: metrics.validEvents,
      targetVolume: metrics.targetVolume,
      avgAccuracyPct: metrics.avgAccuracyPct,
      points: metrics.validEvents,
      target: metrics.targetVolume,
      quickTargetView: SKILL_QUICK_TARGETS[sk],
    };
    sumPct += metrics.score;
  }

  return {
    ...summary,
    overallA1Percent: Math.round(sumPct / SKILL_KEYS.length),
    activeLevel: activeLevel || 'A1',
    hasExplicitLevel: Boolean(activeLevel),
    telemetryVersion: TELEMETRY_VERSION_CURRENT,
  };
}

export function compareTelemetryGeneration(aVer = 1, aResetAt = 0, bVer = 1, bResetAt = 0) {
  const av = clampInt(aVer, 1, 100, 1);
  const bv = clampInt(bVer, 1, 100, 1);
  if (av !== bv) return av > bv ? 1 : -1;
  const ar = Math.max(0, Number(aResetAt) || 0);
  const br = Math.max(0, Number(bResetAt) || 0);
  if (ar !== br) return ar > br ? 1 : -1;
  return 0;
}

export function mergeSkillTelemetry(localTel, cloudTel) {
  const a = normalizeSkillTelemetry(localTel);
  const b = normalizeSkillTelemetry(cloudTel);
  const merged = {};
  for (const sk of SKILL_KEYS) {
    if (b[sk].validEvents > a[sk].validEvents) {
      merged[sk] = { ...b[sk] };
    } else if (b[sk].validEvents === a[sk].validEvents && b[sk].accuracySum > a[sk].accuracySum) {
      merged[sk] = { ...b[sk] };
    } else {
      merged[sk] = { ...a[sk] };
    }
  }
  return merged;
}

export function countValidGermanWords(text = '') {
  const matches = String(text || '').match(/[A-Za-zÄÖÜäöüß]{2,}/g) || [];
  return matches.filter((tok) => !/^(.)\1+$/i.test(tok)).length;
}

export function isValidGermanWritingInput(text = '', minWords = 4) {
  return countValidGermanWords(text) >= minWords;
}

export function isValidGermanSpokenInput(text = '', minWords = 3) {
  return countValidGermanWords(text) >= minWords;
}

export function isGoetheScorePassing(moduleId = '', score = 0, maxScore = null) {
  const numScore = Number(score);
  if (!Number.isFinite(numScore) || numScore <= 0) return false;
  const cleanId = String(moduleId || '').trim();
  let resolvedMax = Number(maxScore);
  if (!Number.isFinite(resolvedMax) || resolvedMax <= 0) {
    resolvedMax = GOETHE_15_PT_MODULES.has(cleanId) && numScore <= 15 ? 15 : 100;
  }
  return numScore / resolvedMax >= 0.6;
}

export function isStudyPlanModulePassing({
  visitedSlidesCount = 0,
  totalSlides = 0,
  correctCount = 0,
  totalQuestions = 0,
} = {}) {
  const total = Math.max(0, Number(totalSlides) || 0);
  const visited = Math.max(0, Number(visitedSlidesCount) || 0);
  if (total === 0 || visited / total < 0.7) return false;
  const qTotal = Math.max(0, Number(totalQuestions) || 0);
  const qCorrect = Math.max(0, Number(correctCount) || 0);
  if (qTotal >= 4) return qCorrect >= 3;
  if (qTotal > 0) return qCorrect / qTotal >= 2 / 3;
  return false;
}

const deterministicHash = (seedStr = '') => {
  let h = 2166136261;
  const s = String(seedStr || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const extractPairsFromSlide = (slide) => {
  const pairs = [];
  if (!slide || typeof slide !== 'object') return pairs;
  const pushPair = (de, es) => {
    const cleanDe = String(de || '').replace(/\|/g, '').trim();
    const cleanEs = String(es || '').trim();
    if (cleanDe && cleanEs && cleanDe.toLowerCase() !== cleanEs.toLowerCase()) {
      pairs.push({ de: cleanDe, es: cleanEs });
    }
  };

  if (slide.word?.de && slide.word?.es) pushPair(slide.word.de, slide.word.es);
  if (slide.de && slide.es) pushPair(slide.de, slide.es);
  if (Array.isArray(slide.words)) {
    slide.words.forEach((w) => pushPair(w?.de, w?.es));
  }
  if (Array.isArray(slide.vocabList)) {
    slide.vocabList.forEach((w) => pushPair(w?.de, w?.es));
  }
  if (Array.isArray(slide.examples)) {
    slide.examples.forEach((ex) => pushPair(ex?.de, ex?.es));
  }
  if (Array.isArray(slide.pairs)) {
    slide.pairs.forEach((p) => pushPair(p?.de, p?.es));
  }
  return pairs;
};

export function buildStudyPlanMicroQuiz(presentation, extraVocabPool = []) {
  const slides = Array.isArray(presentation?.slides) ? presentation.slides : [];
  const seenDe = new Set();
  const candidates = [];

  for (const slide of slides) {
    for (const pair of extractPairsFromSlide(slide)) {
      const key = pair.de.toLowerCase();
      if (!seenDe.has(key)) {
        seenDe.add(key);
        candidates.push(pair);
      }
    }
  }

  for (const item of Array.isArray(extraVocabPool) ? extraVocabPool : []) {
    const cleanDe = String(item?.de || '').replace(/\|/g, '').trim();
    const cleanEs = String(item?.es || '').trim();
    const key = cleanDe.toLowerCase();
    if (cleanDe && cleanEs && !seenDe.has(key)) {
      seenDe.add(key);
      candidates.push({ de: cleanDe, es: cleanEs });
      if (candidates.length >= 12) break;
    }
  }

  const questions = [];
  const targetCount = Math.min(4, candidates.length);
  const allMeanings = Array.from(
    new Set([
      ...candidates.map((c) => c.es),
      ...FALLBACK_QUIZ_DISTRACTORS,
    ])
  );

  for (let i = 0; i < targetCount; i += 1) {
    const item = candidates[i];
    const distractors = allMeanings
      .filter((m) => m.toLowerCase() !== item.es.toLowerCase())
      .slice(0, 3);
    if (distractors.length < 3) continue;

    const rawOptions = [item.es, ...distractors];
    const seed = deterministicHash(`${presentation?.id || 'sp'}_${item.de}_${i}`);
    const ordered = rawOptions
      .map((opt, idx) => ({
        opt,
        rank: deterministicHash(`${seed}_${idx}_${opt}`),
      }))
      .sort((a, b) => a.rank - b.rank)
      .map((entry) => entry.opt);

    questions.push({
      id: `${presentation?.id || 'sp'}_mq_${i}`,
      prompt: `¿Qué significa en español «${item.de}»?`,
      options: ordered,
      correctIndex: ordered.indexOf(item.es),
      explanation: `«${item.de}» significa «${item.es}».`,
    });
  }

  return questions;
}
