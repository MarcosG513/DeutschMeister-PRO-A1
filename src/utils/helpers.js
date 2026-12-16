import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import localforage from 'localforage';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, appId } from '../config/firebase';
import { clearPresentationPdfCache } from '../services/presentationPdfService';
import {
  DEFAULT_LEARNING_PROFILE,
  normalizeLearningProfile,
  parseLearningProfile,
  serializeLearningProfile,
} from './learningPathEngine';
import {
  DEFAULT_LEARNING_METHOD,
  DEFAULT_SKILL_PYRAMID_STATE,
  normalizeLearningMethod,
  normalizeSkillPyramidState,
  parseSkillPyramidState,
  serializeSkillPyramidState,
} from './skillPyramidEngine';
import {
  DEFAULT_ORAL_IMMERSION_STATE,
  addDailySpeakingSeconds,
  mergeOralImmersionStates,
  normalizeOralImmersionState,
  parseOralImmersionState,
  serializeOralImmersionState,
} from './oralImmersionEngine';
import {
  TELEMETRY_VERSION_CURRENT,
  SKILL_KEYS,
  DEFAULT_SKILL_TELEMETRY,
  normalizeSkillTelemetry,
  applySkillEvidence,
  buildEvidenceSkillProgressSummary,
  compareTelemetryGeneration,
  mergeSkillTelemetry,
  isGoetheScorePassing,
} from './realTelemetryEngine';

export const fetchWithRetry = async (url, options, retries = 5, backoff = 1000) => {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, options);
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return await response.json();
    } catch (e) {
      if (i === retries - 1) throw e;
      await new Promise(res => setTimeout(res, backoff * Math.pow(2, i)));
    }
  }
};

export const base64ToArrayBuffer = (base64) => {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};

export const pcmToWav = (pcmBuffer, sampleRate) => {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset, string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const pcmView = new Int16Array(pcmBuffer);
  let offset = 44;
  for (let i = 0; i < pcmView.length; i++) {
    view.setInt16(offset, pcmView[i], true);
    offset += 2;
  }

  return new Blob([view], { type: 'audio/wav' });
};

export const getSafeId = (str) => btoa(encodeURIComponent(str)).replace(/[/+=]/g, '_');

/**
 * Calcula dinámicamente el total de tarjetas únicas de vocabulario en el catálogo curricular.
 *
 * @param {Array} chaptersList
 * @returns {number}
 */
export const countUniqueVocabularyCards = (chaptersList = []) =>
  new Set(
    (Array.isArray(chaptersList) ? chaptersList : []).flatMap((c) =>
      (c?.words || [])
        .map((w) => (w?.de ? getSafeId(w.de).substring(0, 150) : null))
        .filter(Boolean)
    )
  ).size;

/**
 * Divide un texto (alemán o español) en término principal y subtítulo/código/aclaración entre paréntesis.
 * Soporta saltos de línea explícitos '\n' o sufijos entre paréntesis como '(das Zeichen 201)', '(prioridad del tren)', '(PLZ)'.
 *
 * @param {string} text 
 * @returns {{ main: string, sub: string | null, code: string | null }}
 */
export const splitParentheticalText = (text) => {
  if (!text || typeof text !== 'string') return { main: '', sub: null, code: null };

  if (text.includes('\n')) {
    const [main, ...rest] = text.split('\n');
    const sub = rest.join('\n').trim() || null;
    return { main: main.trim(), sub, code: sub };
  }

  const match = text.match(/^(.*?)\s*(\([^)]+\))$/);
  if (match && match[1].trim() && match[2].trim()) {
    const sub = match[2].trim();
    return { main: match[1].trim(), sub, code: sub };
  }

  return { main: text.trim(), sub: null, code: null };
};

export const splitGermanTitle = splitParentheticalText;

export const compressImageBase64 = (base64Str, maxWidth = 512, quality = 0.6) => {
  return new Promise((resolve) => {
    if (!base64Str || !base64Str.startsWith('data:')) return resolve(base64Str);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(base64Str);
    img.src = base64Str;
  });
};

const PLAYBACK_SPEED_KEY = 'dm_voice_speed';

/**
 * Normaliza la velocidad de reproducción permitida exclusivamente a 0.75x, 0.85x o 1.0x.
 */
export const normalizePlaybackSpeed = (rawSpeed) => {
  const parsed = Number(rawSpeed);
  if (!Number.isFinite(parsed)) return 1.0;
  if (Math.abs(parsed - 0.75) < 0.03) return 0.75;
  if (Math.abs(parsed - 0.85) < 0.03) return 0.85;
  return 1.0;
};

/**
 * Lee la velocidad de pronunciación guardada en localStorage ('dm_voice_speed': 0.75, 0.85 o 1.0).
 */
export const getSavedPlaybackSpeed = () => {
  try {
    if (typeof localStorage === 'undefined') return 1.0;
    const raw = localStorage.getItem(PLAYBACK_SPEED_KEY);
    if (!raw) return 1.0;
    return normalizePlaybackSpeed(raw);
  } catch {
    return 1.0;
  }
};

/**
 * Guarda la velocidad de pronunciación válida (0.75, 0.85 o 1.0) y notifica globalmente vía 'dm-speed-changed'.
 */
export const setSavedPlaybackSpeed = (speed) => {
  const validSpeed = normalizePlaybackSpeed(speed);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PLAYBACK_SPEED_KEY, String(validSpeed));
    }
  } catch {
    // Ignorar error de localStorage
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('dm-speed-changed', { detail: validSpeed }));
    }
  } catch {
    // Ignorar entorno sin EventTarget
  }
  return validSpeed;
};

export const nativeSpeak = async (text, options = {}) => {
  if (!text || typeof text !== 'string') {
    options.onEnd?.();
    return;
  }
  const savedSpeed = normalizePlaybackSpeed(
    options.rate !== undefined ? options.rate : getSavedPlaybackSpeed()
  );
  const langTag = options.lang === 'es' ? 'es-ES' : 'de-DE';
  if (Capacitor.isNativePlatform()) {
    try {
      await TextToSpeech.speak({
        text: text,
        lang: langTag,
        rate: savedSpeed === 0.75 ? 0.75 : savedSpeed === 0.85 ? 0.85 : 0.95,
        pitch: 1.0,
      });
      options.onEnd?.();
    } catch (e) {
      console.error("Error en TTS nativo", e);
      options.onError?.(e);
      options.onEnd?.();
    }
  } else {
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = langTag;
        utterance.rate = savedSpeed === 0.75 ? 0.75 : savedSpeed === 0.85 ? 0.85 : 1.0;
        let settled = false;
        utterance.onend = () => {
          if (settled) return;
          settled = true;
          options.onEnd?.();
        };
        utterance.onerror = (e) => {
          if (settled) return;
          settled = true;
          options.onError?.(e);
          options.onEnd?.();
        };
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        options.onError?.(e);
        options.onEnd?.();
      }
    } else {
      console.error("Web Speech API no está soportada en este navegador.");
      options.onError?.(new Error('SpeechSynthesis not supported'));
      options.onEnd?.();
    }
  }
};

// =========================================================================
// 1. RACHA DIARIA REAL DE ESTUDIO (CALENDAR STREAK - YYYY-MM-DD)
// =========================================================================

export const getLocalDateString = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const DEFAULT_SKILL_POINTS = {
  speaking: 0,
  listening: 0,
  writing: 0,
  reading: 0,
};

const VALID_SKILLS = SKILL_KEYS;
const DAILY_TARGET_DEFAULT = 5;
const DEV_TELEMETRY_PAUSE_KEY = 'dm_dev_telemetry_paused';

const isDevEnv = () => Boolean(import.meta.env && import.meta.env.DEV);

const metricsCache = {
  hydrated: false,
  telemetryVersion: 1,
  telemetryResetAt: 0,
  streak: 0,
  lastStudyDate: null,
  studyDates: new Set(),
  todayActionsDate: null,
  todayActionsCount: 0,
  studiedCards: new Set(),
  masteredCards: new Set(),
  completedModules: new Set(),
  goetheScores: {},
  skillPoints: { ...DEFAULT_SKILL_POINTS },
  skillTelemetry: normalizeSkillTelemetry(DEFAULT_SKILL_TELEMETRY),
  learningProfile: null,
  learningMethod: DEFAULT_LEARNING_METHOD,
  skillPyramidState: null,
  oralImmersionState: null,
};

let hydrationPromise = null;
let localPersistQueue = Promise.resolve();
const pendingLocalKeys = new Set();
let localPersistTimer = null;
let cloudSyncTimer = null;
let cloudSyncQueue = Promise.resolve();

const safeGetLocalStorage = (key) => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
};

const safeSetLocalStorage = (key, value) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignorar fallo de escritura en localStorage
  }
};

const safeRemoveLocalStorage = (key) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignorar fallo al borrar en localStorage
  }
};

export const isTelemetryRecordingPaused = () =>
  isDevEnv() && safeGetLocalStorage(DEV_TELEMETRY_PAUSE_KEY) === '1';

export const setTelemetryRecordingPaused = (paused) => {
  if (!isDevEnv()) return false;
  const next = Boolean(paused);
  if (next) {
    safeSetLocalStorage(DEV_TELEMETRY_PAUSE_KEY, '1');
  } else {
    safeRemoveLocalStorage(DEV_TELEMETRY_PAUSE_KEY);
  }
  dispatchMetricEvent('devTelemetryPauseUpdated', { paused: next });
  return next;
};

export const getTelemetryMetadataSync = () => ({
  telemetryVersion: Number(metricsCache.telemetryVersion) || 1,
  telemetryResetAt: Number(metricsCache.telemetryResetAt) || 0,
  hydrated: metricsCache.hydrated,
  devPaused: isTelemetryRecordingPaused(),
});

const dispatchMetricEvent = (name, detail) => {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(name, { detail }));
    }
  } catch {
    // Ignorar entorno sin window
  }
};

const diffCalendarDays = (fromDateStr, toDateStr) => {
  if (!fromDateStr || !toDateStr) return Infinity;
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return Infinity;
  const prevDate = new Date(y1, m1 - 1, d1);
  const curDate = new Date(y2, m2 - 1, d2);
  return Math.round((curDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
};

const flushLocalPersist = () => {
  if (localPersistTimer) {
    clearTimeout(localPersistTimer);
    localPersistTimer = null;
  }
  if (pendingLocalKeys.size === 0) return localPersistQueue;

  const keysToFlush = Array.from(pendingLocalKeys);
  pendingLocalKeys.clear();

  localPersistQueue = localPersistQueue
    .then(async () => {
      const writes = [];
      if (keysToFlush.includes('dm_user_streak')) {
        writes.push(localforage.setItem('dm_user_streak', metricsCache.streak));
        if (metricsCache.lastStudyDate) {
          writes.push(localforage.setItem('dm_last_study_date', metricsCache.lastStudyDate));
        }
        writes.push(localforage.setItem('dm_study_dates', Array.from(metricsCache.studyDates).slice(-90)));
        writes.push(
          localforage.setItem('dm_today_actions', {
            date: metricsCache.todayActionsDate,
            count: metricsCache.todayActionsCount,
          })
        );
      }
      if (keysToFlush.includes('dm_cards_studied')) {
        writes.push(localforage.setItem('dm_cards_studied', Array.from(metricsCache.studiedCards)));
      }
      if (keysToFlush.includes('dm_cards_mastered')) {
        writes.push(localforage.setItem('dm_cards_mastered', Array.from(metricsCache.masteredCards)));
      }
      if (keysToFlush.includes('dm_completed_modules')) {
        writes.push(localforage.setItem('dm_completed_modules', Array.from(metricsCache.completedModules)));
      }
      if (keysToFlush.includes('dm_goethe_scores')) {
        writes.push(localforage.setItem('dm_goethe_scores', { ...metricsCache.goetheScores }));
      }
      if (keysToFlush.includes('dm_skill_points')) {
        writes.push(localforage.setItem('dm_skill_points', { ...metricsCache.skillPoints }));
      }
      if (keysToFlush.includes('dm_skill_telemetry')) {
        writes.push(
          localforage.setItem(
            'dm_skill_telemetry',
            normalizeSkillTelemetry(metricsCache.skillTelemetry)
          )
        );
      }
      if (keysToFlush.includes('dm_telemetry_meta')) {
        writes.push(localforage.setItem('dm_telemetry_version', metricsCache.telemetryVersion));
        writes.push(localforage.setItem('dm_telemetry_reset_at', metricsCache.telemetryResetAt));
      }
      if (keysToFlush.includes('dm_user_learning_profile') && metricsCache.learningProfile) {
        writes.push(
          localforage.setItem(
            'dm_user_learning_profile',
            normalizeLearningProfile(metricsCache.learningProfile)
          )
        );
      }
      if (keysToFlush.includes('dm_learning_method')) {
        writes.push(
          localforage.setItem(
            'dm_learning_method',
            normalizeLearningMethod(metricsCache.learningMethod)
          )
        );
      }
      if (keysToFlush.includes('dm_skill_pyramid_state') && metricsCache.skillPyramidState) {
        writes.push(
          localforage.setItem(
            'dm_skill_pyramid_state',
            normalizeSkillPyramidState(metricsCache.skillPyramidState)
          )
        );
      }
      if (keysToFlush.includes('dm_oral_immersion_v1') && metricsCache.oralImmersionState) {
        writes.push(
          localforage.setItem(
            'dm_oral_immersion_v1',
            normalizeOralImmersionState(metricsCache.oralImmersionState)
          )
        );
      }
      await Promise.all(writes);
    })
    .catch((err) => {
      console.warn('Error persisting metrics to localforage:', err);
    });

  return localPersistQueue;
};

const scheduleLocalPersist = (keys = []) => {
  for (const k of keys) pendingLocalKeys.add(k);
  if (localPersistTimer) return;
  localPersistTimer = setTimeout(() => {
    localPersistTimer = null;
    flushLocalPersist();
  }, 120);
};

export const isApprovedCloudUser = (uid) => {
  if (!uid || uid === 'offline_user') return false;
  if (auth?.currentUser?.isAnonymous) return false;
  return safeGetLocalStorage(`dm_access_approved_${uid}`) === 'approved';
};

const pushPedagogyProgressToCloud = async (uid) => {
  if (!isApprovedCloudUser(uid) || !db || isTelemetryRecordingPaused()) return;
  try {
    await ensureMetricsHydrated();
    const progressRef = doc(db, 'artifacts', appId, 'users', uid, 'pedagogy', 'progress');
    const payload = {
      telemetryVersion: metricsCache.telemetryVersion || 1,
      telemetryResetAt: Number(metricsCache.telemetryResetAt) || 0,
      studyStreak: metricsCache.streak,
      lastStudyDate: metricsCache.lastStudyDate,
      studyDates: Array.from(metricsCache.studyDates).slice(-90),
      todayActionsDate: metricsCache.todayActionsDate,
      todayActionsCount: metricsCache.todayActionsCount,
      studiedCards: Array.from(metricsCache.studiedCards).slice(-5000),
      masteredCards: Array.from(metricsCache.masteredCards).slice(-5000),
      completedModules: Array.from(metricsCache.completedModules).slice(-500),
      goetheScores: { ...metricsCache.goetheScores },
      skillPoints: { ...metricsCache.skillPoints },
      skillTelemetry: normalizeSkillTelemetry(metricsCache.skillTelemetry),
      learningMethod: normalizeLearningMethod(metricsCache.learningMethod),
      updatedAt: serverTimestamp(),
    };
    if (metricsCache.learningProfile) {
      payload.learningProfile = normalizeLearningProfile(metricsCache.learningProfile);
    }
    if (metricsCache.skillPyramidState) {
      payload.skillPyramidState = normalizeSkillPyramidState(metricsCache.skillPyramidState);
    }
    if (metricsCache.oralImmersionState) {
      payload.oralImmersionState = normalizeOralImmersionState(metricsCache.oralImmersionState);
    }
    try {
      await setDoc(progressRef, payload, { merge: true });
    } catch (writeErr) {
      const codeStr = String(writeErr?.code || '').toLowerCase();
      const msgStr = String(writeErr?.message || '').toLowerCase();
      if (codeStr.includes('permission-denied') || msgStr.includes('permission')) {
        const withoutV2Fields = { ...payload };
        delete withoutV2Fields.telemetryVersion;
        delete withoutV2Fields.telemetryResetAt;
        delete withoutV2Fields.skillTelemetry;
        delete withoutV2Fields.masteredCards;
        try {
          await setDoc(progressRef, withoutV2Fields, { merge: true });
          return;
        } catch (v2Err) {
          const v2Code = String(v2Err?.code || '').toLowerCase();
          const v2Msg = String(v2Err?.message || '').toLowerCase();
          if (!(v2Code.includes('permission-denied') || v2Msg.includes('permission'))) {
            throw v2Err;
          }
        }
        if ('oralImmersionState' in withoutV2Fields) {
          const withoutOralPayload = { ...withoutV2Fields };
          delete withoutOralPayload.oralImmersionState;
          try {
            await setDoc(progressRef, withoutOralPayload, { merge: true });
            return;
          } catch (secondErr) {
            const code2 = String(secondErr?.code || '').toLowerCase();
            const msg2 = String(secondErr?.message || '').toLowerCase();
            if (!(code2.includes('permission-denied') || msg2.includes('permission'))) {
              throw secondErr;
            }
          }
        }
        if ('learningMethod' in withoutV2Fields || 'skillPyramidState' in withoutV2Fields) {
          const legacyPayload = { ...withoutV2Fields };
          delete legacyPayload.oralImmersionState;
          delete legacyPayload.learningMethod;
          delete legacyPayload.skillPyramidState;
          await setDoc(progressRef, legacyPayload, { merge: true });
          return;
        }
      }
      throw writeErr;
    }
  } catch (err) {
    console.warn('[Metrics Sync] Cloud write deferred/skipped:', err?.message || err);
  }
};

export const syncReadleProgressPatch = async (uid, patch = {}) => {
  if (!isApprovedCloudUser(uid) || !db || isTelemetryRecordingPaused()) return;
  if (!patch || typeof patch !== 'object') return;
  const safePatch = {};
  if (Array.isArray(patch.favoriteStories)) {
    safePatch.favoriteStories = patch.favoriteStories.slice(-500);
  }
  if (Array.isArray(patch.learnedStories)) {
    safePatch.learnedStories = patch.learnedStories.slice(-500);
  }
  if (patch.savedStoryWords && typeof patch.savedStoryWords === 'object') {
    const entries = Object.entries(patch.savedStoryWords).slice(-2000);
    safePatch.savedStoryWords = Object.fromEntries(entries);
  }
  if (Object.keys(safePatch).length === 0) return;

  cloudSyncQueue = cloudSyncQueue.then(async () => {
    if (!isApprovedCloudUser(uid) || !db || isTelemetryRecordingPaused()) return;
    try {
      const progressRef = doc(db, 'artifacts', appId, 'users', uid, 'pedagogy', 'progress');
      await setDoc(progressRef, { ...safePatch, updatedAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      console.warn('[Readle] Cloud sync deferred:', err?.message || err);
    }
  });
  return cloudSyncQueue;
};

const scheduleCloudSync = () => {
  if (isTelemetryRecordingPaused()) return;
  const uid = auth?.currentUser?.uid;
  if (!isApprovedCloudUser(uid) || !db) return;
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null;
    if (isTelemetryRecordingPaused()) return;
    const activeUid = auth?.currentUser?.uid;
    if (!isApprovedCloudUser(activeUid)) return;
    cloudSyncQueue = cloudSyncQueue.then(() => pushPedagogyProgressToCloud(activeUid));
  }, 1500);
};

const ensureMetricsHydrated = async () => {
  if (metricsCache.hydrated) return metricsCache;
  if (hydrationPromise) return hydrationPromise;

  hydrationPromise = (async () => {
    try {
      const [
        savedCards,
        savedMasteredCards,
        savedModules,
        savedScores,
        savedStreak,
        savedLastDate,
        savedStudyDates,
        savedTodayActions,
        savedSkillPoints,
        savedSkillTelemetry,
        savedTelemetryVer,
        savedTelemetryResetAt,
        savedLearningProfile,
        savedLearningMethod,
        savedSkillPyramidState,
        savedOralImmersionState,
      ] = await Promise.all([
        localforage.getItem('dm_cards_studied'),
        localforage.getItem('dm_cards_mastered'),
        localforage.getItem('dm_completed_modules'),
        localforage.getItem('dm_goethe_scores'),
        localforage.getItem('dm_user_streak'),
        localforage.getItem('dm_last_study_date'),
        localforage.getItem('dm_study_dates'),
        localforage.getItem('dm_today_actions'),
        localforage.getItem('dm_skill_points'),
        localforage.getItem('dm_skill_telemetry'),
        localforage.getItem('dm_telemetry_version'),
        localforage.getItem('dm_telemetry_reset_at'),
        localforage.getItem('dm_user_learning_profile'),
        localforage.getItem('dm_learning_method'),
        localforage.getItem('dm_skill_pyramid_state'),
        localforage.getItem('dm_oral_immersion_v1'),
      ]);

      const lsTelVer = parseInt(safeGetLocalStorage('dm_telemetry_version') || '0', 10) || 0;
      const lfTelVer = typeof savedTelemetryVer === 'number' ? savedTelemetryVer : 0;
      metricsCache.telemetryVersion = Math.max(1, lsTelVer, lfTelVer);

      const lsResetAt = Number(safeGetLocalStorage('dm_telemetry_reset_at')) || 0;
      const lfResetAt = Number(savedTelemetryResetAt) || 0;
      metricsCache.telemetryResetAt = Math.max(0, lsResetAt, lfResetAt);

      const initialCards = Array.isArray(savedCards) ? savedCards.filter(Boolean) : [];
      metricsCache.studiedCards = new Set(initialCards);

      const initialMastered = Array.isArray(savedMasteredCards) ? savedMasteredCards.filter(Boolean) : [];
      metricsCache.masteredCards = new Set(initialMastered);

      let migratedNow = false;
      if (
        metricsCache.telemetryVersion < TELEMETRY_VERSION_CURRENT &&
        metricsCache.telemetryResetAt === 0 &&
        !safeGetLocalStorage('dm_cards_studied_migrated')
      ) {
        try {
          const rawUnlocked = safeGetLocalStorage('deutschmeister_unlocked');
          if (rawUnlocked) {
            const parsed = JSON.parse(rawUnlocked);
            for (const key of Object.keys(parsed || {})) {
              if (key && !metricsCache.studiedCards.has(key)) {
                metricsCache.studiedCards.add(key);
                migratedNow = true;
              }
            }
          }
        } catch {
          // Ignorar almacenamiento legacy corrupto
        }
        safeSetLocalStorage('dm_cards_studied_migrated', 'true');
      }

      metricsCache.completedModules = new Set(
        Array.isArray(savedModules) ? savedModules.filter(Boolean) : []
      );

      const mergedScores = {};
      try {
        const rawLsScores = safeGetLocalStorage('dm_goethe_scores');
        if (rawLsScores) {
          const parsed = JSON.parse(rawLsScores);
          if (parsed && typeof parsed === 'object') {
            for (const [k, v] of Object.entries(parsed)) {
              if (typeof v === 'number') mergedScores[k] = v;
            }
          }
        }
      } catch {
        // Ignorar JSON inválido en puntuaciones locales
      }
      if (savedScores && typeof savedScores === 'object') {
        for (const [k, v] of Object.entries(savedScores)) {
          if (typeof v === 'number') {
            mergedScores[k] = Math.max(mergedScores[k] || 0, v);
          }
        }
      }
      metricsCache.goetheScores = mergedScores;

      const lsStreak = parseInt(safeGetLocalStorage('dm_study_streak') || '0', 10) || 0;
      const lfStreak = typeof savedStreak === 'number' ? savedStreak : 0;
      const lsLastDate = safeGetLocalStorage('dm_last_study_date');
      const lfLastDate = typeof savedLastDate === 'string' ? savedLastDate : null;

      let chosenLastDate = null;
      let chosenStreak = 0;
      if (lsLastDate && lfLastDate) {
        if (lsLastDate > lfLastDate) {
          chosenLastDate = lsLastDate;
          chosenStreak = lsStreak;
        } else if (lfLastDate > lsLastDate) {
          chosenLastDate = lfLastDate;
          chosenStreak = lfStreak;
        } else {
          chosenLastDate = lsLastDate;
          chosenStreak = Math.max(lsStreak, lfStreak);
        }
      } else {
        chosenLastDate = lsLastDate || lfLastDate || null;
        chosenStreak = Math.max(lsStreak, lfStreak);
      }

      metricsCache.lastStudyDate = chosenLastDate;
      metricsCache.streak = chosenStreak;

      // Hidratar historial de fechas (YYYY-MM-DD) para tira semanal L-D
      const mergedDates = new Set(Array.isArray(savedStudyDates) ? savedStudyDates.filter((d) => typeof d === 'string') : []);
      try {
        const rawLsDates = safeGetLocalStorage('dm_study_dates');
        if (rawLsDates) {
          const parsedDates = JSON.parse(rawLsDates);
          if (Array.isArray(parsedDates)) {
            parsedDates.forEach((d) => typeof d === 'string' && mergedDates.add(d));
          }
        }
      } catch {
        // Ignorar caché corrupta de fechas
      }
      if (chosenLastDate) mergedDates.add(chosenLastDate);
      metricsCache.studyDates = new Set(Array.from(mergedDates).sort().slice(-90));

      // Hidratar acciones reales de hoy
      const todayStr = getLocalDateString();
      let mergedTodayCount = 0;
      try {
        const rawLsToday = safeGetLocalStorage('dm_today_actions');
        if (rawLsToday) {
          const parsedToday = JSON.parse(rawLsToday);
          if (parsedToday?.date === todayStr) mergedTodayCount = Number(parsedToday.count) || 0;
        }
      } catch {
        // Ignorar caché corrupta del contador diario
      }
      if (savedTodayActions?.date === todayStr) {
        mergedTodayCount = Math.max(mergedTodayCount, Number(savedTodayActions.count) || 0);
      }
      metricsCache.todayActionsDate = todayStr;
      metricsCache.todayActionsCount = mergedTodayCount;

      // Hidratar puntos de 4 habilidades
      const mergedSkills = { ...DEFAULT_SKILL_POINTS };
      try {
        const rawLsSkills = safeGetLocalStorage('dm_skill_points');
        if (rawLsSkills) {
          const parsedSkills = JSON.parse(rawLsSkills);
          for (const sk of VALID_SKILLS) {
            if (typeof parsedSkills?.[sk] === 'number') {
              mergedSkills[sk] = Math.max(mergedSkills[sk], parsedSkills[sk]);
            }
          }
        }
      } catch {
        // Ignorar caché corrupta de habilidades
      }
      if (savedSkillPoints && typeof savedSkillPoints === 'object') {
        for (const sk of VALID_SKILLS) {
          if (typeof savedSkillPoints[sk] === 'number') {
            mergedSkills[sk] = Math.max(mergedSkills[sk], savedSkillPoints[sk]);
          }
        }
      }
      metricsCache.skillPoints = mergedSkills;

      let lsSkillTel = null;
      try {
        const rawLsTel = safeGetLocalStorage('dm_skill_telemetry');
        if (rawLsTel) lsSkillTel = JSON.parse(rawLsTel);
      } catch {
        // Ignorar caché corrupta de telemetría v2
      }
      const lfSkillTel =
        savedSkillTelemetry && typeof savedSkillTelemetry === 'object' ? savedSkillTelemetry : null;
      metricsCache.skillTelemetry = mergeSkillTelemetry(lsSkillTel, lfSkillTel);

      // Hidratar learningProfile (LWW entre localStorage y localforage)
      const lsProfile = parseLearningProfile(safeGetLocalStorage('dm_user_learning_profile'));
      const lfProfile =
        savedLearningProfile && typeof savedLearningProfile === 'object'
          ? normalizeLearningProfile(savedLearningProfile)
          : null;
      let resolvedProfile = null;
      if (lsProfile && lfProfile) {
        resolvedProfile = lsProfile.updatedAt >= lfProfile.updatedAt ? lsProfile : lfProfile;
      } else {
        resolvedProfile = lsProfile || lfProfile || null;
      }
      metricsCache.learningProfile = resolvedProfile;
      if (resolvedProfile) {
        safeSetLocalStorage('dm_user_learning_profile', serializeLearningProfile(resolvedProfile));
      }

      // Hidratar learningMethod y skillPyramidState
      const lsMethod = safeGetLocalStorage('dm_learning_method');
      const resolvedMethod =
        lsMethod !== null
          ? normalizeLearningMethod(lsMethod)
          : savedLearningMethod !== null && savedLearningMethod !== undefined
            ? normalizeLearningMethod(savedLearningMethod)
            : DEFAULT_LEARNING_METHOD;
      metricsCache.learningMethod = resolvedMethod;
      if (lsMethod !== null || (savedLearningMethod !== null && savedLearningMethod !== undefined)) {
        safeSetLocalStorage('dm_learning_method', resolvedMethod);
      }

      const lsPyramid = parseSkillPyramidState(safeGetLocalStorage('dm_skill_pyramid_state'));
      const lfPyramid =
        savedSkillPyramidState && typeof savedSkillPyramidState === 'object'
          ? normalizeSkillPyramidState(savedSkillPyramidState)
          : null;
      let resolvedPyramid = null;
      if (lsPyramid && lfPyramid) {
        resolvedPyramid = lsPyramid.updatedAt >= lfPyramid.updatedAt ? lsPyramid : lfPyramid;
      } else {
        resolvedPyramid = lsPyramid || lfPyramid || null;
      }
      metricsCache.skillPyramidState = resolvedPyramid;
      if (resolvedPyramid) {
        safeSetLocalStorage('dm_skill_pyramid_state', serializeSkillPyramidState(resolvedPyramid));
      }

      const lsOral = parseOralImmersionState(safeGetLocalStorage('dm_oral_immersion_v1'));
      const lfOral =
        savedOralImmersionState && typeof savedOralImmersionState === 'object'
          ? normalizeOralImmersionState(savedOralImmersionState)
          : null;
      let resolvedOral = null;
      if (lsOral && lfOral) {
        resolvedOral = mergeOralImmersionStates(lsOral, lfOral);
      } else {
        resolvedOral = lsOral || lfOral || null;
      }
      metricsCache.oralImmersionState = resolvedOral;
      if (resolvedOral) {
        safeSetLocalStorage('dm_oral_immersion_v1', serializeOralImmersionState(resolvedOral));
      }
      safeSetLocalStorage('dm_study_dates', JSON.stringify(Array.from(metricsCache.studyDates)));
      safeSetLocalStorage('dm_today_actions', JSON.stringify({ date: todayStr, count: mergedTodayCount }));
      safeSetLocalStorage('dm_skill_points', JSON.stringify(mergedSkills));
      safeSetLocalStorage('dm_skill_telemetry', JSON.stringify(metricsCache.skillTelemetry));
      safeSetLocalStorage('dm_telemetry_version', String(metricsCache.telemetryVersion));
      safeSetLocalStorage('dm_telemetry_reset_at', String(metricsCache.telemetryResetAt));

      if (chosenLastDate) {
        safeSetLocalStorage('dm_last_study_date', chosenLastDate);
        safeSetLocalStorage('dm_study_streak', String(chosenStreak));
      }
      if (metricsCache.studiedCards.size > 0) {
        safeSetLocalStorage('dm_cards_studied_count', String(metricsCache.studiedCards.size));
      }
      if (metricsCache.masteredCards.size > 0) {
        safeSetLocalStorage('dm_cards_mastered_count', String(metricsCache.masteredCards.size));
      }
      if (metricsCache.completedModules.size > 0) {
        safeSetLocalStorage('dm_completed_modules_count', String(metricsCache.completedModules.size));
      }

      metricsCache.hydrated = true;

      if (migratedNow) {
        scheduleLocalPersist(['dm_cards_studied']);
      }
    } catch (err) {
      console.warn('Error hydrating metrics cache:', err);
      metricsCache.hydrated = true;
    } finally {
      hydrationPromise = null;
    }
    return metricsCache;
  })();

  return hydrationPromise;
};

const applyDailyStudyActivityMutation = () => {
  const todayStr = getLocalDateString();
  const lastDateStr = metricsCache.lastStudyDate;
  let nextStreak = metricsCache.streak || 0;

  if (!lastDateStr) {
    nextStreak = 1;
  } else if (lastDateStr === todayStr) {
    if (nextStreak < 1) nextStreak = 1;
  } else {
    const diffDays = diffCalendarDays(lastDateStr, todayStr);
    nextStreak = diffDays === 1 ? nextStreak + 1 : 1;
  }

  const prevTodayCount = metricsCache.todayActionsDate === todayStr ? metricsCache.todayActionsCount || 0 : 0;
  const nextTodayCount = prevTodayCount + 1;
  metricsCache.todayActionsDate = todayStr;
  metricsCache.todayActionsCount = nextTodayCount;
  metricsCache.studyDates.add(todayStr);
  if (metricsCache.studyDates.size > 90) {
    metricsCache.studyDates = new Set(Array.from(metricsCache.studyDates).sort().slice(-90));
  }

  const changed = nextStreak !== metricsCache.streak || lastDateStr !== todayStr;
  metricsCache.streak = nextStreak;
  metricsCache.lastStudyDate = todayStr;

  safeSetLocalStorage('dm_study_dates', JSON.stringify(Array.from(metricsCache.studyDates)));
  safeSetLocalStorage('dm_today_actions', JSON.stringify({ date: todayStr, count: nextTodayCount }));

  if (changed) {
    safeSetLocalStorage('dm_study_streak', String(nextStreak));
    safeSetLocalStorage('dm_last_study_date', todayStr);
  }
  dispatchMetricEvent('studyActivityUpdated', { streak: nextStreak, todayActions: nextTodayCount });
  return { streak: nextStreak, todayActions: nextTodayCount, changed: true };
};

const applyModuleCompletedMutation = (moduleId) => {
  if (!moduleId || metricsCache.completedModules.has(moduleId)) {
    return { count: metricsCache.completedModules.size, changed: false };
  }
  metricsCache.completedModules.add(moduleId);
  const count = metricsCache.completedModules.size;
  safeSetLocalStorage('dm_completed_modules_count', String(count));
  dispatchMetricEvent('moduleCompletedUpdated', { count, moduleId });
  return { count, changed: true };
};

export const syncPedagogyProgressFromCloud = async (uid) => {
  if (!isApprovedCloudUser(uid) || !db) return;
  try {
    await ensureMetricsHydrated();
    const progressRef = doc(db, 'artifacts', appId, 'users', uid, 'pedagogy', 'progress');
    const snap = await getDoc(progressRef);

    if (!snap.exists()) {
      const hasLocalData =
        metricsCache.telemetryResetAt > 0 ||
        metricsCache.streak > 0 ||
        metricsCache.studiedCards.size > 0 ||
        metricsCache.masteredCards.size > 0 ||
        metricsCache.completedModules.size > 0 ||
        Object.keys(metricsCache.goetheScores).length > 0 ||
        Object.values(metricsCache.skillPoints).some((v) => v > 0) ||
        SKILL_KEYS.some((sk) => (metricsCache.skillTelemetry?.[sk]?.validEvents || 0) > 0) ||
        Boolean(metricsCache.learningProfile) ||
        metricsCache.learningMethod !== DEFAULT_LEARNING_METHOD ||
        Boolean(metricsCache.skillPyramidState) ||
        Boolean(metricsCache.oralImmersionState);
      if (hasLocalData && !isTelemetryRecordingPaused()) {
        cloudSyncQueue = cloudSyncQueue.then(() => pushPedagogyProgressToCloud(uid));
      }
      return;
    }

    const cloud = snap.data() || {};
    const cloudVer = Math.max(1, Number(cloud.telemetryVersion) || 1);
    const cloudResetAt = Math.max(0, Number(cloud.telemetryResetAt) || 0);
    const genCmp = compareTelemetryGeneration(
      cloudVer,
      cloudResetAt,
      metricsCache.telemetryVersion,
      metricsCache.telemetryResetAt
    );

    if (genCmp > 0) {
      // Cloud holds a newer generation (e.g., v2 clean reset): hard-replace local telemetry without union/max
      const cloudCards = Array.isArray(cloud.studiedCards) ? cloud.studiedCards.filter(Boolean) : [];
      const cloudMastered = Array.isArray(cloud.masteredCards) ? cloud.masteredCards.filter(Boolean) : [];
      const cloudModules = Array.isArray(cloud.completedModules)
        ? cloud.completedModules.filter(Boolean)
        : [];
      const cloudScores =
        cloud.goetheScores && typeof cloud.goetheScores === 'object' ? { ...cloud.goetheScores } : {};
      const cloudDates = Array.isArray(cloud.studyDates)
        ? cloud.studyDates.filter((d) => typeof d === 'string').sort().slice(-90)
        : [];
      const todayStr = getLocalDateString();
      const cloudTodayCount =
        cloud.todayActionsDate === todayStr && typeof cloud.todayActionsCount === 'number'
          ? Math.max(0, Math.round(cloud.todayActionsCount))
          : 0;
      const cloudSkills = cloud.skillPoints && typeof cloud.skillPoints === 'object' ? cloud.skillPoints : {};
      const nextSkills = { ...DEFAULT_SKILL_POINTS };
      for (const sk of VALID_SKILLS) {
        if (typeof cloudSkills[sk] === 'number') nextSkills[sk] = cloudSkills[sk];
      }
      const nextSkillTel = normalizeSkillTelemetry(cloud.skillTelemetry);

      metricsCache.telemetryVersion = cloudVer;
      metricsCache.telemetryResetAt = cloudResetAt;
      metricsCache.studiedCards = new Set(cloudCards);
      metricsCache.masteredCards = new Set(cloudMastered);
      metricsCache.completedModules = new Set(cloudModules);
      metricsCache.goetheScores = cloudScores;
      metricsCache.streak = typeof cloud.studyStreak === 'number' ? cloud.studyStreak : 0;
      metricsCache.lastStudyDate = typeof cloud.lastStudyDate === 'string' ? cloud.lastStudyDate : null;
      metricsCache.studyDates = new Set(cloudDates);
      metricsCache.todayActionsDate = todayStr;
      metricsCache.todayActionsCount = cloudTodayCount;
      metricsCache.skillPoints = nextSkills;
      metricsCache.skillTelemetry = nextSkillTel;

      if (cloud.learningProfile && typeof cloud.learningProfile === 'object') {
        const cloudProfileRaw = normalizeLearningProfile(cloud.learningProfile);
        const localProfile = metricsCache.learningProfile
          ? normalizeLearningProfile(metricsCache.learningProfile)
          : null;
        if (!localProfile || cloudProfileRaw.updatedAt > localProfile.updatedAt) {
          metricsCache.learningProfile = cloudProfileRaw;
          safeSetLocalStorage('dm_user_learning_profile', serializeLearningProfile(cloudProfileRaw));
          dispatchMetricEvent('learningProfileUpdated', { learningProfile: { ...cloudProfileRaw } });
        }
      }
      if (cloud.skillPyramidState && typeof cloud.skillPyramidState === 'object') {
        const cloudPyramidRaw = normalizeSkillPyramidState(cloud.skillPyramidState);
        const localPyrUpdated = metricsCache.skillPyramidState?.updatedAt || 0;
        if (localPyrUpdated < cloudResetAt || cloudPyramidRaw.updatedAt >= localPyrUpdated) {
          metricsCache.skillPyramidState = cloudPyramidRaw;
          safeSetLocalStorage('dm_skill_pyramid_state', serializeSkillPyramidState(cloudPyramidRaw));
          dispatchMetricEvent('skillPyramidUpdated', { skillPyramidState: { ...cloudPyramidRaw } });
        }
      }
      if (cloud.oralImmersionState && typeof cloud.oralImmersionState === 'object') {
        const cloudOralRaw = normalizeOralImmersionState(cloud.oralImmersionState);
        const localOralUpdated = metricsCache.oralImmersionState?.updatedAt || 0;
        if (localOralUpdated < cloudResetAt || cloudOralRaw.updatedAt >= localOralUpdated) {
          metricsCache.oralImmersionState = cloudOralRaw;
          safeSetLocalStorage('dm_oral_immersion_v1', serializeOralImmersionState(cloudOralRaw));
          dispatchMetricEvent('oralImmersionUpdated', { oralImmersionState: { ...cloudOralRaw } });
        }
      }

      safeSetLocalStorage('dm_telemetry_version', String(metricsCache.telemetryVersion));
      safeSetLocalStorage('dm_telemetry_reset_at', String(metricsCache.telemetryResetAt));
      safeSetLocalStorage('dm_cards_studied_migrated', 'true');
      safeSetLocalStorage('dm_cards_studied_count', String(metricsCache.studiedCards.size));
      safeSetLocalStorage('dm_cards_mastered_count', String(metricsCache.masteredCards.size));
      safeSetLocalStorage('dm_completed_modules_count', String(metricsCache.completedModules.size));
      safeSetLocalStorage('dm_goethe_scores', JSON.stringify(metricsCache.goetheScores));
      safeSetLocalStorage('dm_study_streak', String(metricsCache.streak));
      if (metricsCache.lastStudyDate) {
        safeSetLocalStorage('dm_last_study_date', metricsCache.lastStudyDate);
      } else {
        safeRemoveLocalStorage('dm_last_study_date');
      }
      safeSetLocalStorage('dm_study_dates', JSON.stringify(cloudDates));
      safeSetLocalStorage('dm_today_actions', JSON.stringify({ date: todayStr, count: cloudTodayCount }));
      safeSetLocalStorage('dm_skill_points', JSON.stringify(nextSkills));
      safeSetLocalStorage('dm_skill_telemetry', JSON.stringify(nextSkillTel));

      scheduleLocalPersist([
        'dm_telemetry_meta',
        'dm_cards_studied',
        'dm_cards_mastered',
        'dm_completed_modules',
        'dm_goethe_scores',
        'dm_user_streak',
        'dm_skill_points',
        'dm_skill_telemetry',
        'dm_user_learning_profile',
        'dm_skill_pyramid_state',
        'dm_oral_immersion_v1',
      ]);

      dispatchMetricEvent('cardStudiedUpdated', { count: metricsCache.studiedCards.size });
      dispatchMetricEvent('cardsMasteredUpdated', { count: metricsCache.masteredCards.size });
      dispatchMetricEvent('moduleCompletedUpdated', { count: metricsCache.completedModules.size });
      dispatchMetricEvent('goetheScoreUpdated', { scores: { ...metricsCache.goetheScores } });
      dispatchMetricEvent('studyActivityUpdated', { streak: metricsCache.streak, todayActions: cloudTodayCount });
      dispatchMetricEvent('skillActivityUpdated', { skillPoints: { ...nextSkills } });
      dispatchMetricEvent('skillProgressUpdated', { telemetryVersion: metricsCache.telemetryVersion });
      return;
    }

    const dirtyLocalKeys = [];
    let cloudNeedsUpdate = genCmp < 0;
    if (cloudVer > metricsCache.telemetryVersion) {
      metricsCache.telemetryVersion = cloudVer;
      safeSetLocalStorage('dm_telemetry_version', String(cloudVer));
      dirtyLocalKeys.push('dm_telemetry_meta');
    }

    // 1. Merge studiedCards (and masteredCards)
    const cloudCards = Array.isArray(cloud.studiedCards) ? cloud.studiedCards.filter(Boolean) : [];
    const cloudCardsSet = new Set(cloudCards);
    let cardsChangedLocally = false;
    for (const id of cloudCardsSet) {
      if (!metricsCache.studiedCards.has(id)) {
        metricsCache.studiedCards.add(id);
        cardsChangedLocally = true;
      }
    }
    if (metricsCache.studiedCards.size > cloudCardsSet.size) {
      cloudNeedsUpdate = true;
    }
    if (cardsChangedLocally) {
      safeSetLocalStorage('dm_cards_studied_count', String(metricsCache.studiedCards.size));
      dirtyLocalKeys.push('dm_cards_studied');
      dispatchMetricEvent('cardStudiedUpdated', { count: metricsCache.studiedCards.size });
    }

    const cloudMastered = Array.isArray(cloud.masteredCards) ? cloud.masteredCards.filter(Boolean) : [];
    const cloudMasteredSet = new Set(cloudMastered);
    let masteredChangedLocally = false;
    for (const id of cloudMasteredSet) {
      if (!metricsCache.masteredCards.has(id)) {
        metricsCache.masteredCards.add(id);
        masteredChangedLocally = true;
      }
    }
    if (metricsCache.masteredCards.size > cloudMasteredSet.size) {
      cloudNeedsUpdate = true;
    }
    if (masteredChangedLocally) {
      safeSetLocalStorage('dm_cards_mastered_count', String(metricsCache.masteredCards.size));
      dirtyLocalKeys.push('dm_cards_mastered');
      dispatchMetricEvent('cardsMasteredUpdated', { count: metricsCache.masteredCards.size });
    }

    // 2. Merge completedModules
    const cloudModules = Array.isArray(cloud.completedModules)
      ? cloud.completedModules.filter(Boolean)
      : [];
    const cloudModulesSet = new Set(cloudModules);
    let modulesChangedLocally = false;
    for (const id of cloudModulesSet) {
      if (!metricsCache.completedModules.has(id)) {
        metricsCache.completedModules.add(id);
        modulesChangedLocally = true;
      }
    }
    if (metricsCache.completedModules.size > cloudModulesSet.size) {
      cloudNeedsUpdate = true;
    }
    if (modulesChangedLocally) {
      safeSetLocalStorage('dm_completed_modules_count', String(metricsCache.completedModules.size));
      dirtyLocalKeys.push('dm_completed_modules');
      dispatchMetricEvent('moduleCompletedUpdated', { count: metricsCache.completedModules.size });
    }

    // 3. Merge Goethe scores (max per module)
    const cloudScores = cloud.goetheScores && typeof cloud.goetheScores === 'object' ? cloud.goetheScores : {};
    let scoresChangedLocally = false;
    for (const [k, v] of Object.entries(cloudScores)) {
      if (typeof v === 'number' && v > (metricsCache.goetheScores[k] || 0)) {
        metricsCache.goetheScores[k] = v;
        safeSetLocalStorage(`dm_goethe_${k}_score`, String(v));
        scoresChangedLocally = true;
      }
    }
    for (const [k, v] of Object.entries(metricsCache.goetheScores)) {
      if (typeof v === 'number' && v > (typeof cloudScores[k] === 'number' ? cloudScores[k] : 0)) {
        cloudNeedsUpdate = true;
      }
    }
    if (scoresChangedLocally) {
      safeSetLocalStorage('dm_goethe_scores', JSON.stringify(metricsCache.goetheScores));
      dirtyLocalKeys.push('dm_goethe_scores');
      dispatchMetricEvent('goetheScoreUpdated', { scores: { ...metricsCache.goetheScores } });
    }

    // 4. Merge streak & lastStudyDate
    const cloudLastDate = typeof cloud.lastStudyDate === 'string' ? cloud.lastStudyDate : null;
    const cloudStreak = typeof cloud.studyStreak === 'number' ? cloud.studyStreak : 0;
    let streakChangedLocally = false;
    if (cloudLastDate && (!metricsCache.lastStudyDate || cloudLastDate > metricsCache.lastStudyDate)) {
      metricsCache.lastStudyDate = cloudLastDate;
      metricsCache.streak = cloudStreak;
      streakChangedLocally = true;
    } else if (
      cloudLastDate &&
      cloudLastDate === metricsCache.lastStudyDate &&
      cloudStreak > metricsCache.streak
    ) {
      metricsCache.streak = cloudStreak;
      streakChangedLocally = true;
    } else if (
      metricsCache.lastStudyDate &&
      (!cloudLastDate ||
        metricsCache.lastStudyDate > cloudLastDate ||
        metricsCache.streak > cloudStreak)
    ) {
      cloudNeedsUpdate = true;
    }
    if (streakChangedLocally) {
      safeSetLocalStorage('dm_study_streak', String(metricsCache.streak));
      if (metricsCache.lastStudyDate) {
        safeSetLocalStorage('dm_last_study_date', metricsCache.lastStudyDate);
      }
      dirtyLocalKeys.push('dm_user_streak');
      dispatchMetricEvent('studyActivityUpdated', { streak: metricsCache.streak });
    }

    // 5. Merge studyDates, todayActions & 4 skills
    const cloudDates = Array.isArray(cloud.studyDates) ? cloud.studyDates.filter((d) => typeof d === 'string') : [];
    let datesChanged = false;
    for (const d of cloudDates) {
      if (!metricsCache.studyDates.has(d)) {
        metricsCache.studyDates.add(d);
        datesChanged = true;
      }
    }
    if (metricsCache.studyDates.size > cloudDates.length) cloudNeedsUpdate = true;
    if (datesChanged) {
      metricsCache.studyDates = new Set(Array.from(metricsCache.studyDates).sort().slice(-90));
      safeSetLocalStorage('dm_study_dates', JSON.stringify(Array.from(metricsCache.studyDates)));
      if (!dirtyLocalKeys.includes('dm_user_streak')) dirtyLocalKeys.push('dm_user_streak');
    }

    const todayStr = getLocalDateString();
    if (cloud.todayActionsDate === todayStr && typeof cloud.todayActionsCount === 'number') {
      if (cloud.todayActionsCount > (metricsCache.todayActionsCount || 0)) {
        metricsCache.todayActionsDate = todayStr;
        metricsCache.todayActionsCount = cloud.todayActionsCount;
        safeSetLocalStorage('dm_today_actions', JSON.stringify({ date: todayStr, count: cloud.todayActionsCount }));
        if (!dirtyLocalKeys.includes('dm_user_streak')) dirtyLocalKeys.push('dm_user_streak');
      } else if ((metricsCache.todayActionsCount || 0) > cloud.todayActionsCount) {
        cloudNeedsUpdate = true;
      }
    }

    const cloudSkills = cloud.skillPoints && typeof cloud.skillPoints === 'object' ? cloud.skillPoints : {};
    let skillsChangedLocally = false;
    for (const sk of VALID_SKILLS) {
      const cVal = typeof cloudSkills[sk] === 'number' ? cloudSkills[sk] : 0;
      const lVal = typeof metricsCache.skillPoints[sk] === 'number' ? metricsCache.skillPoints[sk] : 0;
      if (cVal > lVal) {
        metricsCache.skillPoints[sk] = cVal;
        skillsChangedLocally = true;
      } else if (lVal > cVal) {
        cloudNeedsUpdate = true;
      }
    }
    if (skillsChangedLocally) {
      safeSetLocalStorage('dm_skill_points', JSON.stringify(metricsCache.skillPoints));
      dirtyLocalKeys.push('dm_skill_points');
      dispatchMetricEvent('skillActivityUpdated', { skillPoints: { ...metricsCache.skillPoints } });
    }

    if (cloud.skillTelemetry && typeof cloud.skillTelemetry === 'object') {
      const cloudTelNorm = normalizeSkillTelemetry(cloud.skillTelemetry);
      const mergedTel = mergeSkillTelemetry(metricsCache.skillTelemetry, cloudTelNorm);
      if (JSON.stringify(mergedTel) !== JSON.stringify(metricsCache.skillTelemetry)) {
        metricsCache.skillTelemetry = mergedTel;
        safeSetLocalStorage('dm_skill_telemetry', JSON.stringify(mergedTel));
        dirtyLocalKeys.push('dm_skill_telemetry');
        dispatchMetricEvent('skillProgressUpdated', { skillTelemetry: mergedTel });
      }
      if (JSON.stringify(mergedTel) !== JSON.stringify(cloudTelNorm)) {
        cloudNeedsUpdate = true;
      }
    } else if (SKILL_KEYS.some((sk) => (metricsCache.skillTelemetry?.[sk]?.validEvents || 0) > 0)) {
      cloudNeedsUpdate = true;
    }

    // 6. Merge learningProfile via Last-Write-Wins (updatedAt)
    const cloudProfileRaw =
      cloud.learningProfile && typeof cloud.learningProfile === 'object'
        ? normalizeLearningProfile(cloud.learningProfile)
        : null;
    const localProfile = metricsCache.learningProfile
      ? normalizeLearningProfile(metricsCache.learningProfile)
      : null;

    if (cloudProfileRaw && (!localProfile || cloudProfileRaw.updatedAt > localProfile.updatedAt)) {
      metricsCache.learningProfile = cloudProfileRaw;
      safeSetLocalStorage('dm_user_learning_profile', serializeLearningProfile(cloudProfileRaw));
      dirtyLocalKeys.push('dm_user_learning_profile');
      dispatchMetricEvent('learningProfileUpdated', { learningProfile: { ...cloudProfileRaw } });
    } else if (localProfile && (!cloudProfileRaw || localProfile.updatedAt > cloudProfileRaw.updatedAt)) {
      cloudNeedsUpdate = true;
    }

    // 7. Merge skillPyramidState via Last-Write-Wins (updatedAt)
    const cloudPyramidRaw =
      cloud.skillPyramidState && typeof cloud.skillPyramidState === 'object'
        ? normalizeSkillPyramidState(cloud.skillPyramidState)
        : null;
    const localPyramid = metricsCache.skillPyramidState
      ? normalizeSkillPyramidState(metricsCache.skillPyramidState)
      : null;

    let pyramidCloudWon = false;
    if (cloudPyramidRaw && (!localPyramid || cloudPyramidRaw.updatedAt > localPyramid.updatedAt)) {
      metricsCache.skillPyramidState = cloudPyramidRaw;
      safeSetLocalStorage('dm_skill_pyramid_state', serializeSkillPyramidState(cloudPyramidRaw));
      dirtyLocalKeys.push('dm_skill_pyramid_state');
      dispatchMetricEvent('skillPyramidUpdated', { skillPyramidState: { ...cloudPyramidRaw } });
      pyramidCloudWon = true;
    } else if (localPyramid && (!cloudPyramidRaw || localPyramid.updatedAt > cloudPyramidRaw.updatedAt)) {
      cloudNeedsUpdate = true;
    }

    // 8. Merge learningMethod
    const cloudMethodRaw =
      cloud.learningMethod === 'official_cefr' || cloud.learningMethod === 'skill_pyramid'
        ? normalizeLearningMethod(cloud.learningMethod)
        : null;
    const hasLocalMethod = safeGetLocalStorage('dm_learning_method') !== null;
    const localMethod = normalizeLearningMethod(metricsCache.learningMethod);
    if (cloudMethodRaw && (!hasLocalMethod || pyramidCloudWon) && cloudMethodRaw !== localMethod) {
      metricsCache.learningMethod = cloudMethodRaw;
      safeSetLocalStorage('dm_learning_method', cloudMethodRaw);
      dirtyLocalKeys.push('dm_learning_method');
      dispatchMetricEvent('learningMethodUpdated', { learningMethod: cloudMethodRaw });
    } else if (hasLocalMethod && cloudMethodRaw !== localMethod) {
      cloudNeedsUpdate = true;
    }

    // 9. Merge oralImmersionState preservando máximo por fecha local
    const cloudOralRaw =
      cloud.oralImmersionState && typeof cloud.oralImmersionState === 'object'
        ? normalizeOralImmersionState(cloud.oralImmersionState)
        : null;
    const localOral = metricsCache.oralImmersionState
      ? normalizeOralImmersionState(metricsCache.oralImmersionState)
      : null;

    if (cloudOralRaw) {
      const mergedOral = localOral ? mergeOralImmersionStates(localOral, cloudOralRaw) : cloudOralRaw;
      const serializedMerged = serializeOralImmersionState(mergedOral);
      const serializedLocal = localOral ? serializeOralImmersionState(localOral) : '';
      const serializedCloud = serializeOralImmersionState(cloudOralRaw);
      if (serializedMerged !== serializedLocal) {
        metricsCache.oralImmersionState = mergedOral;
        safeSetLocalStorage('dm_oral_immersion_v1', serializedMerged);
        dirtyLocalKeys.push('dm_oral_immersion_v1');
        dispatchMetricEvent('oralImmersionUpdated', { oralImmersionState: { ...mergedOral } });
      }
      if (serializedMerged !== serializedCloud) {
        cloudNeedsUpdate = true;
      }
    } else if (localOral && localOral.updatedAt > 0) {
      cloudNeedsUpdate = true;
    }

    if (dirtyLocalKeys.length > 0) {
      scheduleLocalPersist(dirtyLocalKeys);
    }
    if (cloudNeedsUpdate) {
      cloudSyncQueue = cloudSyncQueue.then(() => pushPedagogyProgressToCloud(uid));
    }
  } catch (err) {
    console.warn('[Metrics Sync] Cloud hydration failed, continuing offline:', err?.message || err);
  }
};

export const recordDailyStudyActivity = async () => {
  if (isTelemetryRecordingPaused()) return metricsCache.streak || 0;
  try {
    await ensureMetricsHydrated();
    const { streak, changed } = applyDailyStudyActivityMutation();
    if (changed) {
      scheduleLocalPersist(['dm_user_streak']);
      scheduleCloudSync();
    }
    return streak;
  } catch (err) {
    console.warn('Error en recordDailyStudyActivity:', err);
    return 1;
  }
};

export const getDailyStudyStreak = async () => {
  try {
    await ensureMetricsHydrated();
    if (!metricsCache.lastStudyDate) {
      return metricsCache.streak > 0 ? metricsCache.streak : 0;
    }
    if (diffCalendarDays(metricsCache.lastStudyDate, getLocalDateString()) > 1) {
      return 0; // Expirada por inactividad de más de 24h
    }
    return metricsCache.streak;
  } catch {
    return parseInt(safeGetLocalStorage('dm_study_streak') || '0', 10);
  }
};

// =========================================================================
// 2. MÉTRICA DE VOCABULARIO ESTUDIADO (CARDS STUDIED)
// =========================================================================

export const recordCardStudied = async (safeId, { countDaily = false } = {}) => {
  if (!safeId || isTelemetryRecordingPaused()) return metricsCache.studiedCards.size;
  try {
    await ensureMetricsHydrated();
    const dirtyKeys = [];
    if (countDaily) {
      const streakRes = applyDailyStudyActivityMutation();
      if (streakRes.changed) dirtyKeys.push('dm_user_streak');
    }

    let cardAdded = false;
    if (!metricsCache.studiedCards.has(safeId)) {
      metricsCache.studiedCards.add(safeId);
      const count = metricsCache.studiedCards.size;
      safeSetLocalStorage('dm_cards_studied_count', String(count));
      dirtyKeys.push('dm_cards_studied');
      dispatchMetricEvent('cardStudiedUpdated', { count, safeId });
      cardAdded = true;
    }

    if (dirtyKeys.length > 0) {
      scheduleLocalPersist(dirtyKeys);
    }
    if (cardAdded || dirtyKeys.includes('dm_user_streak')) {
      scheduleCloudSync();
    }
    return metricsCache.studiedCards.size;
  } catch (err) {
    console.warn('Error al registrar carta estudiada:', err);
  }
};

export const recordCardMastered = async (safeId, { countDaily = false } = {}) => {
  if (!safeId || isTelemetryRecordingPaused()) return metricsCache.masteredCards.size;
  try {
    await ensureMetricsHydrated();
    const dirtyKeys = [];
    if (countDaily) {
      const streakRes = applyDailyStudyActivityMutation();
      if (streakRes.changed) dirtyKeys.push('dm_user_streak');
    }

    let masteredAdded = false;
    if (!metricsCache.masteredCards.has(safeId)) {
      metricsCache.masteredCards.add(safeId);
      const count = metricsCache.masteredCards.size;
      safeSetLocalStorage('dm_cards_mastered_count', String(count));
      dirtyKeys.push('dm_cards_mastered');
      if (metricsCache.telemetryVersion < TELEMETRY_VERSION_CURRENT) {
        metricsCache.telemetryVersion = TELEMETRY_VERSION_CURRENT;
        safeSetLocalStorage('dm_telemetry_version', String(metricsCache.telemetryVersion));
        dirtyKeys.push('dm_telemetry_meta');
      }
      dispatchMetricEvent('cardsMasteredUpdated', { count, safeId });
      masteredAdded = true;
    }
    if (!metricsCache.studiedCards.has(safeId)) {
      metricsCache.studiedCards.add(safeId);
      safeSetLocalStorage('dm_cards_studied_count', String(metricsCache.studiedCards.size));
      dirtyKeys.push('dm_cards_studied');
      dispatchMetricEvent('cardStudiedUpdated', { count: metricsCache.studiedCards.size, safeId });
    }

    if (dirtyKeys.length > 0) {
      scheduleLocalPersist(dirtyKeys);
      scheduleCloudSync();
    }
    return masteredAdded ? metricsCache.masteredCards.size : metricsCache.masteredCards.size;
  } catch (err) {
    console.warn('Error al registrar carta dominada:', err);
    return metricsCache.masteredCards.size;
  }
};

export const getMasteredCardsCount = async () => {
  try {
    await ensureMetricsHydrated();
    return metricsCache.masteredCards.size;
  } catch {
    return parseInt(safeGetLocalStorage('dm_cards_mastered_count') || '0', 10) || 0;
  }
};

export const getMasteredCardsCountSync = () =>
  metricsCache.hydrated
    ? metricsCache.masteredCards.size
    : parseInt(safeGetLocalStorage('dm_cards_mastered_count') || '0', 10) || 0;

export const getMasteredCardIds = async () => {
  try {
    await ensureMetricsHydrated();
    return Array.from(metricsCache.masteredCards);
  } catch {
    return Array.from(metricsCache.masteredCards);
  }
};

export const getMasteredCardIdsSync = () => Array.from(metricsCache.masteredCards);

export const getStudiedCardsCount = async () => {
  try {
    await ensureMetricsHydrated();
    return metricsCache.studiedCards.size;
  } catch {
    return parseInt(safeGetLocalStorage('dm_cards_studied_count') || '0', 10);
  }
};

// =========================================================================
// 3. SEGUIMIENTO DE MÓDULOS DE PREPARACIÓN GOETHE A1
// =========================================================================

export const recordModuleCompleted = async (moduleId, { countDaily = true } = {}) => {
  if (!moduleId || isTelemetryRecordingPaused()) return metricsCache.completedModules.size;
  try {
    await ensureMetricsHydrated();
    const dirtyKeys = [];
    if (countDaily) {
      const streakRes = applyDailyStudyActivityMutation();
      if (streakRes.changed) dirtyKeys.push('dm_user_streak');
    }
    const modRes = applyModuleCompletedMutation(moduleId);
    if (modRes.changed) dirtyKeys.push('dm_completed_modules');

    if (dirtyKeys.length > 0) {
      scheduleLocalPersist(dirtyKeys);
      scheduleCloudSync();
    }
    return modRes.count;
  } catch (err) {
    console.warn('Error al registrar módulo completado:', err);
  }
};

export const getStudiedCardIds = async () => {
  try {
    await ensureMetricsHydrated();
    return Array.from(metricsCache.studiedCards);
  } catch {
    return Array.from(metricsCache.studiedCards);
  }
};

export const getStudiedCardIdsSync = () => Array.from(metricsCache.studiedCards);

export const getCompletedModulesCount = async () => {
  try {
    await ensureMetricsHydrated();
    return metricsCache.completedModules.size;
  } catch {
    return parseInt(safeGetLocalStorage('dm_completed_modules_count') || '0', 10);
  }
};

export const getCompletedModuleIds = async () => {
  try {
    await ensureMetricsHydrated();
    return Array.from(metricsCache.completedModules);
  } catch {
    return Array.from(metricsCache.completedModules);
  }
};

export const getCompletedModuleIdsSync = () => Array.from(metricsCache.completedModules);

export const getLearningProfileSync = () => {
  if (metricsCache.learningProfile) {
    return normalizeLearningProfile(metricsCache.learningProfile);
  }
  const lsParsed = parseLearningProfile(safeGetLocalStorage('dm_user_learning_profile'));
  return lsParsed || { ...DEFAULT_LEARNING_PROFILE };
};

export const getLearningProfile = async () => {
  try {
    await ensureMetricsHydrated();
    if (metricsCache.learningProfile) {
      return normalizeLearningProfile(metricsCache.learningProfile);
    }
    const lsParsed = parseLearningProfile(safeGetLocalStorage('dm_user_learning_profile'));
    return lsParsed || null;
  } catch {
    return parseLearningProfile(safeGetLocalStorage('dm_user_learning_profile'));
  }
};

export const saveLearningProfile = async (partialOrFull = {}) => {
  try {
    await ensureMetricsHydrated();
    const base = metricsCache.learningProfile || parseLearningProfile(safeGetLocalStorage('dm_user_learning_profile')) || DEFAULT_LEARNING_PROFILE;
    const merged = normalizeLearningProfile({
      ...base,
      ...partialOrFull,
      updatedAt: Date.now(),
    });
    metricsCache.learningProfile = merged;
    safeSetLocalStorage('dm_user_learning_profile', serializeLearningProfile(merged));
    scheduleLocalPersist(['dm_user_learning_profile']);
    scheduleCloudSync();
    dispatchMetricEvent('learningProfileUpdated', { learningProfile: { ...merged } });
    return merged;
  } catch (err) {
    console.warn('Error guardando perfil de aprendizaje:', err);
    return normalizeLearningProfile({ ...DEFAULT_LEARNING_PROFILE, ...partialOrFull, updatedAt: Date.now() });
  }
};

export const getLearningMethodSync = () => {
  if (metricsCache.hydrated) {
    return normalizeLearningMethod(metricsCache.learningMethod);
  }
  const lsMethod = safeGetLocalStorage('dm_learning_method');
  return lsMethod !== null
    ? normalizeLearningMethod(lsMethod)
    : normalizeLearningMethod(metricsCache.learningMethod);
};

export const getLearningMethod = async () => {
  try {
    await ensureMetricsHydrated();
    return normalizeLearningMethod(metricsCache.learningMethod);
  } catch {
    return getLearningMethodSync();
  }
};

export const saveLearningMethod = async (nextMethod) => {
  const normalized = normalizeLearningMethod(nextMethod);
  try {
    await ensureMetricsHydrated();
    metricsCache.learningMethod = normalized;
    safeSetLocalStorage('dm_learning_method', normalized);
    scheduleLocalPersist(['dm_learning_method']);
    scheduleCloudSync();
    dispatchMetricEvent('learningMethodUpdated', { learningMethod: normalized });
    return normalized;
  } catch (err) {
    console.warn('Error guardando método de aprendizaje:', err);
    safeSetLocalStorage('dm_learning_method', normalized);
    return normalized;
  }
};

export const getSkillPyramidStateSync = () => {
  if (metricsCache.skillPyramidState) {
    return normalizeSkillPyramidState(metricsCache.skillPyramidState);
  }
  const lsParsed = parseSkillPyramidState(safeGetLocalStorage('dm_skill_pyramid_state'));
  return lsParsed || normalizeSkillPyramidState(DEFAULT_SKILL_PYRAMID_STATE);
};

export const getSkillPyramidState = async () => {
  try {
    await ensureMetricsHydrated();
    if (metricsCache.skillPyramidState) {
      return normalizeSkillPyramidState(metricsCache.skillPyramidState);
    }
    const lsParsed = parseSkillPyramidState(safeGetLocalStorage('dm_skill_pyramid_state'));
    return lsParsed || null;
  } catch {
    return parseSkillPyramidState(safeGetLocalStorage('dm_skill_pyramid_state'));
  }
};

export const saveSkillPyramidState = async (partialOrFull = {}) => {
  try {
    await ensureMetricsHydrated();
    const base =
      metricsCache.skillPyramidState ||
      parseSkillPyramidState(safeGetLocalStorage('dm_skill_pyramid_state')) ||
      DEFAULT_SKILL_PYRAMID_STATE;
    const mergedLevels =
      partialOrFull?.levels && typeof partialOrFull.levels === 'object'
        ? { ...(base.levels || DEFAULT_SKILL_PYRAMID_STATE.levels), ...partialOrFull.levels }
        : { ...(base.levels || DEFAULT_SKILL_PYRAMID_STATE.levels) };
    const merged = normalizeSkillPyramidState({
      ...base,
      ...partialOrFull,
      levels: mergedLevels,
      updatedAt: Date.now(),
    });
    metricsCache.skillPyramidState = merged;
    safeSetLocalStorage('dm_skill_pyramid_state', serializeSkillPyramidState(merged));
    scheduleLocalPersist(['dm_skill_pyramid_state']);
    scheduleCloudSync();
    dispatchMetricEvent('skillPyramidUpdated', { skillPyramidState: { ...merged } });
    return merged;
  } catch (err) {
    console.warn('Error guardando estado de pirámide:', err);
    return normalizeSkillPyramidState({
      ...DEFAULT_SKILL_PYRAMID_STATE,
      ...partialOrFull,
      updatedAt: Date.now(),
    });
  }
};

export const getOralImmersionStateSync = () => {
  if (metricsCache.oralImmersionState) {
    return normalizeOralImmersionState(metricsCache.oralImmersionState);
  }
  const lsParsed = parseOralImmersionState(safeGetLocalStorage('dm_oral_immersion_v1'));
  return lsParsed || normalizeOralImmersionState(DEFAULT_ORAL_IMMERSION_STATE);
};

export const getOralImmersionState = async () => {
  try {
    await ensureMetricsHydrated();
    if (metricsCache.oralImmersionState) {
      return normalizeOralImmersionState(metricsCache.oralImmersionState);
    }
    const lsParsed = parseOralImmersionState(safeGetLocalStorage('dm_oral_immersion_v1'));
    return lsParsed || normalizeOralImmersionState(DEFAULT_ORAL_IMMERSION_STATE);
  } catch {
    return getOralImmersionStateSync();
  }
};

export const recordSpeakingSeconds = async (deltaSeconds, options = {}) => {
  const safeDelta = Math.max(0, Math.round(Number(deltaSeconds) || 0));
  const countSession = Boolean(options?.countSession);
  if ((safeDelta <= 0 && !countSession) || isTelemetryRecordingPaused()) {
    return getOralImmersionStateSync();
  }
  try {
    await ensureMetricsHydrated();
    const base =
      metricsCache.oralImmersionState ||
      parseOralImmersionState(safeGetLocalStorage('dm_oral_immersion_v1')) ||
      DEFAULT_ORAL_IMMERSION_STATE;
    const nextState = addDailySpeakingSeconds(base, safeDelta, {
      ...options,
      dateStr: options?.dateStr || getLocalDateString(),
    });
    metricsCache.oralImmersionState = nextState;
    safeSetLocalStorage('dm_oral_immersion_v1', serializeOralImmersionState(nextState));
    const dirtyKeys = ['dm_oral_immersion_v1'];
    if (countSession && safeDelta >= 5) {
      const streakRes = applyDailyStudyActivityMutation();
      if (streakRes.changed) dirtyKeys.push('dm_user_streak');
    }
    scheduleLocalPersist(dirtyKeys);
    scheduleCloudSync();
    dispatchMetricEvent('oralImmersionUpdated', { oralImmersionState: { ...nextState } });
    return nextState;
  } catch (err) {
    console.warn('Error registrando segundos de habla diaria:', err);
    return getOralImmersionStateSync();
  }
};

export const recordGoetheScore = async (
  moduleId,
  score,
  { maxScore = null, countDaily = true } = {}
) => {
  if (!moduleId || typeof score !== 'number' || isTelemetryRecordingPaused()) return;
  try {
    await ensureMetricsHydrated();
    const dirtyKeys = [];
    if (countDaily) {
      const streakRes = applyDailyStudyActivityMutation();
      if (streakRes.changed) dirtyKeys.push('dm_user_streak');
    }
    if (isGoetheScorePassing(moduleId, score, maxScore)) {
      const modRes = applyModuleCompletedMutation(moduleId);
      if (modRes.changed) dirtyKeys.push('dm_completed_modules');
    }

    const prevScore = metricsCache.goetheScores[moduleId] || 0;
    const nextScore = Math.max(prevScore, score);
    const scoreChanged = nextScore !== prevScore || !(moduleId in metricsCache.goetheScores);

    metricsCache.goetheScores[moduleId] = nextScore;
    safeSetLocalStorage('dm_goethe_scores', JSON.stringify(metricsCache.goetheScores));
    safeSetLocalStorage(`dm_goethe_${moduleId}_score`, String(nextScore));

    if (scoreChanged) dirtyKeys.push('dm_goethe_scores');

    if (dirtyKeys.length > 0) {
      scheduleLocalPersist(dirtyKeys);
      scheduleCloudSync();
    }

    dispatchMetricEvent('goetheScoreUpdated', {
      moduleId,
      score: nextScore,
      scores: { ...metricsCache.goetheScores },
    });
    return { ...metricsCache.goetheScores };
  } catch (err) {
    console.warn('Error guardando puntuación Goethe:', err);
  }
};

export const getGoetheScores = async () => {
  try {
    await ensureMetricsHydrated();
    return { ...metricsCache.goetheScores };
  } catch {
    try {
      const raw = safeGetLocalStorage('dm_goethe_scores');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }
};

export const scrollInputIntoView = (event) => {
  const target = event?.currentTarget;
  if (!target || typeof target.scrollIntoView !== 'function') return;
  setTimeout(() => {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 150);
};

// =========================================================================
// 4. TELEMETRÍA REAL DE RACHA SEMANAL (L-D) Y 4 HABILIDADES A1
// =========================================================================

const WEEK_DAY_KEYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const buildWeekDaysSummary = (datesSet, todayStr) => {
  const now = new Date();
  const jsDay = now.getDay(); // 0=Dom..6=Sáb
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset);

  return WEEK_DAY_KEYS.map((label, idx) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const iso = getLocalDateString(d);
    return {
      key: label,
      date: iso,
      active: datesSet.has(iso),
      isToday: iso === todayStr,
    };
  });
};

export const recordSkillEvidence = async (
  skill,
  { accuracyPct = 75, weight = 1, countDaily = true } = {}
) => {
  if (!VALID_SKILLS.includes(skill) || isTelemetryRecordingPaused()) return null;
  try {
    await ensureMetricsHydrated();
    const safeAcc = Math.max(0, Math.min(100, Math.round(Number(accuracyPct) || 0)));
    const safeWeight = Math.max(1, Math.min(5, Math.round(Number(weight) || 1)));
    const nextTel = applySkillEvidence(metricsCache.skillTelemetry, skill, safeAcc, safeWeight);
    metricsCache.skillTelemetry = nextTel;

    const dirtyKeys = ['dm_skill_telemetry', 'dm_skill_points'];
    if (metricsCache.telemetryVersion < TELEMETRY_VERSION_CURRENT) {
      metricsCache.telemetryVersion = TELEMETRY_VERSION_CURRENT;
      safeSetLocalStorage('dm_telemetry_version', String(metricsCache.telemetryVersion));
      dirtyKeys.push('dm_telemetry_meta');
    }

    // Mantiene compatibilidad acotada con skillPoints consumido por SkillPyramidHub
    const pointInc = safeAcc >= 60 ? safeWeight * 2 : 1;
    metricsCache.skillPoints[skill] = Math.min(
      1000000,
      (Number(metricsCache.skillPoints[skill]) || 0) + pointInc
    );

    if (countDaily) {
      applyDailyStudyActivityMutation();
      dirtyKeys.push('dm_user_streak');
    }

    safeSetLocalStorage('dm_skill_telemetry', JSON.stringify(metricsCache.skillTelemetry));
    safeSetLocalStorage('dm_skill_points', JSON.stringify(metricsCache.skillPoints));
    scheduleLocalPersist(dirtyKeys);
    scheduleCloudSync();

    const summary = buildEvidenceSkillProgressSummary(
      metricsCache.skillTelemetry,
      metricsCache.learningProfile
    );
    dispatchMetricEvent('skillActivityUpdated', {
      skill,
      skillPoints: { ...metricsCache.skillPoints },
      skillProgress: summary,
    });
    dispatchMetricEvent('skillProgressUpdated', {
      skill,
      skillProgress: summary,
    });
    return summary;
  } catch (err) {
    console.warn('Error registrando evidencia de habilidad:', err);
    return null;
  }
};

export const recordSkillActivity = async (skill, points = 1) => {
  if (!VALID_SKILLS.includes(skill) || isTelemetryRecordingPaused()) return null;
  const fallbackAcc = Math.max(60, Math.min(95, Math.round(65 + (Number(points) || 1) * 3)));
  return recordSkillEvidence(skill, { accuracyPct: fallbackAcc, weight: 1, countDaily: true });
};

const computeStreakSummaryObject = (dailyTarget = DAILY_TARGET_DEFAULT) => {
  const todayStr = getLocalDateString();
  const expired =
    metricsCache.lastStudyDate && diffCalendarDays(metricsCache.lastStudyDate, todayStr) > 1;
  const currentStreak = expired ? 0 : metricsCache.streak || 0;
  const todayActions =
    metricsCache.todayActionsDate === todayStr ? metricsCache.todayActionsCount || 0 : 0;

  return {
    currentStreak,
    todayActions,
    dailyTarget,
    isTodaySecured: todayActions >= 1,
    weekDays: buildWeekDaysSummary(metricsCache.studyDates, todayStr),
  };
};

export const getStreakSummary = async (dailyTarget = DAILY_TARGET_DEFAULT) => {
  await ensureMetricsHydrated();
  return computeStreakSummaryObject(dailyTarget);
};

export const getStreakSummarySync = (dailyTarget = DAILY_TARGET_DEFAULT) => {
  if (metricsCache.hydrated) {
    return computeStreakSummaryObject(dailyTarget);
  }
  const todayStr = getLocalDateString();
  let lsDates = new Set();
  try {
    const rawDates = safeGetLocalStorage('dm_study_dates');
    if (rawDates) {
      const parsed = JSON.parse(rawDates);
      if (Array.isArray(parsed)) lsDates = new Set(parsed);
    }
  } catch {
    // fallback de fechas vacío
  }
  const lastDate = safeGetLocalStorage('dm_last_study_date');
  if (lastDate) lsDates.add(lastDate);

  let lsTodayCount = 0;
  try {
    const rawToday = safeGetLocalStorage('dm_today_actions');
    if (rawToday) {
      const parsedToday = JSON.parse(rawToday);
      if (parsedToday?.date === todayStr) lsTodayCount = Number(parsedToday.count) || 0;
    }
  } catch {
    // fallback de acciones vacío
  }

  const rawStreak = parseInt(safeGetLocalStorage('dm_study_streak') || '0', 10) || 0;
  const expired = lastDate && diffCalendarDays(lastDate, todayStr) > 1;

  return {
    currentStreak: expired ? 0 : rawStreak,
    todayActions: lsTodayCount,
    dailyTarget,
    isTodaySecured: lsTodayCount >= 1,
    weekDays: buildWeekDaysSummary(lsDates, todayStr),
  };
};

const buildSkillProgressObject = (skillTelemetry, learningProfile = null) =>
  buildEvidenceSkillProgressSummary(skillTelemetry, learningProfile);

export const getSkillProgressSummary = async () => {
  await ensureMetricsHydrated();
  return buildSkillProgressObject(metricsCache.skillTelemetry, metricsCache.learningProfile);
};

export const getSkillProgressSummarySync = () => {
  if (metricsCache.hydrated) {
    return buildSkillProgressObject(metricsCache.skillTelemetry, metricsCache.learningProfile);
  }
  let lsTel = null;
  try {
    const raw = safeGetLocalStorage('dm_skill_telemetry');
    if (raw) lsTel = JSON.parse(raw);
  } catch {
    // fallback telemetría en cero
  }
  const lsProfile = parseLearningProfile(safeGetLocalStorage('dm_user_learning_profile'));
  return buildSkillProgressObject(lsTel, lsProfile);
};

const TELEMETRY_LS_KEYS = [
  'dm_study_streak',
  'dm_last_study_date',
  'dm_study_dates',
  'dm_today_actions',
  'dm_cards_studied_count',
  'dm_cards_mastered_count',
  'dm_cards_studied_migrated',
  'dm_completed_modules_count',
  'dm_goethe_scores',
  'dm_skill_points',
  'dm_skill_telemetry',
  'dm_telemetry_version',
  'dm_telemetry_reset_at',
  'deutschmeister_unlocked',
  'dm_last_activity',
  'dm_oral_immersion_v1',
  'dm_skill_pyramid_state',
  'dm_quiz_streak',
  'dm_quiz_best_streak',
  'dm_driving_progress_v1',
];

const TELEMETRY_LF_KEYS = [
  'dm_cards_studied',
  'dm_cards_mastered',
  'dm_completed_modules',
  'dm_goethe_scores',
  'dm_user_streak',
  'dm_last_study_date',
  'dm_study_dates',
  'dm_today_actions',
  'dm_skill_points',
  'dm_skill_telemetry',
  'dm_telemetry_version',
  'dm_telemetry_reset_at',
  'dm_oral_immersion_v1',
  'dm_skill_pyramid_state',
  'dm_driving_progress_v1',
];

const clearLocalTelemetryKeys = async ({ includeProfileAndMethod = false } = {}) => {
  const lsKeys = includeProfileAndMethod
    ? [...TELEMETRY_LS_KEYS, 'dm_user_learning_profile', 'dm_learning_method']
    : TELEMETRY_LS_KEYS;
  try {
    if (typeof localStorage !== 'undefined') {
      for (const k of lsKeys) {
        localStorage.removeItem(k);
      }
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith('dm_goethe_') && key.endsWith('_score')) {
          localStorage.removeItem(key);
        }
      }
    }
  } catch {
    // Ignorar error de localStorage
  }

  const lfKeys = includeProfileAndMethod
    ? [...TELEMETRY_LF_KEYS, 'dm_user_learning_profile', 'dm_learning_method']
    : TELEMETRY_LF_KEYS;
  try {
    await Promise.all(lfKeys.map((k) => localforage.removeItem(k).catch(() => {})));
  } catch {
    // Ignorar error de IndexedDB
  }
};

/**
 * Limpia cachés locales de métricas y progreso de usuario al cerrar sesión o cambiar de cuenta (A-2).
 */
export const resetLocalUserCaches = async () => {
  if (localPersistTimer) {
    clearTimeout(localPersistTimer);
    localPersistTimer = null;
  }
  if (cloudSyncTimer) {
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
  }
  pendingLocalKeys.clear();
  await Promise.allSettled([localPersistQueue, cloudSyncQueue]);
  hydrationPromise = null;

  metricsCache.hydrated = false;
  metricsCache.telemetryVersion = 1;
  metricsCache.telemetryResetAt = 0;
  metricsCache.streak = 0;
  metricsCache.lastStudyDate = null;
  metricsCache.studyDates = new Set();
  metricsCache.todayActionsDate = null;
  metricsCache.todayActionsCount = 0;
  metricsCache.studiedCards = new Set();
  metricsCache.masteredCards = new Set();
  metricsCache.completedModules = new Set();
  metricsCache.goetheScores = {};
  metricsCache.skillPoints = { ...DEFAULT_SKILL_POINTS };
  metricsCache.skillTelemetry = normalizeSkillTelemetry(DEFAULT_SKILL_TELEMETRY);
  metricsCache.learningProfile = null;
  metricsCache.learningMethod = DEFAULT_LEARNING_METHOD;
  metricsCache.skillPyramidState = null;
  metricsCache.oralImmersionState = null;

  await clearLocalTelemetryKeys({ includeProfileAndMethod: true });
  await clearPresentationPdfCache().catch(() => {});

  dispatchMetricEvent('cardStudiedUpdated', { count: 0 });
  dispatchMetricEvent('cardsMasteredUpdated', { count: 0 });
  dispatchMetricEvent('moduleCompletedUpdated', { count: 0 });
  dispatchMetricEvent('skillActivityUpdated', { skillPoints: { ...DEFAULT_SKILL_POINTS } });
  dispatchMetricEvent('skillProgressUpdated', { telemetryVersion: 1 });
  dispatchMetricEvent('studyActivityUpdated', { streak: 0, todayActions: 0 });
  dispatchMetricEvent('learningProfileUpdated', { learningProfile: null });
  dispatchMetricEvent('learningMethodUpdated', { learningMethod: DEFAULT_LEARNING_METHOD });
  dispatchMetricEvent('skillPyramidUpdated', { skillPyramidState: null });
  dispatchMetricEvent('oralImmersionUpdated', {
    oralImmersionState: normalizeOralImmersionState(DEFAULT_ORAL_IMMERSION_STATE),
  });
};

const NAMED_LOCALFORAGE_STORES = [
  { name: 'DeutschMeisterReadlePRO', storeName: 'readle_library_state' },
  { name: 'DeutschMeisterSerializedBooks', storeName: 'serialized_books_state' },
  { name: 'DeutschMeisterAudioCache', storeName: 'german_tts_cache' },
  { name: 'DeutschMeisterAudioCache', storeName: 'audio_alias_index' },
  { name: 'DeutschMeisterMediaCache', storeName: 'offline_visual_blobs' },
  { name: 'DeutschMeisterContentPacks', storeName: 'podcast_packs' },
  { name: 'DeutschMeisterContentPacks', storeName: 'phrase_packs' },
];

/**
 * Purga íntegra de todo almacenamiento local del dispositivo/navegador al eliminar cuenta (DSGVO Art. 17).
 */
export const purgeAllLocalUserData = async () => {
  await resetLocalUserCaches();

  try {
    if (typeof localStorage !== 'undefined') {
      const toDelete = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('dm_') || key.startsWith('deutschmeister_') || key === 'global_regen_reset_v3')) {
          toDelete.push(key);
        }
      }
      toDelete.forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    // Ignorar error de localStorage
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
    }
  } catch {
    // Ignorar error de sessionStorage
  }

  try {
    await localforage.clear();
  } catch {
    // Ignorar error en store por defecto
  }

  await Promise.all(
    NAMED_LOCALFORAGE_STORES.map(({ name, storeName }) =>
      localforage.createInstance({ name, storeName }).clear().catch(() => {})
    )
  );
};

/**
 * Purga y reinicializa limpiamente las métricas contaminadas de QA con lápida v2.
 * Estrictamente deshabilitado fuera de `import.meta.env.DEV`.
 */
export const resetDevTelemetryClean = async (uid) => {
  if (!isDevEnv()) {
    return { ok: false, reason: 'not_dev' };
  }
  if (localPersistTimer) {
    clearTimeout(localPersistTimer);
    localPersistTimer = null;
  }
  if (cloudSyncTimer) {
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
  }
  pendingLocalKeys.clear();
  await Promise.allSettled([localPersistQueue, cloudSyncQueue]);

  const resetAt = Date.now();
  const cleanPyramid = normalizeSkillPyramidState({ ...DEFAULT_SKILL_PYRAMID_STATE, updatedAt: resetAt });
  const cleanOral = normalizeOralImmersionState({ ...DEFAULT_ORAL_IMMERSION_STATE, updatedAt: resetAt });
  const cleanSkillTel = normalizeSkillTelemetry(DEFAULT_SKILL_TELEMETRY);

  metricsCache.hydrated = true;
  metricsCache.telemetryVersion = TELEMETRY_VERSION_CURRENT;
  metricsCache.telemetryResetAt = resetAt;
  metricsCache.streak = 0;
  metricsCache.lastStudyDate = null;
  metricsCache.studyDates = new Set();
  metricsCache.todayActionsDate = getLocalDateString();
  metricsCache.todayActionsCount = 0;
  metricsCache.studiedCards = new Set();
  metricsCache.masteredCards = new Set();
  metricsCache.completedModules = new Set();
  metricsCache.goetheScores = {};
  metricsCache.skillPoints = { ...DEFAULT_SKILL_POINTS };
  metricsCache.skillTelemetry = cleanSkillTel;
  metricsCache.skillPyramidState = cleanPyramid;
  metricsCache.oralImmersionState = cleanOral;

  await clearLocalTelemetryKeys({ includeProfileAndMethod: false });
  safeRemoveLocalStorage('dm_mission_notes_v1');
  safeSetLocalStorage('dm_telemetry_version', String(TELEMETRY_VERSION_CURRENT));
  safeSetLocalStorage('dm_telemetry_reset_at', String(resetAt));
  safeSetLocalStorage('dm_cards_studied_migrated', 'true');
  safeSetLocalStorage('dm_skill_telemetry', JSON.stringify(cleanSkillTel));
  safeSetLocalStorage('dm_skill_points', JSON.stringify(DEFAULT_SKILL_POINTS));
  safeSetLocalStorage('dm_skill_pyramid_state', serializeSkillPyramidState(cleanPyramid));
  safeSetLocalStorage('dm_oral_immersion_v1', serializeOralImmersionState(cleanOral));

  await Promise.all([
    localforage.setItem('dm_telemetry_version', TELEMETRY_VERSION_CURRENT).catch(() => {}),
    localforage.setItem('dm_telemetry_reset_at', resetAt).catch(() => {}),
    localforage.setItem('dm_skill_telemetry', cleanSkillTel).catch(() => {}),
    localforage.setItem('dm_skill_pyramid_state', cleanPyramid).catch(() => {}),
    localforage.setItem('dm_oral_immersion_v1', cleanOral).catch(() => {}),
  ]);

  let cloudResetOk = false;
  let cloudError = null;
  const targetUid = uid || auth?.currentUser?.uid;
  if (isApprovedCloudUser(targetUid) && db) {
    cloudSyncQueue = cloudSyncQueue.then(async () => {
      const progressRef = doc(db, 'artifacts', appId, 'users', targetUid, 'pedagogy', 'progress');
      const tombstonePayload = {
        telemetryVersion: TELEMETRY_VERSION_CURRENT,
        telemetryResetAt: resetAt,
        studyStreak: 0,
        lastStudyDate: null,
        studyDates: [],
        todayActionsDate: getLocalDateString(),
        todayActionsCount: 0,
        studiedCards: [],
        masteredCards: [],
        completedModules: [],
        goetheScores: {},
        skillPoints: { ...DEFAULT_SKILL_POINTS },
        skillTelemetry: cleanSkillTel,
        skillPyramidState: cleanPyramid,
        oralImmersionState: cleanOral,
        updatedAt: serverTimestamp(),
      };
      await setDoc(progressRef, tombstonePayload, { merge: true });
      cloudResetOk = true;
    }).catch((err) => {
      cloudError = err?.message || String(err);
    });
    await cloudSyncQueue;
  }

  dispatchMetricEvent('cardStudiedUpdated', { count: 0 });
  dispatchMetricEvent('cardsMasteredUpdated', { count: 0 });
  dispatchMetricEvent('moduleCompletedUpdated', { count: 0 });
  dispatchMetricEvent('goetheScoreUpdated', { scores: {} });
  dispatchMetricEvent('skillActivityUpdated', { skillPoints: { ...DEFAULT_SKILL_POINTS } });
  dispatchMetricEvent('skillProgressUpdated', { telemetryVersion: TELEMETRY_VERSION_CURRENT });
  dispatchMetricEvent('studyActivityUpdated', { streak: 0, todayActions: 0 });
  dispatchMetricEvent('skillPyramidUpdated', { skillPyramidState: cleanPyramid });
  dispatchMetricEvent('oralImmersionUpdated', { oralImmersionState: cleanOral });

  return {
    ok: !cloudError,
    resetAt,
    cloudResetOk,
    cloudError,
    telemetryVersion: TELEMETRY_VERSION_CURRENT,
  };
};


