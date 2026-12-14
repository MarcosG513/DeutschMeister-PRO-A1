const DEFAULT_MAX_DURATION_MS = 13500;
const DEFAULT_SHORT_WORD_MAX_DURATION_MS = 6000;
const DEFAULT_SHORT_SILENCE_MS = 1100;
const DEFAULT_LONG_SILENCE_MS = 1900;
const DEFAULT_END_OF_SPEECH_GRACE_MS = 320;
const DEFAULT_MANUAL_STOP_EMPTY_GRACE_MS = 350;
const DEFAULT_AUTO_MATCH_DELAY_MS = 280;
const DEFAULT_COOLDOWN_MS = 250;
const DEFAULT_RETRY_DELAY_MS = 300;
const DEFAULT_PREMATURE_STOP_MS = 450;
const DEFAULT_MAX_RESULTS = 5;

const GERMAN_SHORT_WORD_EQUIVALENTS = {
  mai: ['mai', 'may', 'maie'],
  uhr: ['uhr', 'ur'],
  mehr: ['mehr', 'meer'],
  meer: ['meer', 'mehr'],
  eis: ['eis', 'ice'],
  tag: ['tag', 'tak'],
  alt: ['alt', 'ald'],
  rot: ['rot', 'rod', 'roth'],
  bus: ['bus', 'buss'],
  zug: ['zug', 'zuk'],
  hut: ['hut', 'hud'],
  ohr: ['ohr', 'or'],
  see: ['see', 'se'],
  tee: ['tee', 'te'],
  ei: ['ei', 'ai', 'ey'],
  ja: ['ja', 'ya'],
  neu: ['neu', 'noy'],
  viel: ['viel', 'fiel'],
  fiel: ['fiel', 'viel'],
  mal: ['mal', 'mahl'],
  mahl: ['mahl', 'mal'],
  rat: ['rat', 'rad'],
  rad: ['rad', 'rat'],
  lied: ['lied', 'lid'],
  tot: ['tot', 'tod'],
  tod: ['tod', 'tot'],
  saal: ['saal', 'sal'],
  wal: ['wal', 'wahl'],
  wahl: ['wahl', 'wal'],
  tor: ['tor', 'thor'],
  ton: ['ton', 'thon'],
  bar: ['bar', 'bahr'],
  kalt: ['kalt', 'kald'],
  gut: ['gut', 'gud'],
  bad: ['bad', 'bat'],
  bett: ['bett', 'bet'],
  ort: ['ort', 'ord'],
  weg: ['weg', 'wek'],
  art: ['art', 'ard'],
  seid: ['seid', 'seit'],
  seit: ['seit', 'seid'],
  null: ['null', '0'],
  eins: ['eins', '1'],
  zwei: ['zwei', '2', 'zwo'],
  drei: ['drei', '3'],
  vier: ['vier', '4'],
  fuenf: ['fuenf', '5'],
  sechs: ['sechs', '6'],
  sieben: ['sieben', '7'],
  acht: ['acht', '8'],
  neun: ['neun', '9'],
  zehn: ['zehn', '10'],
  elf: ['elf', '11'],
  zwoelf: ['zwoelf', '12'],
};

let lastNativeStopAt = 0;

export function resetNativeSpeechCooldownForTests() {
  lastNativeStopAt = 0;
}

export function resolveDeliverPartialOption(arg) {
  if (arg === undefined || arg === null) return true;
  if (typeof arg !== 'object') return true;
  // Si stopListening se pasa directamente a onClick={stopListening}, React/DOM envía un evento
  if ('nativeEvent' in arg || typeof arg.preventDefault === 'function') {
    return true;
  }
  if ('deliverPartial' in arg) {
    return Boolean(arg.deliverPartial);
  }
  return true;
}

export function normalizeComparableSpeech(text = '') {
  return String(text || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[|]/g, ' ')
    .replace(/[.,/#!$%^&*;:{}=\-_`~()¿?¡!"'«»„“]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeGermanPhoneticKey(text = '') {
  return normalizeComparableSpeech(text)
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue');
}

function stripLeadingGermanArticle(normalized = '') {
  return String(normalized || '').replace(/^(der|die|das|ein|eine)\s+/i, '').trim();
}

function expandShortWordVariants(target) {
  const clean = normalizeComparableSpeech(target);
  if (!clean) return { exact: [], phonetic: [] };

  const exactSet = new Set([clean]);
  const phoneticSet = new Set([normalizeGermanPhoneticKey(clean)]);

  const articleMatch = clean.match(/^(der|die|das|ein|eine)\s+(.+)$/i);
  const article = articleMatch ? articleMatch[1].toLowerCase() : null;
  const bare = articleMatch ? articleMatch[2].trim() : clean;

  if (bare && bare !== clean) {
    exactSet.add(bare);
    phoneticSet.add(normalizeGermanPhoneticKey(bare));
  }

  // Forma repetida para monosílabos ("Mai Mai")
  if (bare && !bare.includes(' ') && bare.length <= 4) {
    exactSet.add(`${bare} ${bare}`);
    phoneticSet.add(`${normalizeGermanPhoneticKey(bare)} ${normalizeGermanPhoneticKey(bare)}`);
  }

  const barePhonetic = normalizeGermanPhoneticKey(bare);
  const equivs = GERMAN_SHORT_WORD_EQUIVALENTS[barePhonetic];
  if (Array.isArray(equivs)) {
    for (const eq of equivs) {
      const eqPhon = normalizeGermanPhoneticKey(eq);
      phoneticSet.add(eqPhon);
      if (article) {
        phoneticSet.add(`${article} ${eqPhon}`);
      }
      if (!eqPhon.includes(' ') && eqPhon.length <= 4) {
        phoneticSet.add(`${eqPhon} ${eqPhon}`);
      }
    }
  }

  return {
    exact: Array.from(exactSet),
    phonetic: Array.from(phoneticSet),
  };
}

function buildExpectedVariantSets(expectedText) {
  const exact = new Set();
  const phonetic = new Set();
  if (!expectedText) return { exact, phonetic };

  const rawList = Array.isArray(expectedText) ? expectedText : [expectedText];
  for (const item of rawList) {
    const expanded = expandShortWordVariants(item);
    for (const ex of expanded.exact) exact.add(ex);
    for (const ph of expanded.phonetic) phonetic.add(ph);
  }
  return { exact, phonetic };
}

export function isShortWordTarget(expectedText) {
  if (!expectedText) return false;
  const primary = Array.isArray(expectedText) ? expectedText[0] : expectedText;
  const clean = stripLeadingGermanArticle(normalizeComparableSpeech(primary));
  if (!clean) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  return words.length === 1 && words[0].length <= 4;
}

export function inferArticleForWordObj(wordObj, baseWord = '') {
  const cleanDe = String(baseWord || wordObj?.de || '')
    .split('/')[0]
    .replace(/[|]/g, '')
    .trim();
  const explicit = cleanDe.match(/^(der|die|das)\s+/i);
  if (explicit) return explicit[1].toLowerCase();

  const typeStr = String(wordObj?.type || '');
  if (/\(masc\)|masculin|maskulin/i.test(typeStr)) return 'der';
  if (/\(fem\)|femenin|feminin/i.test(typeStr)) return 'die';
  if (/\(neut\)|neutr/i.test(typeStr)) return 'das';

  const example = String(wordObj?.exampleSentenceDe || '').trim();
  const bare = stripLeadingGermanArticle(normalizeComparableSpeech(cleanDe));
  if (example && bare) {
    const escaped = bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exMatch = example.match(new RegExp(`^(der|die|das)\\s+${escaped}\\b`, 'i'));
    if (exMatch) return exMatch[1].toLowerCase();
  }
  return null;
}

export function buildFlashcardPronunciationMeta(wordObj, deMainTitle = '') {
  const rawBase = String(deMainTitle || wordObj?.de || '')
    .split('/')[0]
    .replace(/[|]/g, '')
    .trim();
  const explicitArticle = rawBase.match(/^(der|die|das)\s+(.+)$/i);
  const bareWord = explicitArticle ? explicitArticle[2].trim() : rawBase;
  const inferredArticle = explicitArticle
    ? explicitArticle[1].toLowerCase()
    : inferArticleForWordObj(wordObj, rawBase);
  const withArticle = inferredArticle && bareWord ? `${inferredArticle} ${bareWord}` : null;

  const cleanBare = normalizeComparableSpeech(bareWord);
  const bareWords = cleanBare.split(/\s+/).filter(Boolean);
  const isShortWord = bareWords.length === 1 && bareWords[0].length <= 4;

  const pluralClean =
    wordObj?.plural && wordObj.plural !== '-' ? String(wordObj.plural).trim() : null;

  const singularTargets = Array.from(
    new Set(
      [
        rawBase,
        bareWord,
        withArticle,
        isShortWord && bareWord ? `${bareWord} ${bareWord}` : null,
      ].filter(Boolean)
    )
  );

  const expectedTargets = Array.from(
    new Set([...singularTargets, pluralClean].filter(Boolean))
  );

  const displayShort = bareWord || rawBase;
  let listeningHint = 'Escuchando… di la palabra';
  if (isShortWord && withArticle) {
    listeningHint = `Escuchando… di «${displayShort}» o «${withArticle}»`;
  } else if (isShortWord && displayShort) {
    listeningHint = `Escuchando… di «${displayShort}»`;
  }

  let emptyFallbackError = `No se captó voz para «${displayShort || 'la palabra'}». Acércate al micrófono e intenta de nuevo.`;
  if (isShortWord && withArticle) {
    emptyFallbackError = `No se captó «${displayShort}». Al ser muy corta, prueba diciendo «${withArticle}» o más cerca del micrófono.`;
  } else if (isShortWord && displayShort) {
    emptyFallbackError = `No se captó «${displayShort}». Al ser muy corta, prueba diciendo «${displayShort}, ${displayShort}» o más cerca del micrófono.`;
  }

  return {
    rawBase,
    bareWord,
    withArticle,
    isShortWord,
    singularTargets,
    expectedTargets,
    listeningHint,
    emptyFallbackError,
  };
}

export function selectBestSpeechMatch(alternatives, expectedText = null) {
  const list = (Array.isArray(alternatives) ? alternatives : [alternatives])
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
  if (list.length === 0) return '';
  if (!expectedText) return list[0];

  const { exact, phonetic } = buildExpectedVariantSets(expectedText);

  for (const candidate of list) {
    const clean = normalizeComparableSpeech(candidate);
    if (exact.has(clean)) {
      return candidate;
    }
  }

  for (const candidate of list) {
    const phon = normalizeGermanPhoneticKey(candidate);
    if (phonetic.has(phon)) {
      return candidate;
    }
  }

  return list[0];
}

export function matchesExpectedSpeech(spokenOrAlternatives, expectedText) {
  if (!expectedText) return false;
  const list = (Array.isArray(spokenOrAlternatives) ? spokenOrAlternatives : [spokenOrAlternatives])
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
  if (list.length === 0) return false;

  const { exact, phonetic } = buildExpectedVariantSets(expectedText);
  return list.some((candidate) => {
    const clean = normalizeComparableSpeech(candidate);
    if (exact.has(clean)) return true;
    const phon = normalizeGermanPhoneticKey(candidate);
    return phonetic.has(phon);
  });
}

export function resolveAdaptiveSilenceMs(normalizedText, explicitMs = null) {
  const custom = Number(explicitMs);
  if (Number.isFinite(custom) && custom >= 150) {
    return Math.min(5000, Math.round(custom));
  }
  const wordCount = String(normalizedText || '').split(/\s+/).filter(Boolean).length;
  return wordCount <= 2 ? DEFAULT_SHORT_SILENCE_MS : DEFAULT_LONG_SILENCE_MS;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapNativeSpeechErrorMessage(err, emptyErrorMessage = null) {
  const raw = String(err?.message ?? err ?? '').trim();
  if (raw === '0' || /no match|no speech input|didn't understand/i.test(raw)) {
    return emptyErrorMessage || 'No se escuchó voz en alemán con claridad. Intenta de nuevo.';
  }
  if (/permission/i.test(raw)) {
    return 'Permiso de micrófono denegado por el usuario.';
  }
  if (/busy/i.test(raw)) {
    return 'El micrófono estaba ocupado. Intenta tocar de nuevo en un instante.';
  }
  if (/not available|unavailable/i.test(raw)) {
    return 'El servicio de reconocimiento de voz no está disponible en este dispositivo.';
  }
  return 'No se pudo iniciar el micrófono en Android. Intenta de nuevo.';
}

/**
 * CRÍTICO ANDROID (@capacitor-community/speech-recognition@7.0.1):
 * En SpeechRecognition.java líneas 88-94, el método @PluginMethod stop(PluginCall)
 * invoca stopListening() pero NUNCA llama a call.resolve(), por lo que hacer
 * `await plugin.stop()` bloquea la promesa indefinidamente en dispositivos reales.
 * Esta función dispara stop() de forma segura y no bloqueante.
 */
function triggerPluginStopNonBlocking(plugin) {
  lastNativeStopAt = Date.now();
  if (!plugin || typeof plugin.stop !== 'function') return;
  try {
    const maybePromise = plugin.stop();
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {});
    }
  } catch {
    // Ignorar error síncrono al detener reconocedor inactivo
  }
}

async function checkPluginIsListeningSafe(plugin, timeoutMs = 250) {
  if (!plugin || typeof plugin.isListening !== 'function') return false;
  try {
    const res = await Promise.race([
      Promise.resolve(plugin.isListening()).catch(() => ({ listening: false })),
      delay(timeoutMs).then(() => ({ listening: false })),
    ]);
    return Boolean(res?.listening);
  } catch {
    return false;
  }
}

function removeListenerNonBlocking(handle) {
  if (!handle || typeof handle.remove !== 'function') return;
  try {
    const res = handle.remove();
    if (res && typeof res.catch === 'function') {
      res.catch(() => {});
    }
  } catch {
    // Handle ya eliminado
  }
}

/**
 * Controlador de sesión nativa `popup: false` para Android/iOS:
 * - Usa `maxResults: 5` y selecciona la mejor alternativa contra `expectedText` (incl. fonética de cortas).
 * - En `shortWordMode` (palabras de <= 4 letras), usa `partialResults: false` + `popup: false`
 *   para desactivar `DICTATION_MODE` en SpeechRecognition.java:170 y recibir directamente `onResults`
 *   completo con propagación inmediata de errores (`ERROR_NO_MATCH` / `ERROR_SPEECH_TIMEOUT`).
 * - Nunca bloquea en `plugin.stop()` (workaround de bug en plugin Capacitor v7.0.1).
 * - Libera foco de audio TTS (`stopAudio`), aplica cooldown anti-colisión y realiza 1 reintento anti-ocupado.
 */
export async function startNativeSpeechSession({
  plugin,
  stopAudio,
  language = 'de-DE',
  options = {},
  onTranscript,
  onResult,
  onError,
  onStateChange,
} = {}) {
  const usePopup = options?.popup === true;
  const expectedText = options?.expectedText ?? null;
  const autoStopOnMatch = options?.autoStopOnMatch !== false && Boolean(expectedText);
  const shortWordMode =
    !usePopup &&
    (options?.shortWordMode === true ||
      (options?.shortWordMode !== false && isShortWordTarget(expectedText)));

  const maxResults = Math.max(
    1,
    Math.min(10, Number(options?.maxResults) || DEFAULT_MAX_RESULTS)
  );
  const defaultMaxDuration = shortWordMode
    ? DEFAULT_SHORT_WORD_MAX_DURATION_MS
    : DEFAULT_MAX_DURATION_MS;
  const maxDurationMs = Math.max(
    300,
    Math.min(25000, Number(options?.maxDurationMs) || defaultMaxDuration)
  );
  const explicitSilenceMs = options?.silenceTimeoutMs ?? options?.silenceAfterSpeechMs ?? null;
  const endOfSpeechGraceMs = Math.max(
    20,
    Math.min(1200, Number(options?.endOfSpeechGraceMs) || DEFAULT_END_OF_SPEECH_GRACE_MS)
  );
  const manualStopGraceMs = Math.max(
    30,
    Math.min(1000, Number(options?.manualStopGraceMs) || DEFAULT_MANUAL_STOP_EMPTY_GRACE_MS)
  );
  const autoMatchDelayMs = Math.max(
    20,
    Math.min(1000, Number(options?.autoMatchDelayMs) || DEFAULT_AUTO_MATCH_DELAY_MS)
  );
  const cooldownMs = Math.max(
    0,
    Math.min(1000, options?.cooldownMs !== undefined ? Number(options.cooldownMs) : DEFAULT_COOLDOWN_MS)
  );
  const retryDelayMs = Math.max(
    20,
    Math.min(1500, options?.retryDelayMs !== undefined ? Number(options.retryDelayMs) : DEFAULT_RETRY_DELAY_MS)
  );
  const prematureStopMs = Math.max(
    50,
    Math.min(1500, options?.prematureStopMs !== undefined ? Number(options.prematureStopMs) : DEFAULT_PREMATURE_STOP_MS)
  );
  const emptyErrorMessage = options?.emptyErrorMessage || null;

  const finalizedRef = { current: false };
  const latestPartialRef = { current: '' };
  const latestAlternativesRef = { current: [] };
  const lastNormalizedPartialRef = { current: '' };
  const retryCountRef = { current: 0 };
  const manualStopWaitingRef = { current: false };

  let partialListener = null;
  let stateListener = null;
  let maxDurationTimer = null;
  let silenceTimer = null;
  let stoppedGraceTimer = null;
  let autoMatchTimer = null;
  let manualStopGraceTimer = null;
  let retryTimer = null;
  let attemptStartedAt = 0;

  const clearTimers = () => {
    if (maxDurationTimer) {
      clearTimeout(maxDurationTimer);
      maxDurationTimer = null;
    }
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
    if (stoppedGraceTimer) {
      clearTimeout(stoppedGraceTimer);
      stoppedGraceTimer = null;
    }
    if (autoMatchTimer) {
      clearTimeout(autoMatchTimer);
      autoMatchTimer = null;
    }
    if (manualStopGraceTimer) {
      clearTimeout(manualStopGraceTimer);
      manualStopGraceTimer = null;
    }
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const detachListeners = () => {
    const pListener = partialListener;
    const sListener = stateListener;
    partialListener = null;
    stateListener = null;
    removeListenerNonBlocking(pListener);
    removeListenerNonBlocking(sListener);
  };

  const finalizeSession = ({
    reason = 'auto',
    deliverPartial = true,
    explicitMatches = null,
    errorOverride = null,
  } = {}) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    manualStopWaitingRef.current = false;

    clearTimers();
    const resolvedAlternatives = Array.isArray(explicitMatches)
      ? explicitMatches.map((m) => String(m || '').trim()).filter(Boolean)
      : latestAlternativesRef.current;
    const bestFromAlternatives = selectBestSpeechMatch(resolvedAlternatives, expectedText);
    const finalText = String(bestFromAlternatives || latestPartialRef.current || '').trim();

    detachListeners();
    if (reason !== 'popup_resolved' && reason !== 'short_word_resolved') {
      triggerPluginStopNonBlocking(plugin);
    } else {
      lastNativeStopAt = Date.now();
    }

    onStateChange?.(false);

    if (!deliverPartial) return;

    if (finalText) {
      onTranscript?.(finalText);
      onResult?.(finalText, resolvedAlternatives.length > 0 ? resolvedAlternatives : [finalText]);
    } else {
      onError?.(
        errorOverride ||
          emptyErrorMessage ||
          'No se escuchó voz en alemán. Intenta acercarte al micrófono y hablar con claridad.'
      );
    }
  };

  const ensureNativeReadyBeforeStart = async () => {
    if (typeof stopAudio === 'function') {
      try {
        stopAudio();
      } catch {
        // Ignorar si no había audio activo
      }
    }

    const elapsedSinceStop = Date.now() - lastNativeStopAt;
    if (lastNativeStopAt > 0 && elapsedSinceStop < cooldownMs) {
      await delay(cooldownMs - elapsedSinceStop);
    }

    if (finalizedRef.current) return;

    const alreadyListening = await checkPluginIsListeningSafe(plugin);
    if (alreadyListening && !finalizedRef.current) {
      triggerPluginStopNonBlocking(plugin);
      if (cooldownMs > 0) {
        await delay(cooldownMs);
      }
    }
  };

  /**
   * MODO PALABRA CORTA (Android `popup: false` + `partialResults: false` + `maxResults: 5`):
   * Evita DICTATION_MODE=true en SpeechRecognition.java:170 y obtiene el arreglo completo de
   * `onResults` en la resolución directa de `plugin.start(...)`, con timeout realista (~6 s).
   */
  const launchShortWordSingleUtteranceAttempt = async () => {
    if (finalizedRef.current) return;
    clearTimers();
    detachListeners();

    await ensureNativeReadyBeforeStart();
    if (finalizedRef.current) return;

    attemptStartedAt = Date.now();

    maxDurationTimer = setTimeout(() => {
      finalizeSession({
        reason: 'short_word_timeout',
        deliverPartial: true,
        errorOverride: emptyErrorMessage,
      });
    }, maxDurationMs);

    try {
      const result = await plugin.start({
        language,
        maxResults,
        partialResults: false,
        popup: false,
      });

      if (finalizedRef.current) return;
      const matches = Array.isArray(result?.matches)
        ? result.matches.map((m) => String(m || '').trim()).filter(Boolean)
        : [];

      if (matches.length > 0) {
        latestAlternativesRef.current = matches;
        latestPartialRef.current = selectBestSpeechMatch(matches, expectedText);
        finalizeSession({
          reason: 'short_word_resolved',
          deliverPartial: true,
          explicitMatches: matches,
        });
      } else {
        finalizeSession({
          reason: 'short_word_empty',
          deliverPartial: true,
          errorOverride: emptyErrorMessage,
        });
      }
    } catch (startErr) {
      if (finalizedRef.current) return;
      const elapsed = Date.now() - attemptStartedAt;
      const rawMsg = String(startErr?.message ?? startErr ?? '');
      const isRetryableBusy = /busy|client|audio/i.test(rawMsg);
      const isPrematureEmpty = /no match|no speech input|0/i.test(rawMsg) && elapsed < prematureStopMs;

      if ((isRetryableBusy || isPrematureEmpty) && retryCountRef.current < 1) {
        retryCountRef.current += 1;
        clearTimers();
        triggerPluginStopNonBlocking(plugin);
        await delay(retryDelayMs);
        if (!finalizedRef.current) {
          await launchShortWordSingleUtteranceAttempt();
        }
        return;
      }

      finalizeSession({
        reason: 'short_word_error',
        deliverPartial: true,
        errorOverride: mapNativeSpeechErrorMessage(startErr, emptyErrorMessage),
      });
    }
  };

  const launchNoPopupStreamingAttempt = async () => {
    if (finalizedRef.current) return;
    clearTimers();
    detachListeners();

    await ensureNativeReadyBeforeStart();
    if (finalizedRef.current) return;

    attemptStartedAt = Date.now();

    partialListener = await plugin.addListener('partialResults', (data) => {
      if (finalizedRef.current) return;
      const matches = Array.isArray(data?.matches)
        ? data.matches.map((m) => String(m || '').trim()).filter(Boolean)
        : [];
      if (matches.length === 0) return;

      const bestText = selectBestSpeechMatch(matches, expectedText);
      const normalized = normalizeComparableSpeech(bestText);
      const isSameNormalized = Boolean(normalized) && normalized === lastNormalizedPartialRef.current;

      latestAlternativesRef.current = matches;
      latestPartialRef.current = bestText;
      onTranscript?.(bestText);

      // Si el usuario ya había pulsado Detener esperando un resultado tardío, entregar de inmediato
      if (manualStopWaitingRef.current) {
        finalizeSession({ reason: 'manual_stop_late_partial', deliverPartial: true });
        return;
      }

      // Si onEndOfSpeech ya había activado la ventana de gracia, este evento corresponde a onResults final
      if (stoppedGraceTimer) {
        clearTimeout(stoppedGraceTimer);
        stoppedGraceTimer = null;
        finalizeSession({ reason: 'final_results_after_stop', deliverPartial: true });
        return;
      }

      // Auto-cierre ultrarrápido cuando alguna de las alternativas coincide con el objetivo
      if (autoStopOnMatch && matchesExpectedSpeech(matches, expectedText)) {
        if (!autoMatchTimer) {
          if (silenceTimer) {
            clearTimeout(silenceTimer);
            silenceTimer = null;
          }
          autoMatchTimer = setTimeout(() => {
            finalizeSession({ reason: 'expected_match', deliverPartial: true });
          }, autoMatchDelayMs);
        }
        lastNormalizedPartialRef.current = normalized;
        return;
      }

      // NO reiniciar el temporizador de silencio si Android re-emite exactamente el mismo texto
      if (isSameNormalized && silenceTimer) {
        return;
      }

      lastNormalizedPartialRef.current = normalized;
      if (silenceTimer) clearTimeout(silenceTimer);
      const silenceMs = resolveAdaptiveSilenceMs(normalized, explicitSilenceMs);
      silenceTimer = setTimeout(() => {
        finalizeSession({ reason: 'silence_after_speech', deliverPartial: true });
      }, silenceMs);
    });

    stateListener = await plugin.addListener('listeningState', (state) => {
      if (finalizedRef.current) return;
      if (state?.status !== 'stopped') return;

      const elapsed = Date.now() - attemptStartedAt;
      const hasSpeech = Boolean(latestPartialRef.current.trim());

      // Corte prematuro (< 450 ms) sin audio: reintentar 1 vez de forma limpia en lugar de quedarse sordo
      if (!hasSpeech && !manualStopWaitingRef.current && elapsed < prematureStopMs && retryCountRef.current < 1) {
        retryCountRef.current += 1;
        clearTimers();
        detachListeners();
        triggerPluginStopNonBlocking(plugin);
        retryTimer = setTimeout(() => {
          launchNoPopupStreamingAttempt().catch((retryErr) => {
            finalizeSession({
              reason: 'retry_error',
              deliverPartial: true,
              errorOverride: mapNativeSpeechErrorMessage(retryErr, emptyErrorMessage),
            });
          });
        }, retryDelayMs);
        return;
      }

      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      if (stoppedGraceTimer) clearTimeout(stoppedGraceTimer);
      stoppedGraceTimer = setTimeout(() => {
        finalizeSession({ reason: 'listening_state_stopped', deliverPartial: true });
      }, endOfSpeechGraceMs);
    });

    maxDurationTimer = setTimeout(() => {
      finalizeSession({ reason: 'safety_timeout', deliverPartial: true });
    }, maxDurationMs);

    try {
      const immediateResult = await plugin.start({
        language,
        maxResults,
        partialResults: true,
        popup: false,
      });

      if (!finalizedRef.current && Array.isArray(immediateResult?.matches) && immediateResult.matches.length > 0) {
        const directMatches = immediateResult.matches.map((m) => String(m || '').trim()).filter(Boolean);
        const directBest = selectBestSpeechMatch(directMatches, expectedText);
        if (directBest) {
          latestAlternativesRef.current = directMatches;
          latestPartialRef.current = directBest;
          lastNormalizedPartialRef.current = normalizeComparableSpeech(directBest);
          onTranscript?.(directBest);
        }
      }
    } catch (startErr) {
      if (finalizedRef.current) return;
      const rawMsg = String(startErr?.message ?? startErr ?? '');
      const isRetryable = /busy|client|audio|0/i.test(rawMsg);
      if (isRetryable && retryCountRef.current < 1) {
        retryCountRef.current += 1;
        clearTimers();
        detachListeners();
        triggerPluginStopNonBlocking(plugin);
        await delay(retryDelayMs);
        if (!finalizedRef.current) {
          await launchNoPopupStreamingAttempt();
        }
        return;
      }
      finalizeSession({
        reason: 'start_error',
        deliverPartial: true,
        errorOverride: mapNativeSpeechErrorMessage(startErr, emptyErrorMessage),
      });
    }
  };

  try {
    const hasPermission = await plugin.checkPermissions();
    let isGranted =
      hasPermission?.speechRecognition === 'granted' ||
      hasPermission?.speechRecognition === true;

    if (!isGranted) {
      const request = await plugin.requestPermissions();
      isGranted =
        request?.speechRecognition === 'granted' ||
        request?.speechRecognition === true;
    }

    if (!isGranted) {
      finalizedRef.current = true;
      onError?.('Permiso de micrófono denegado por el usuario.');
      onStateChange?.(false);
      return null;
    }

    onStateChange?.(true);

    if (usePopup) {
      if (typeof stopAudio === 'function') {
        try {
          stopAudio();
        } catch {
          // Ignorar
        }
      }
      const popupResult = await plugin.start({
        language,
        maxResults,
        prompt: options?.prompt || 'Habla en alemán',
        partialResults: false,
        popup: true,
      });
      const matches = Array.isArray(popupResult?.matches) ? popupResult.matches : [];
      finalizeSession({
        reason: 'popup_resolved',
        deliverPartial: true,
        explicitMatches: matches,
      });
      return null;
    }

    const controllerHandle = {
      isActive: () => !finalizedRef.current,
      getLatestTranscript: () => latestPartialRef.current,
      stop: async (maybeOptions) => {
        if (finalizedRef.current) return;
        const deliverPartial = resolveDeliverPartialOption(maybeOptions);

        if (!deliverPartial) {
          finalizeSession({ reason: 'manual_cancel', deliverPartial: false });
          return;
        }

        // Entrega INMEDIATA si ya hay texto capturado (cero espera a Android)
        if (latestPartialRef.current.trim()) {
          finalizeSession({ reason: 'manual_stop_immediate', deliverPartial: true });
          return;
        }

        // Si estaba vacío al pulsar Detener, detener el reconocedor y dar 350 ms por si llega resultado tardío
        if (manualStopWaitingRef.current) return;
        manualStopWaitingRef.current = true;
        if (silenceTimer) {
          clearTimeout(silenceTimer);
          silenceTimer = null;
        }
        triggerPluginStopNonBlocking(plugin);

        await new Promise((resolve) => {
          manualStopGraceTimer = setTimeout(() => {
            finalizeSession({ reason: 'manual_stop_empty', deliverPartial: true });
            resolve();
          }, manualStopGraceMs);
        });
      },
    };

    if (shortWordMode) {
      // En modo palabra corta, `plugin.start()` espera hasta `onResults`, así que devolvemos el
      // handle inmediatamente para que el usuario pueda pulsar Detener mientras habla.
      launchShortWordSingleUtteranceAttempt().catch((err) => {
        finalizeSession({
          reason: 'short_word_unhandled',
          deliverPartial: true,
          errorOverride: mapNativeSpeechErrorMessage(err, emptyErrorMessage),
        });
      });
      return controllerHandle;
    }

    await launchNoPopupStreamingAttempt();

    if (finalizedRef.current) {
      return null;
    }

    return controllerHandle;
  } catch (err) {
    if (!finalizedRef.current) {
      finalizeSession({
        reason: 'fatal_error',
        deliverPartial: true,
        errorOverride: mapNativeSpeechErrorMessage(err, emptyErrorMessage),
      });
    }
    return null;
  }
}
