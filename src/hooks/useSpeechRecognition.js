import { useState, useCallback, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { stopCurrentAudio } from '../services/aiAudioService';
import {
  isShortWordTarget,
  matchesExpectedSpeech,
  resolveDeliverPartialOption,
  selectBestSpeechMatch,
  startNativeSpeechSession,
} from '../utils/nativeSpeechController';

export { startNativeSpeechSession, resolveDeliverPartialOption };

const IOS_SPEECH_UNAVAILABLE_MSG =
  'El reconocimiento de voz no está disponible en este navegador iOS; puedes continuar estudiando con el audio y las tarjetas';

const DEFAULT_EMPTY_SPEECH_MSG =
  'No se escuchó voz en alemán. Intenta acercarte al micrófono y hablar con claridad.';

function isIOSBrowser() {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export const useSpeechRecognition = (targetLanguage = 'de-DE') => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);

  const webRecognitionRef = useRef(null);
  const webFinalizedRef = useRef(false);
  const webLatestTranscriptRef = useRef('');
  const webLatestAlternativesRef = useRef([]);
  const webCallbackRef = useRef(null);
  const webEmptyMsgRef = useRef(DEFAULT_EMPTY_SPEECH_MSG);
  const webWatchdogTimerRef = useRef(null);
  const webAutoMatchTimerRef = useRef(null);
  const nativeSessionRef = useRef(null);
  const sessionSeqRef = useRef(0);

  const clearWebTimers = useCallback(() => {
    if (webWatchdogTimerRef.current) {
      clearTimeout(webWatchdogTimerRef.current);
      webWatchdogTimerRef.current = null;
    }
    if (webAutoMatchTimerRef.current) {
      clearTimeout(webAutoMatchTimerRef.current);
      webAutoMatchTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(
    async (maybeOptions) => {
      const deliverPartial = resolveDeliverPartialOption(maybeOptions);

      if (Capacitor.isNativePlatform()) {
        const session = nativeSessionRef.current;
        nativeSessionRef.current = null;
        if (session && session.isActive()) {
          await session.stop({ deliverPartial });
        } else {
          // Cancela una sesión nativa que todavía estaba en cooldown/arranque
          sessionSeqRef.current += 1;
          setIsListening(false);
        }
        return;
      }

      clearWebTimers();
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
              const alts =
                webLatestAlternativesRef.current.length > 0
                  ? webLatestAlternativesRef.current
                  : [pendingText];
              webCallbackRef.current?.(pendingText, alts);
            } else if (!pendingText && !webFinalizedRef.current) {
              webFinalizedRef.current = true;
              setError(webEmptyMsgRef.current || DEFAULT_EMPTY_SPEECH_MSG);
            }
          }
        } catch {
          // El reconocimiento web ya había finalizado
        }
      }
      setIsListening(false);
    },
    [clearWebTimers]
  );

  useEffect(() => {
    return () => {
      sessionSeqRef.current += 1;
      clearWebTimers();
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
  }, [clearWebTimers]);

  const startListening = useCallback(
    async (onResultCallback, options = {}) => {
      if (nativeSessionRef.current?.isActive()) {
        await nativeSessionRef.current.stop({ deliverPartial: false });
        nativeSessionRef.current = null;
      }
      clearWebTimers();
      if (webRecognitionRef.current) {
        try {
          webFinalizedRef.current = true;
          webRecognitionRef.current.abort();
        } catch {
          // Ignorar sesión web anterior
        }
        webRecognitionRef.current = null;
      }

      const mySeq = ++sessionSeqRef.current;
      setError(null);
      setTranscript('');

      if (Capacitor.isNativePlatform()) {
        setIsListening(true);
        const session = await startNativeSpeechSession({
          plugin: SpeechRecognition,
          stopAudio: stopCurrentAudio,
          language: targetLanguage,
          options,
          onTranscript: (liveText) => {
            if (mySeq !== sessionSeqRef.current) return;
            setTranscript(liveText);
          },
          onResult: (finalText, alternatives = []) => {
            if (mySeq !== sessionSeqRef.current) return;
            nativeSessionRef.current = null;
            if (typeof onResultCallback === 'function') {
              onResultCallback(finalText, alternatives);
            }
          },
          onError: (friendlyMsg) => {
            if (mySeq !== sessionSeqRef.current) return;
            nativeSessionRef.current = null;
            setError(friendlyMsg);
          },
          onStateChange: (active) => {
            if (mySeq !== sessionSeqRef.current) return;
            setIsListening(active);
            if (!active) {
              nativeSessionRef.current = null;
            }
          },
        });
        if (mySeq === sessionSeqRef.current) {
          nativeSessionRef.current = session;
        } else if (session?.isActive()) {
          session.stop({ deliverPartial: false }).catch(() => {});
        }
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

      stopCurrentAudio();
      const expectedText = options?.expectedText ?? null;
      const autoStopOnMatch = options?.autoStopOnMatch !== false && Boolean(expectedText);
      const shortWordMode =
        options?.shortWordMode === true ||
        (options?.shortWordMode !== false && isShortWordTarget(expectedText));
      const maxAlternatives = Math.max(1, Math.min(10, Number(options?.maxAlternatives) || 5));
      const webMaxDurationMs = Math.max(
        1000,
        Math.min(25000, Number(options?.maxDurationMs) || (shortWordMode ? 6000 : 13500))
      );
      const emptyMsg = options?.emptyErrorMessage || DEFAULT_EMPTY_SPEECH_MSG;

      setIsListening(true);
      webFinalizedRef.current = false;
      webLatestTranscriptRef.current = '';
      webLatestAlternativesRef.current = [];
      webCallbackRef.current = typeof onResultCallback === 'function' ? onResultCallback : null;
      webEmptyMsgRef.current = emptyMsg;

      const recognition = new WebSpeechRecognition();
      recognition.lang = targetLanguage;
      recognition.interimResults = true;
      recognition.maxAlternatives = maxAlternatives;
      webRecognitionRef.current = recognition;

      const finalizeWebSuccess = (bestText, alternatives = []) => {
        if (webFinalizedRef.current || mySeq !== sessionSeqRef.current) return;
        webFinalizedRef.current = true;
        clearWebTimers();
        const clean = String(bestText || '').trim();
        const cleanAlts = Array.isArray(alternatives) && alternatives.length > 0 ? alternatives : [clean];
        webLatestTranscriptRef.current = clean;
        webLatestAlternativesRef.current = cleanAlts;
        setTranscript(clean);
        setIsListening(false);
        try {
          recognition.stop();
        } catch {
          // Ya detenido
        }
        if (typeof onResultCallback === 'function') {
          onResultCallback(clean, cleanAlts);
        }
      };

      webWatchdogTimerRef.current = setTimeout(() => {
        if (webFinalizedRef.current || mySeq !== sessionSeqRef.current) return;
        const pending = webLatestTranscriptRef.current.trim();
        if (pending) {
          finalizeWebSuccess(pending, webLatestAlternativesRef.current);
          return;
        }
        webFinalizedRef.current = true;
        clearWebTimers();
        setError(emptyMsg);
        setIsListening(false);
        try {
          recognition.abort();
        } catch {
          // Ya cerrado
        }
      }, webMaxDurationMs);

      recognition.onresult = (event) => {
        if (webFinalizedRef.current || mySeq !== sessionSeqRef.current) return;

        let interimTranscript = '';
        let finalAlternatives = [];
        const interimAlternatives = [];

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const chunkAlts = [];
          for (let j = 0; j < res.length; j++) {
            const altText = String(res[j]?.transcript || '').trim();
            if (altText) chunkAlts.push(altText);
          }
          if (res.isFinal) {
            if (finalAlternatives.length === 0) {
              finalAlternatives = chunkAlts;
            } else {
              finalAlternatives = finalAlternatives.map((prev, idx) =>
                `${prev} ${chunkAlts[idx] || chunkAlts[0] || ''}`.trim()
              );
            }
          } else if (chunkAlts.length > 0) {
            interimAlternatives.push(...chunkAlts);
            interimTranscript += `${interimTranscript ? ' ' : ''}${chunkAlts[0]}`;
          }
        }

        if (finalAlternatives.length > 0) {
          const bestFinal = selectBestSpeechMatch(finalAlternatives, expectedText);
          if (bestFinal) {
            finalizeWebSuccess(bestFinal, finalAlternatives);
          }
          return;
        }

        if (interimAlternatives.length > 0 || interimTranscript) {
          const altsPool = interimAlternatives.length > 0 ? interimAlternatives : [interimTranscript.trim()];
          const bestInterim = selectBestSpeechMatch(altsPool, expectedText);
          webLatestTranscriptRef.current = bestInterim;
          webLatestAlternativesRef.current = altsPool;
          setTranscript(bestInterim);

          if (autoStopOnMatch && matchesExpectedSpeech(altsPool, expectedText)) {
            if (!webAutoMatchTimerRef.current) {
              webAutoMatchTimerRef.current = setTimeout(() => {
                finalizeWebSuccess(
                  webLatestTranscriptRef.current || bestInterim,
                  webLatestAlternativesRef.current.length > 0 ? webLatestAlternativesRef.current : altsPool
                );
              }, 250);
            }
          }
        }
      };

      recognition.onerror = (event) => {
        if (mySeq !== sessionSeqRef.current) return;
        clearWebTimers();
        if (event.error === 'aborted' && webFinalizedRef.current) {
          setIsListening(false);
          return;
        }
        webFinalizedRef.current = true;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError(
            onIOS
              ? IOS_SPEECH_UNAVAILABLE_MSG
              : 'Micrófono bloqueado. Verifica los permisos del navegador.'
          );
        } else if (event.error === 'no-speech' || event.error === 'nomatch' || event.error === 'no-match') {
          setError(emptyMsg);
        } else {
          setError(emptyMsg);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        if (mySeq !== sessionSeqRef.current) return;
        clearWebTimers();
        webRecognitionRef.current = null;
        if (!webFinalizedRef.current) {
          const pending = webLatestTranscriptRef.current.trim();
          if (pending) {
            finalizeWebSuccess(pending, webLatestAlternativesRef.current);
            return;
          }
          webFinalizedRef.current = true;
          setError(emptyMsg);
        }
        setIsListening(false);
      };

      try {
        recognition.start();
      } catch {
        clearWebTimers();
        webFinalizedRef.current = true;
        setError(
          onIOS
            ? IOS_SPEECH_UNAVAILABLE_MSG
            : 'No se pudo iniciar el micrófono en este navegador.'
        );
        setIsListening(false);
      }
    },
    [targetLanguage, clearWebTimers]
  );

  return { isListening, transcript, error, startListening, stopListening };
};
