/**
 * Motor puro de Inmersión Oral Diaria (10 min/día), fluidez local ($0 IA) e Índice de Pensamiento en Alemán.
 * Sin dependencias de React, DOM ni Firebase para ejecutarse tanto en cliente como en `node --test`.
 */

export const DAILY_SPEAKING_GOAL_MINUTES = 10;
export const DAILY_SPEAKING_GOAL_SECONDS = 600;
export const MAX_DAILY_HISTORY_DAYS = 35;

export const DEFAULT_ORAL_IMMERSION_STATE = Object.freeze({
  dailyGoalSeconds: DAILY_SPEAKING_GOAL_SECONDS,
  todayDate: null,
  todaySeconds: 0,
  dailyHistory: {},
  sessionsCompleted: 0,
  lastScenarioId: null,
  updatedAt: 0,
});

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const clampInt = (val, min, max, fallback) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

export function getOralLocalDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function diffCalendarDays(fromDateStr, toDateStr) {
  if (!VALID_DATE_RE.test(String(fromDateStr || '')) || !VALID_DATE_RE.test(String(toDateStr || ''))) {
    return Infinity;
  }
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

function sanitizeDailyHistory(rawHistory = {}) {
  if (!rawHistory || typeof rawHistory !== 'object' || Array.isArray(rawHistory)) {
    return {};
  }
  const entries = [];
  for (const [dateKey, secs] of Object.entries(rawHistory)) {
    if (!VALID_DATE_RE.test(dateKey)) continue;
    const cleanSecs = clampInt(secs, 0, 86400, 0);
    if (cleanSecs > 0) {
      entries.push([dateKey, cleanSecs]);
    }
  }
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const sliced = entries.slice(-MAX_DAILY_HISTORY_DAYS);
  const out = {};
  for (const [k, v] of sliced) {
    out[k] = v;
  }
  return out;
}

export function normalizeOralImmersionState(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const dailyGoalSeconds = clampInt(
    src.dailyGoalSeconds,
    60,
    7200,
    DAILY_SPEAKING_GOAL_SECONDS
  );
  const todayDate =
    typeof src.todayDate === 'string' && VALID_DATE_RE.test(src.todayDate.trim())
      ? src.todayDate.trim()
      : null;

  const dailyHistory = sanitizeDailyHistory(src.dailyHistory);
  let todaySeconds = clampInt(src.todaySeconds, 0, 86400, 0);

  if (todayDate) {
    const historySecs = dailyHistory[todayDate] || 0;
    todaySeconds = Math.max(todaySeconds, historySecs);
    if (todaySeconds > 0) {
      dailyHistory[todayDate] = todaySeconds;
    }
  }

  // Reaplicar cota de 35 días tras asegurar todayDate
  const boundedHistory = sanitizeDailyHistory(dailyHistory);

  const lastScenarioId =
    typeof src.lastScenarioId === 'string' && src.lastScenarioId.trim()
      ? src.lastScenarioId.trim().slice(0, 100)
      : null;

  return {
    dailyGoalSeconds,
    todayDate,
    todaySeconds,
    dailyHistory: boundedHistory,
    sessionsCompleted: clampInt(src.sessionsCompleted, 0, 100000, 0),
    lastScenarioId,
    updatedAt: Math.max(0, Number(src.updatedAt) || 0),
  };
}

export function parseOralImmersionState(rawStr) {
  if (!rawStr || typeof rawStr !== 'string') return null;
  try {
    const parsed = JSON.parse(rawStr);
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeOralImmersionState(parsed);
  } catch {
    return null;
  }
}

export function serializeOralImmersionState(state) {
  return JSON.stringify(normalizeOralImmersionState(state));
}

export function addDailySpeakingSeconds(prevState, deltaSeconds, options = {}) {
  const {
    dateStr = getOralLocalDateString(),
    scenarioId = null,
    countSession = false,
    nowMs = Date.now(),
  } = options;

  const base = normalizeOralImmersionState(prevState || DEFAULT_ORAL_IMMERSION_STATE);
  const validDate = VALID_DATE_RE.test(String(dateStr || ''))
    ? String(dateStr)
    : getOralLocalDateString();
  const safeDelta = clampInt(deltaSeconds, 0, 3600, 0);

  if (safeDelta <= 0 && !countSession) {
    return base;
  }

  const prevDaySecs =
    base.dailyHistory[validDate] ??
    (base.todayDate === validDate ? base.todaySeconds : 0);
  const nextDaySecs = Math.min(86400, prevDaySecs + safeDelta);

  const nextHistory = {
    ...base.dailyHistory,
    ...(nextDaySecs > 0 ? { [validDate]: nextDaySecs } : {}),
  };

  return normalizeOralImmersionState({
    ...base,
    todayDate: validDate,
    todaySeconds: nextDaySecs,
    dailyHistory: nextHistory,
    sessionsCompleted: base.sessionsCompleted + (countSession ? 1 : 0),
    lastScenarioId:
      typeof scenarioId === 'string' && scenarioId.trim()
        ? scenarioId.trim().slice(0, 100)
        : base.lastScenarioId,
    updatedAt: Math.max(base.updatedAt || 0, Number(nowMs) || Date.now()),
  });
}

export function computeDailySpeakingProgress(state, dateStr = getOralLocalDateString()) {
  const normalized = normalizeOralImmersionState(state || DEFAULT_ORAL_IMMERSION_STATE);
  const validDate = VALID_DATE_RE.test(String(dateStr || ''))
    ? String(dateStr)
    : getOralLocalDateString();

  const todaySeconds =
    normalized.dailyHistory[validDate] ??
    (normalized.todayDate === validDate ? normalized.todaySeconds : 0);

  const goalSeconds = normalized.dailyGoalSeconds || DAILY_SPEAKING_GOAL_SECONDS;
  const goalMinutes = Math.max(1, Math.round(goalSeconds / 60));
  const todayMinutes = Number((todaySeconds / 60).toFixed(1));
  const displayMinutes = Math.floor(todaySeconds / 60);

  let displayMinutesLabel = `${displayMinutes} min`;
  if (todaySeconds > 0 && todaySeconds < 60) {
    displayMinutesLabel = `0:${String(todaySeconds).padStart(2, '0')} min`;
  }

  const percent = Math.min(100, Math.round((todaySeconds / goalSeconds) * 100));
  const remainingSeconds = Math.max(0, goalSeconds - todaySeconds);
  const remainingMinutes = Math.ceil(remainingSeconds / 60);
  const goalReached = todaySeconds >= goalSeconds;

  // Racha oral consecutiva con al menos 60 segundos hablados en el día
  let oralStreakDays = 0;
  const qualifiedDates = Object.entries(normalized.dailyHistory)
    .filter(([, secs]) => secs >= 60)
    .map(([d]) => d)
    .sort()
    .reverse();

  if (qualifiedDates.length > 0) {
    const firstDiff = diffCalendarDays(qualifiedDates[0], validDate);
    if (firstDiff === 0 || firstDiff === 1) {
      oralStreakDays = 1;
      for (let i = 1; i < qualifiedDates.length; i++) {
        const stepDiff = diffCalendarDays(qualifiedDates[i], qualifiedDates[i - 1]);
        if (stepDiff === 1) {
          oralStreakDays += 1;
        } else {
          break;
        }
      }
    }
  }

  return {
    todayDate: validDate,
    todaySeconds,
    todayMinutes,
    displayMinutes,
    displayMinutesLabel,
    goalSeconds,
    goalMinutes,
    percent,
    remainingSeconds,
    remainingMinutes,
    goalReached,
    oralStreakDays,
    sessionsCompleted: normalized.sessionsCompleted,
  };
}

export function mergeOralImmersionStates(localState, cloudState) {
  const localNorm = normalizeOralImmersionState(localState || DEFAULT_ORAL_IMMERSION_STATE);
  const cloudNorm = normalizeOralImmersionState(cloudState || DEFAULT_ORAL_IMMERSION_STATE);

  const mergedHistory = { ...localNorm.dailyHistory };
  for (const [dateKey, cloudSecs] of Object.entries(cloudNorm.dailyHistory)) {
    mergedHistory[dateKey] = Math.max(mergedHistory[dateKey] || 0, cloudSecs || 0);
  }

  const cloudWinsMeta = cloudNorm.updatedAt > localNorm.updatedAt;
  const todayDate =
    localNorm.todayDate && cloudNorm.todayDate
      ? localNorm.todayDate >= cloudNorm.todayDate
        ? localNorm.todayDate
        : cloudNorm.todayDate
      : localNorm.todayDate || cloudNorm.todayDate || null;

  const todaySeconds = todayDate
    ? Math.max(
        mergedHistory[todayDate] || 0,
        localNorm.todayDate === todayDate ? localNorm.todaySeconds : 0,
        cloudNorm.todayDate === todayDate ? cloudNorm.todaySeconds : 0
      )
    : 0;

  return normalizeOralImmersionState({
    dailyGoalSeconds: cloudWinsMeta ? cloudNorm.dailyGoalSeconds : localNorm.dailyGoalSeconds,
    todayDate,
    todaySeconds,
    dailyHistory: mergedHistory,
    sessionsCompleted: Math.max(localNorm.sessionsCompleted, cloudNorm.sessionsCompleted),
    lastScenarioId: cloudWinsMeta
      ? cloudNorm.lastScenarioId || localNorm.lastScenarioId
      : localNorm.lastScenarioId || cloudNorm.lastScenarioId,
    updatedAt: Math.max(localNorm.updatedAt, cloudNorm.updatedAt),
  });
}

/**
 * Índice de Pensamiento en Alemán (0–100 %):
 * Se mantiene en 100 % mientras el alumno resuelva la conversación solo en alemán
 * (incluyendo Nivel 1 más lento y Nivel 2 alemán más simple) y se reduce suavemente
 * solo al solicitar pistas explícitas en español (Nivel 3).
 */
export function computeGermanThinkingIndex({ userTurns = 0, spanishHintsUsed = 0 } = {}) {
  const safeTurns = Math.max(0, Number(userTurns) || 0);
  const safeHints = Math.max(0, Number(spanishHintsUsed) || 0);
  if (safeTurns === 0 && safeHints === 0) return 100;
  if (safeHints === 0) return 100;

  const effectiveTurns = Math.max(2, safeTurns);
  const penaltyPerHint = Math.min(20, Math.max(10, Math.round(45 / effectiveTurns)));
  return Math.max(15, Math.min(100, 100 - safeHints * penaltyPerHint));
}

/**
 * Métricas locales de fluidez ($0 tokens IA) calculadas a partir de turnos,
 * palabras por minuto útiles y latencia media de respuesta tras terminar la voz de la IA.
 */
export function computeLocalFluencyMetrics({
  userTurns = 0,
  totalUserWords = 0,
  speakingSeconds = 0,
  responseLatenciesMs = [],
} = {}) {
  const turns = Math.max(0, Math.round(Number(userTurns) || 0));
  const words = Math.max(0, Math.round(Number(totalUserWords) || 0));
  const seconds = Math.max(0, Math.round(Number(speakingSeconds) || 0));
  const latencies = Array.isArray(responseLatenciesMs)
    ? responseLatenciesMs.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 120000)
    : [];

  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((sum, n) => sum + n, 0) / latencies.length)
      : 0;

  // Ventana de producción activa estimada en al menos 20s si hubo turnos para evitar WPM inflado
  const activeMinutes = Math.max(seconds / 60, turns > 0 ? turns * 0.25 : 0);
  const wordsPerMinute = activeMinutes > 0 ? Math.round(words / activeMinutes) : 0;

  if (turns === 0) {
    return {
      fluencyScore: 0,
      wordsPerMinute: 0,
      avgLatencyMs,
      completedTurns: 0,
    };
  }

  const turnsScore = Math.min(35, Math.round((turns / 4) * 35));
  const avgWordsPerTurn = words / turns;
  const densityScore = Math.min(40, Math.round((avgWordsPerTurn / 6) * 40));

  let latencyScore = 20;
  if (latencies.length > 0) {
    if (avgLatencyMs <= 2500) latencyScore = 25;
    else if (avgLatencyMs <= 4500) latencyScore = 20;
    else if (avgLatencyMs <= 7000) latencyScore = 14;
    else latencyScore = 8;
  }

  return {
    fluencyScore: Math.max(10, Math.min(100, turnsScore + densityScore + latencyScore)),
    wordsPerMinute,
    avgLatencyMs,
    completedTurns: turns,
  };
}
