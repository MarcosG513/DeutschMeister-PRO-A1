const DEFAULT_MAX_DURATION_MS = 13500;
const DEFAULT_SHORT_SILENCE_MS = 1100;
const DEFAULT_LONG_SILENCE_MS = 1900;
const DEFAULT_END_OF_SPEECH_GRACE_MS = 320;
const DEFAULT_MANUAL_STOP_EMPTY_GRACE_MS = 350;
const DEFAULT_AUTO_MATCH_DELAY_MS = 300;
const DEFAULT_COOLDOWN_MS = 250;
const DEFAULT_RETRY_DELAY_MS = 300;
const DEFAULT_PREMATURE_STOP_MS = 450;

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

export function matchesExpectedSpeech(spokenText, expectedText) {
  const cleanSpoken = normalizeComparableSpeech(spokenText);
  if (!cleanSpoken || !expectedText) return false;
  const rawList = Array.isArray(expectedText) ? expectedText : [expectedText];
  const candidates = [];

  for (const item of rawList) {
    const clean = normalizeComparableSpeech(item);
    if (!clean) continue;
    candidates.push(clean);
    const withoutArticle = clean.replace(/^(der|die|das|ein|eine)\s+/i, '').trim();
    if (withoutArticle && withoutArticle !== clean) {
      candidates.push(withoutArticle);
    }
  }

  return candidates.some((target) => target === cleanSpoken);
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

function mapNativeSpeechErrorMessage(err) {
  const raw = String(err?.message ?? err ?? '').trim();
  if (raw === '0' || /no match|no speech input|didn't understand/i.test(raw)) {
    return 'No se escuchó voz en alemán con claridad. Intenta de nuevo.';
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
 * - Nunca bloquea en `plugin.stop()` (workaround de bug en plugin Capacitor v7.0.1).
 * - Libera foco de audio TTS (`stopAudio`), aplica cooldown anti-colisión y verifica `isListening()`.
 * - Ignora parciales repetidos idénticos al programar el temporizador de silencio.
 * - Soporta cierre rápido (`~300 ms`) cuando coincide con `expectedText` (`autoStopOnMatch`).
 * - Realiza 1 reintento limpio si el reconocedor está ocupado o se corta prematuramente (< 450 ms) sin audio.
 * - Entrega inmediata del texto capturado al pulsar Detener, o espera breve (350 ms) si aún está vacío.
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
  const maxDurationMs = Math.max(
    300,
    Math.min(25000, Number(options?.maxDurationMs) || DEFAULT_MAX_DURATION_MS)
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
  const expectedText = options?.expectedText ?? null;
  const autoStopOnMatch = options?.autoStopOnMatch !== false && Boolean(expectedText);

  const finalizedRef = { current: false };
  const latestPartialRef = { current: '' };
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
    explicitText = null,
    errorOverride = null,
  } = {}) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    manualStopWaitingRef.current = false;

    clearTimers();
    const finalText = String(explicitText ?? latestPartialRef.current ?? '').trim();

    detachListeners();
    if (reason !== 'popup_resolved') {
      triggerPluginStopNonBlocking(plugin);
    }

    onStateChange?.(false);

    if (!deliverPartial) return;

    if (finalText) {
      onTranscript?.(finalText);
      onResult?.(finalText);
    } else {
      onError?.(
        errorOverride ||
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

  const launchNoPopupAttempt = async () => {
    if (finalizedRef.current) return;
    clearTimers();
    detachListeners();

    await ensureNativeReadyBeforeStart();
    if (finalizedRef.current) return;

    attemptStartedAt = Date.now();

    partialListener = await plugin.addListener('partialResults', (data) => {
      if (finalizedRef.current) return;
      const candidate = data?.matches?.[0];
      const text = typeof candidate === 'string' ? candidate.trim() : '';
      if (!text) return;

      const normalized = normalizeComparableSpeech(text);
      const isSameNormalized = Boolean(normalized) && normalized === lastNormalizedPartialRef.current;

      latestPartialRef.current = text;
      onTranscript?.(text);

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

      // Auto-cierre ultrarrápido en flashcards/frases cuando el parcial coincide con el objetivo
      if (autoStopOnMatch && matchesExpectedSpeech(text, expectedText)) {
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
          launchNoPopupAttempt().catch((retryErr) => {
            finalizeSession({
              reason: 'retry_error',
              deliverPartial: true,
              errorOverride: mapNativeSpeechErrorMessage(retryErr),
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
        maxResults: 1,
        partialResults: true,
        popup: false,
      });

      if (!finalizedRef.current && immediateResult?.matches?.length > 0) {
        const directMatch = String(immediateResult.matches[0] || '').trim();
        if (directMatch) {
          latestPartialRef.current = directMatch;
          lastNormalizedPartialRef.current = normalizeComparableSpeech(directMatch);
          onTranscript?.(directMatch);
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
          await launchNoPopupAttempt();
        }
        return;
      }
      finalizeSession({
        reason: 'start_error',
        deliverPartial: true,
        errorOverride: mapNativeSpeechErrorMessage(startErr),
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
        maxResults: 1,
        prompt: options?.prompt || 'Habla en alemán',
        partialResults: false,
        popup: true,
      });
      const text = popupResult?.matches?.[0]?.trim() || '';
      finalizeSession({
        reason: 'popup_resolved',
        deliverPartial: true,
        explicitText: text,
      });
      return null;
    }

    await launchNoPopupAttempt();

    if (finalizedRef.current) {
      return null;
    }

    return {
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
  } catch (err) {
    if (!finalizedRef.current) {
      finalizeSession({
        reason: 'fatal_error',
        deliverPartial: true,
        errorOverride: mapNativeSpeechErrorMessage(err),
      });
    }
    return null;
  }
}
