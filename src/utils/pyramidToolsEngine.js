/**
 * Motor puro determinista para las micro-herramientas de la Pirámide (Fase 2).
 * Sin dependencias de React ni Firebase para ejecutarse en cliente y en `node --test`.
 */

import { getTechnicalSpecialtyById } from './skillPyramidEngine.js';

export const VALID_SUBTITLE_MODES = ['full', 'blur', 'hidden'];

export const normalizeSubtitleMode = (mode) =>
  VALID_SUBTITLE_MODES.includes(mode) ? mode : 'full';

export const SERIALIZED_BOOK_CONFIGS = Object.freeze({
  short: {
    id: 'short',
    totalEpisodes: 5,
    labelEs: 'Libro Corto (5 episodios)',
    levelHint: 'A1',
    descEs: 'Serie ágil de 5 capítulos cotidianos con continuidad y glosario interactivo.',
  },
  long: {
    id: 'long',
    totalEpisodes: 10,
    labelEs: 'Libro Largo (10 episodios)',
    levelHint: 'A2',
    descEs: 'Trama extensa de 10 episodios para sostener lectura prolongada en alemán.',
  },
  technical: {
    id: 'technical',
    totalEpisodes: 6,
    labelEs: 'Libro Técnico (6 episodios)',
    levelHint: 'A2',
    descEs: 'Casos profesionales reales según tu especialidad activa sin salir del entorno.',
  },
});

export const SERIALIZED_STARTER_TOPICS = Object.freeze({
  short: [
    'Ein neues Zuhause in Deutschland: Umzug, Anmeldung und nette Nachbarn',
    'Das erste Wochenende in der Stadt: Einkauf, Bäckerei und Straßenbahn',
  ],
  long: [
    'Alltag und Beruf in Deutschland: zehn Stationen von der Probezeit bis zum Erfolg',
    'Reise durch die Bürokratie und das Familienleben: Schritt für Schritt sicher',
  ],
  elektro_solar: [
    'Praxistage im Technikraum: Zählerschrank, Wechselrichter, Speicher und Wallbox sicher erklären',
    'Vom Keller bis zum Smart Meter: VDE-Prüfung, Messung mit dem Multimeter und Kundenübergabe',
  ],
  auto_stvo: [
    'Unterwegs im Firmenwagen: StVO-Regeln, Werkstatttermin und sichere Fahrt im Alltag',
  ],
  post_bank: [
    'Post, Bank und Verträge: Konto eröffnen, Überweisung prüfen und Einschreiben abholen',
  ],
  gesundheit: [
    'Gesundheit und Arztbesuch: Termin vereinbaren, Apotheke und Krankenkasse verstehen',
  ],
  schule_beruf: [
    'Arbeit, Schule und Amt: Bewerbungsgespräch, Kita-Anmeldung und Bescheid lesen',
  ],
  it_digital: [
    'Digitaler Arbeitsalltag: Ticket-System, Passwort-Reset und Videokonferenz auf Deutsch',
  ],
});

const stripEdgePunctuation = (token) =>
  String(token || '')
    .trim()
    .replace(/^[.,!?;:„“"‚‘'()[\]<>-]+|[.,!?;:„“"‚‘'()[\]<>-]+$/g, '');

const tokenizeSentenceWords = (text) =>
  String(text || '')
    .trim()
    .split(/\s+/)
    .map(stripEdgePunctuation)
    .filter(Boolean);

/**
 * Compara palabra por palabra la transcripción del estudiante frente a la oración alemana real.
 * Detecta errores exactos, fallos de mayúsculas (Großschreibung), ortografía y palabras faltantes.
 */
export function evaluateTranscriptionAttempt(targetDe, userText) {
  const targetTokens = tokenizeSentenceWords(targetDe);
  const userTokens = tokenizeSentenceWords(userText);

  if (targetTokens.length === 0) {
    return {
      accuracyPct: 0,
      totalTargetWords: 0,
      exactMatches: 0,
      caseErrors: 0,
      spellingErrors: 0,
      missingWords: 0,
      extraWords: userTokens.length,
      tokenDiffs: [],
      srsCandidates: [],
    };
  }

  let exactMatches = 0;
  let caseErrors = 0;
  let spellingErrors = 0;
  let missingWords = 0;
  const tokenDiffs = [];
  const srsCandidates = [];
  const seenCandidates = new Set();

  for (let i = 0; i < targetTokens.length; i += 1) {
    const expected = targetTokens[i];
    const actual = userTokens[i];

    if (!actual) {
      missingWords += 1;
      tokenDiffs.push({ index: i, expected, actual: '', status: 'missing' });
      if (!seenCandidates.has(expected)) {
        seenCandidates.add(expected);
        srsCandidates.push({
          termDe: expected,
          userAttempt: '',
          errorCategory: 'lexical',
          explanationEs: `Palabra omitida al transcribir: "${expected}".`,
        });
      }
      continue;
    }

    if (expected === actual) {
      exactMatches += 1;
      tokenDiffs.push({ index: i, expected, actual, status: 'exact' });
      continue;
    }

    if (expected.toLowerCase() === actual.toLowerCase()) {
      caseErrors += 1;
      tokenDiffs.push({ index: i, expected, actual, status: 'case_mismatch' });
      if (!seenCandidates.has(expected)) {
        seenCandidates.add(expected);
        srsCandidates.push({
          termDe: expected,
          userAttempt: actual,
          errorCategory: 'lexical',
          explanationEs: `Revisa mayúsculas en alemán (Großschreibung): se escribe "${expected}", no "${actual}".`,
        });
      }
      continue;
    }

    spellingErrors += 1;
    tokenDiffs.push({ index: i, expected, actual, status: 'spelling_error' });
    if (!seenCandidates.has(expected)) {
      seenCandidates.add(expected);
      srsCandidates.push({
        termDe: expected,
        userAttempt: actual,
        errorCategory: 'lexical',
        explanationEs: `Ortografía al transcribir: escribiste "${actual}" en lugar de "${expected}".`,
      });
    }
  }

  const extraWords = Math.max(0, userTokens.length - targetTokens.length);
  const rawScore = (exactMatches + caseErrors * 0.5) / targetTokens.length;
  const penalty = extraWords > 0 ? Math.min(0.15, extraWords * 0.03) : 0;
  const accuracyPct = Math.max(0, Math.min(100, Math.round((rawScore - penalty) * 100)));

  return {
    accuracyPct,
    totalTargetWords: targetTokens.length,
    exactMatches,
    caseErrors,
    spellingErrors,
    missingWords,
    extraWords,
    tokenDiffs,
    srsCandidates,
  };
}

/**
 * Evalúa la cobertura léxica de lectura en voz alta (Read-Aloud STT de-DE) sin exigir puntuación.
 */
export function evaluateReadAloudAttempt(targetDe, spokenTranscript) {
  const targetTokens = tokenizeSentenceWords(targetDe).map((w) => w.toLowerCase());
  const spokenTokens = tokenizeSentenceWords(spokenTranscript).map((w) => w.toLowerCase());

  if (targetTokens.length === 0) {
    return {
      coveragePct: 0,
      matchedCount: 0,
      totalTargetWords: 0,
      matchedWords: [],
      missedWords: [],
      passed: false,
    };
  }

  const remainingCounts = new Map();
  for (const tok of spokenTokens) {
    remainingCounts.set(tok, (remainingCounts.get(tok) || 0) + 1);
  }

  const matchedWords = [];
  const missedWords = [];
  const originalTarget = tokenizeSentenceWords(targetDe);

  for (let i = 0; i < targetTokens.length; i += 1) {
    const low = targetTokens[i];
    const orig = originalTarget[i];
    const available = remainingCounts.get(low) || 0;
    if (available > 0) {
      remainingCounts.set(low, available - 1);
      matchedWords.push(orig);
    } else {
      missedWords.push(orig);
    }
  }

  const coveragePct = Math.round((matchedWords.length / targetTokens.length) * 100);
  return {
    coveragePct,
    matchedCount: matchedWords.length,
    totalTargetWords: targetTokens.length,
    matchedWords,
    missedWords,
    passed: coveragePct >= 65,
  };
}

export function getSerializedBookCategory(bookLength, specialtyId = 'elektro_solar') {
  if (bookLength === 'technical') {
    if (specialtyId === 'elektro_solar') return 'enpal';
    if (specialtyId === 'gesundheit') return 'familie';
    return 'behoerden';
  }
  if (bookLength === 'long') return 'behoerden';
  return 'familie';
}

export function buildSerializedEpisodePrompt({
  bookTitle,
  bookLength = 'short',
  episodeNumber = 1,
  totalEpisodes = 5,
  previousSynopsis = '',
  technicalSpecialty = 'elektro_solar',
}) {
  const spec = getTechnicalSpecialtyById(technicalSpecialty);
  const safeTitle = String(bookTitle || 'Mein Weg in Deutschland').trim().slice(0, 120);
  const parts = [
    `Serie "${safeTitle}" — Episodio ${episodeNumber} de ${totalEpisodes}.`,
  ];

  if (bookLength === 'technical') {
    parts.push(`Enfoque técnico profesional: ${spec.shortLabel} (${spec.description}).`);
    if (spec.id === 'elektro_solar') {
      parts.push('Escenario estrictamente interior en Keller/Technikraum/Zählerschrank/Wechselrichter/Speicher.');
    }
  }

  if (previousSynopsis && String(previousSynopsis).trim()) {
    parts.push(`Continuidad previa: ${String(previousSynopsis).trim().slice(0, 420)}`);
  } else {
    parts.push('Capítulo inicial presentando al protagonista, lugar y meta del episodio.');
  }

  if (episodeNumber >= totalEpisodes) {
    parts.push('Cierre narrativo claro de la historia.');
  } else {
    parts.push('Deja una transición natural hacia el siguiente episodio.');
  }

  return parts.join(' ');
}

export function appendEpisodeSynopsis(previousSynopsis, episode) {
  if (!episode) return String(previousSynopsis || '').trim();
  const title = episode.titleDe || episode.titleEs || 'Kapitel';
  const summaryLine =
    episode.sentences?.[0]?.es ||
    episode.sentences?.[0]?.de ||
    episode.titleEs ||
    '';
  const addition = `${title}${summaryLine ? ` (${summaryLine})` : ''}`.trim();
  const combined = previousSynopsis
    ? `${String(previousSynopsis).trim()} → ${addition}`
    : addition;

  if (combined.length <= 480) return combined;
  return `…${combined.slice(combined.length - 479)}`;
}

/**
 * Extrae correcciones puntuales de la evaluación Markdown de `evaluateEmail` para guardarlas en SRS.
 */
export function extractEmailCorrectionsForSrs(evaluationMarkdown, userText = '') {
  if (!evaluationMarkdown || typeof evaluationMarkdown !== 'string') return [];

  const corrections = [];
  const lines = evaluationMarkdown.split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const arrowMatch = line.match(
      /[*"`]?([^*"`→\n]{4,120}?)[*"`]?\s*(?:→|->|=>)\s*[*"`]?([^*"`\n]{4,120}?)[*"`]?(?:\s+\(([^)]+)\))?$/
    );
    if (arrowMatch) {
      const attempt = arrowMatch[1].replace(/^[-•*\s]+/, '').trim();
      const corrected = arrowMatch[2].trim();
      if (attempt && corrected && attempt !== corrected) {
        const lowLine = line.toLowerCase();
        let errorCategory = 'word_order';
        if (lowLine.includes('art') || lowLine.includes('der/die/das') || lowLine.includes('género')) {
          errorCategory = 'article';
        } else if (lowLine.includes('prepos') || lowLine.includes('präpos')) {
          errorCategory = 'preposition';
        } else if (lowLine.includes('dativ') || lowLine.includes('akkusativ') || lowLine.includes('caso')) {
          errorCategory = 'case_error';
        } else if (lowLine.includes('passiv') || lowLine.includes('pasiva')) {
          errorCategory = 'passive_voice';
        } else if (lowLine.includes('modal')) {
          errorCategory = 'modal_verb';
        }
        corrections.push({
          userUtteranceDe: attempt.slice(0, 220),
          correctedDe: corrected.slice(0, 220),
          errorCategory,
          explanationEs: (arrowMatch[3] || line.replace(/^[-•*\s]+/, '')).slice(0, 320),
        });
      }
    }
    if (corrections.length >= 3) break;
  }

  if (corrections.length === 0) {
    const modelMatch = evaluationMarkdown.match(
      /###\s*[^\n]*(?:Correo Modelo|Muster-E-Mail)[^\n]*\n+([\s\S]*?)(?:\n###|$)/i
    );
    if (modelMatch?.[1]) {
      const modelSentence = modelMatch[1]
        .split('\n')
        .map((l) => l.replace(/^\s*>\s?/, '').trim())
        .find((l) => l.length > 12 && !l.startsWith('Hallo') && !l.startsWith('Sehr'));
      if (modelSentence) {
        corrections.push({
          userUtteranceDe: String(userText || '').trim().slice(0, 180) || 'Redacción propia B1',
          correctedDe: modelSentence.slice(0, 220),
          errorCategory: 'word_order',
          explanationEs: 'Oración modelo sugerida por el examinador IA para comparar estructura y conectores.',
        });
      }
    }
  }

  return corrections;
}

/**
 * Construye una lista deduplicada de frases alemanas reales desde los catálogos ya cacheados
 * (diálogos, podcasts y capítulos) para Transcripción, Lectura en Voz Alta y Shadowing ($0 TTS extra).
 */
export function buildCachedPracticeItems({
  chapters = [],
  podcasts = [],
  dialogues = [],
  specialtyId = 'elektro_solar',
} = {}) {
  const items = [];
  const seenDe = new Set();
  const spec = getTechnicalSpecialtyById(specialtyId);
  const specChapterSet = new Set((spec?.chapterIds || []).map(Number));

  const pushItem = (item) => {
    const de = String(item?.de || '').trim();
    if (!de || de.length < 6 || de.length > 220 || seenDe.has(de)) return;
    seenDe.add(de);
    items.push({
      id: item.id,
      de,
      es: String(item.es || '').trim(),
      sourceLabel: item.sourceLabel || 'Catálogo Charon',
      axis: item.axis || 'survival',
    });
  };

  for (const drill of Array.isArray(dialogues) ? dialogues : []) {
    pushItem({
      id: `drill_${drill.id}`,
      de: drill.targetDe,
      es: drill.promptEs,
      sourceLabel: `Frase · ${drill.titleEs || 'Satzklammer'}`,
      axis: drill.axis === 'work' ? 'work' : 'survival',
    });
  }

  for (const ep of Array.isArray(podcasts) ? podcasts : []) {
    for (const seg of ep.segments || []) {
      pushItem({
        id: `pod_${seg.id}`,
        de: seg.de,
        es: seg.es,
        sourceLabel: `Podcast · ${ep.titleEs || ep.titleDe}`,
        axis: ep.axis === 'work' ? 'work' : 'survival',
      });
    }
  }

  for (const ch of Array.isArray(chapters) ? chapters : []) {
    const chId = Number(ch?.id);
    const isSpec = specChapterSet.has(chId);
    for (let idx = 0; idx < (ch?.words || []).length; idx += 1) {
      const w = ch.words[idx];
      if (!w?.exampleDe && !w?.de) continue;
      const textDe = w.exampleDe || w.de;
      // Priorizar ejemplos oracionales reales para dictado y shadowing
      if (!w.exampleDe && textDe.split(/\s+/).length < 2) continue;
      pushItem({
        id: `ch_${chId}_${idx}`,
        de: textDe,
        es: w.exampleEs || w.es,
        sourceLabel: isSpec ? `Especialidad ${spec.shortLabel}` : ch.title,
        axis: isSpec ? 'work' : 'survival',
      });
    }
  }

  return items;
}
