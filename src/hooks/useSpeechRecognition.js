import { useState, useCallback, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { stopCurrentAudio } from '../services/aiAudioService';
import {
  resolveDeliverPartialOption,
  startNativeSpeechSession,
} from '../utils/nativeSpeechController';

export { startNativeSpeechSession, resolveDeliverPartialOption };

const IOS_SPEECH_UNAVAILABLE_MSG =
  'El reconocimiento de voz no está disponible en este navegador iOS; puedes continuar estudiando con el audio y las tarjetas';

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
  const webCallbackRef = useRef(null);
  const nativeSessionRef = useRef(null);
  const sessionSeqRef = useRef(0);

  const stopListening = useCallback(async (maybeOptions) => {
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
          } else if (!pendingText && !webFinalizedRef.current) {
            webFinalizedRef.current = true;
            setError('No se escuchó voz en alemán. Intenta acercarte al micrófono y hablar con claridad.');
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
      sessionSeqRef.current += 1;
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
      if (nativeSessionRef.current?.isActive()) {
        await nativeSessionRef.current.stop({ deliverPartial: false });
        nativeSessionRef.current = null;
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
          onResult: (finalText) => {
            if (mySeq !== sessionSeqRef.current) return;
            nativeSessionRef.current = null;
            if (typeof onResultCallback === 'function') {
              onResultCallback(finalText);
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
