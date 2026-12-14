import { useState, useCallback, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

const IOS_SPEECH_UNAVAILABLE_MSG =
  'El reconocimiento de voz no está disponible en este navegador iOS; puedes continuar estudiando con el audio y las tarjetas';

const DEFAULT_MAX_DURATION_MS = 13500;
const DEFAULT_SILENCE_AFTER_SPEECH_MS = 2100;
const DEFAULT_END_OF_SPEECH_GRACE_MS = 320;

function isIOSBrowser() {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function mapNativeSpeechErrorMessage(err) {
  const raw = String(err?.message ?? err ?? '').trim();
  if (
    raw === '0' ||
    /no match|no speech input|didn't understand/i.test(raw)
  ) {
    return 'No se entendió con claridad. Intenta hablar más cerca del micrófono.';
  }
  if (/permission/i.test(raw)) {
    return 'Permiso de micrófono denegado por el usuario.';
  }
  if (/busy/i.test(raw)) {
    return 'El micrófono se está preparando. Intenta de nuevo en un instante.';
  }
  if (/not available|unavailable/i.test(raw)) {
    return 'El servicio de reconocimiento de voz no está disponible en este dispositivo.';
  }
  return 'No se pudo iniciar el micrófono en Android.';
}

/**
 * Ejecuta una sesión nativa de reconocimiento de voz en Android/iOS sin ventana modal bloqueante
 * (`popup: false` por defecto), gestionando `partialResults`, `listeningState`, debounce tras habla,
 * temporizador de seguridad y entrega única garantizada (`finalizedRef`).
 */
export async function startNativeSpeechSession({
  plugin = SpeechRecognition,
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
  const silenceAfterSpeechMs = Math.max(
    150,
    Math.min(5000, Number(options?.silenceAfterSpeechMs) || DEFAULT_SILENCE_AFTER_SPEECH_MS)
  );
  const endOfSpeechGraceMs = Math.max(
    20,
    Math.min(1200, Number(options?.endOfSpeechGraceMs) || DEFAULT_END_OF_SPEECH_GRACE_MS)
  );

  const finalizedRef = { current: false };
  const latestPartialRef = { current: '' };

  let partialListener = null;
  let stateListener = null;
  let maxDurationTimer = null;
  let silenceTimer = null;
  let stoppedGraceTimer = null;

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
  };

  const removeListeners = async () => {
    const pListener = partialListener;
    const sListener = stateListener;
    partialListener = null;
    stateListener = null;

    if (pListener && typeof pListener.remove === 'function') {
      try {
        await pListener.remove();
      } catch {
        // Listener ya removido
      }
    }
    if (sListener && typeof sListener.remove === 'function') {
      try {
        await sListener.remove();
      } catch {
        // Listener ya removido
      }
    }
  };

  const finalizeSession = async ({
    reason = 'auto',
    deliverPartial = true,
    explicitText = null,
  } = {}) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;

    clearTimers();
    const finalText = String(explicitText ?? latestPartialRef.current ?? '').trim();

    await removeListeners();
    if (reason !== 'popup_resolved') {
      try {
        await plugin.stop();
      } catch {
        // El reconocedor ya estaba detenido
      }
    }

    onStateChange?.(false);

    if (!deliverPartial) return;

    if (finalText) {
      onTranscript?.(finalText);
      onResult?.(finalText);
    } else {
      onError?.('No se detectó voz en alemán. Toca el micrófono e intenta hablar con claridad.');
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
      const popupResult = await plugin.start({
        language,
        maxResults: 1,
        prompt: options?.prompt || 'Habla en alemán',
        partialResults: false,
        popup: true,
      });
      const text = popupResult?.matches?.[0]?.trim() || '';
      await finalizeSession({
        reason: 'popup_resolved',
        deliverPartial: true,
        explicitText: text,
      });
      return null;
    }

    // Registrar listeners ANTES de SpeechRecognition.start() con popup: false
    partialListener = await plugin.addListener('partialResults', (data) => {
      if (finalizedRef.current) return;
      const candidate = data?.matches?.[0];
      const text = typeof candidate === 'string' ? candidate.trim() : '';
      if (!text) return;

      latestPartialRef.current = text;
      onTranscript?.(text);

      // Si onEndOfSpeech ya había activado la ventana de gracia, este evento corresponde a onResults final
      if (stoppedGraceTimer) {
        clearTimeout(stoppedGraceTimer);
        stoppedGraceTimer = null;
        finalizeSession({ reason: 'final_results_after_stop', deliverPartial: true });
        return;
      }

      if (silenceTimer) clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => {
        finalizeSession({ reason: 'silence_after_speech', deliverPartial: true });
      }, silenceAfterSpeechMs);
    });

    stateListener = await plugin.addListener('listeningState', (state) => {
      if (finalizedRef.current) return;
      if (state?.status === 'stopped') {
        if (silenceTimer) {
          clearTimeout(silenceTimer);
          silenceTimer = null;
        }
        if (stoppedGraceTimer) clearTimeout(stoppedGraceTimer);
        stoppedGraceTimer = setTimeout(() => {
          finalizeSession({ reason: 'listening_state_stopped', deliverPartial: true });
        }, endOfSpeechGraceMs);
      }
    });

    maxDurationTimer = setTimeout(() => {
      finalizeSession({ reason: 'safety_timeout', deliverPartial: true });
    }, maxDurationMs);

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
        onTranscript?.(directMatch);
      }
    }

    return {
      isActive: () => !finalizedRef.current,
      getLatestTranscript: () => latestPartialRef.current,
      stop: async ({ deliverPartial = true } = {}) => {
        await finalizeSession({ reason: 'manual_stop', deliverPartial });
      },
    };
  } catch (err) {
    if (!finalizedRef.current) {
      finalizedRef.current = true;
      clearTimers();
      await removeListeners();
      try {
        await plugin.stop();
      } catch {
        // Ignorar error secundario al limpiar
      }
      onError?.(mapNativeSpeechErrorMessage(err));
      onStateChange?.(false);
    }
    return null;
  }
}

export const useSpeechRecognition = (targetLanguage = 'de-DE') => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);

  const webRecognitionRef = useRef(null);
  const webFinalizedRef = useRef(false);
  const webLatestTranscriptRef = useRef('');
  const webCallbackRef = useRef(null);
  const nativeSessionRef = useRef(null);

  const stopListening = useCallback(async (maybeOptions) => {
    // Si se invoca directamente desde onClick={stopListening}, maybeOptions es un SyntheticEvent
    const deliverPartial =
      maybeOptions && typeof maybeOptions === 'object' && 'deliverPartial' in maybeOptions
        ? Boolean(maybeOptions.deliverPartial)
        : true;

    if (Capacitor.isNativePlatform()) {
      const session = nativeSessionRef.current;
      nativeSessionRef.current = null;
      if (session && session.isActive()) {
        await session.stop({ deliverPartial });
      } else {
        setIsListening(false);
      }
      return;
    }

    const recognition = webRecognitionRef.current;
    if (recognition) {
      webRecognitionRef.current = null;
      try {
        if (!deliverPartial) {
          webFinalizedRef.current = true;
          recognition.abort();
        } else {
          recognition.stop();
          const pendingText = webLatestTranscriptRef.current.trim();
          if (pendingText && !webFinalizedRef.current) {
            webFinalizedRef.current = true;
            setTranscript(pendingText);
            webCallbackRef.current?.(pendingText);
          }
        }
      } catch {
        // El reconocimiento web ya había finalizado
      }
    }
    setIsListening(false);
  }, []);

  useEffect(() => {
    return () => {
      const session = nativeSessionRef.current;
      nativeSessionRef.current = null;
      if (session && session.isActive()) {
        session.stop({ deliverPartial: false }).catch(() => {});
      }
      if (webRecognitionRef.current) {
        try {
          webFinalizedRef.current = true;
          webRecognitionRef.current.abort();
        } catch {
          // Limpieza segura al desmontar
        }
        webRecognitionRef.current = null;
      }
    };
  }, []);

  const startListening = useCallback(
    async (onResultCallback, options = {}) => {
      // Si había una sesión previa activa en esta misma instancia, cerrarla sin evaluar
      if (nativeSessionRef.current?.isActive()) {
        await nativeSessionRef.current.stop({ deliverPartial: false });
        nativeSessionRef.current = null;
      }

      setError(null);
      setTranscript('');

      if (Capacitor.isNativePlatform()) {
        setIsListening(true);
        const session = await startNativeSpeechSession({
          plugin: SpeechRecognition,
          language: targetLanguage,
          options,
          onTranscript: (liveText) => setTranscript(liveText),
          onResult: (finalText) => {
            nativeSessionRef.current = null;
            if (typeof onResultCallback === 'function') {
              onResultCallback(finalText);
            }
          },
          onError: (friendlyMsg) => {
            nativeSessionRef.current = null;
            setError(friendlyMsg);
          },
          onStateChange: (active) => {
            setIsListening(active);
            if (!active) {
              nativeSessionRef.current = null;
            }
          },
        });
        nativeSessionRef.current = session;
        return;
      }

      const WebSpeechRecognition =
        typeof window !== 'undefined'
          ? window.SpeechRecognition || window.webkitSpeechRecognition
          : null;
      const onIOS = isIOSBrowser();

      if (!WebSpeechRecognition) {
        setError(
          onIOS
            ? IOS_SPEECH_UNAVAILABLE_MSG
            : 'El reconocimiento de voz no está soportado en este navegador.'
        );
        setIsListening(false);
        return;
      }

      setIsListening(true);
      webFinalizedRef.current = false;
      webLatestTranscriptRef.current = '';
      webCallbackRef.current = typeof onResultCallback === 'function' ? onResultCallback : null;

      const recognition = new WebSpeechRecognition();
      recognition.lang = targetLanguage;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      webRecognitionRef.current = recognition;

      recognition.onresult = (event) => {
        let interimTranscript = '';
        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcriptText = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcriptText;
          } else {
            interimTranscript += transcriptText;
          }
        }
        if (interimTranscript) {
          webLatestTranscriptRef.current = interimTranscript;
          setTranscript(interimTranscript);
        }
        if (finalTranscript) {
          const cleanFinal = finalTranscript.trim();
          webLatestTranscriptRef.current = cleanFinal;
          setTranscript(cleanFinal);
          if (!webFinalizedRef.current && cleanFinal) {
            webFinalizedRef.current = true;
            if (onResultCallback) {
              onResultCallback(cleanFinal);
            }
          }
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'aborted' && webFinalizedRef.current) {
          setIsListening(false);
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError(
            onIOS
              ? IOS_SPEECH_UNAVAILABLE_MSG
              : 'Micrófono bloqueado. Verifica los permisos del navegador.'
          );
        } else {
          setError(event.error);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      try {
        recognition.start();
      } catch {
        setError(
          onIOS
            ? IOS_SPEECH_UNAVAILABLE_MSG
            : 'No se pudo iniciar el micrófono en este navegador.'
        );
        setIsListening(false);
      }
    },
    [targetLanguage]
  );

  return { isListening, transcript, error, startListening, stopListening };
};
