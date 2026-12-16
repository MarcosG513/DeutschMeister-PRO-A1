import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  RotateCcw,
  Sparkles,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useCallSpeechCapture } from '../../hooks/useCallSpeechCapture';
import {
  clearEphemeralCallAudioRamCache,
  createPrewarmedCallAudioElement,
  getSavedPlaybackSpeed,
  playTextOnPrewarmedAudio,
  setSavedPlaybackSpeed,
  stopCurrentAudio,
  stopPrewarmedCallAudio,
} from '../../services/aiAudioService';
import {
  recordSkillEvidence,
  recordSpeakingSeconds,
} from '../../utils/helpers';
import { isValidGermanSpokenInput } from '../../utils/realTelemetryEngine';
import {
  computeGermanThinkingIndex,
  computeLocalFluencyMetrics,
} from '../../utils/oralImmersionEngine';

const SPEED_OPTIONS = [0.75, 0.85, 1];
const DEBOUNCE_OPTIONS = [
  { ms: 1200, label: 'Rápido (1.2s)' },
  { ms: 1600, label: 'Normal (1.6s)' },
  { ms: 2200, label: 'Pausado (2.2s)' },
];

export default function CallModeStage({
  scenario,
  messages = [],
  setMessages,
  missionsStatus = [],
  onRunTurn,
  onSimplifyAiReply,
  onHangupAndEvaluate,
  onExitScenario,
}) {
  const [callPhase, setCallPhase] = useState('precall'); // 'precall' | 'connecting' | 'ai_speaking' | 'listening' | 'processing' | 'offline'
  const [playbackSpeed, setPlaybackSpeed] = useState(() => getSavedPlaybackSpeed());
  const [silenceDebounceMs, setSilenceDebounceMs] = useState(1600);
  const [showEsSubtitle, setShowEsSubtitle] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [statusError, setStatusError] = useState(null);
  const [isSimplifyingDe, setIsSimplifyingDe] = useState(false);
  const [simplifiedTurn, setSimplifiedTurn] = useState(null);
  const [userTurnsCount, setUserTurnsCount] = useState(0);
  const [spanishHintsUsed, setSpanishHintsUsed] = useState(0);
  const [slowReplaysUsed, setSlowReplaysUsed] = useState(0);
  const [simpleGermanUsed, setSimpleGermanUsed] = useState(0);

  const callAudioRef = useRef(null);
  const ttsAbortRef = useRef(null);
  const turnAbortRef = useRef(null);
  const echoGuardTimerRef = useRef(null);
  const activeCallRef = useRef(false);
  const unflushedSpeakingSecRef = useRef(0);
  const totalCallSecondsRef = useRef(0);
  const aiTurnEndedAtRef = useRef(null);
  const responseLatenciesRef = useRef([]);
  const userTurnsCountRef = useRef(0);
  const totalUserWordsRef = useRef(0);
  const spanishHintTurnSetRef = useRef(new Set());
  const scenarioIdRef = useRef(scenario?.id || null);

  useEffect(() => {
    scenarioIdRef.current = scenario?.id || null;
  }, [scenario]);

  const speedRef = useRef(playbackSpeed);
  const callPhaseRef = useRef(callPhase);
  const messagesRef = useRef(messages);
  const missionsRef = useRef(missionsStatus);

  useEffect(() => {
    speedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  useEffect(() => {
    callPhaseRef.current = callPhase;
  }, [callPhase]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    missionsRef.current = missionsStatus;
  }, [missionsStatus]);

  useEffect(() => {
    const syncSpeed = (e) => {
      const next = e?.detail !== undefined ? e.detail : getSavedPlaybackSpeed();
      speedRef.current = next;
      setPlaybackSpeed(next);
    };
    window.addEventListener('dm-speed-changed', syncSpeed);
    return () => window.removeEventListener('dm-speed-changed', syncSpeed);
  }, []);

  const flushSpeakingSeconds = useCallback((countSession = false) => {
    const delta = unflushedSpeakingSecRef.current;
    unflushedSpeakingSecRef.current = 0;
    if (delta > 0 || countSession) {
      recordSpeakingSeconds(delta, {
        scenarioId: scenarioIdRef.current,
        countSession,
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (callPhase === 'precall' || callPhase === 'offline') return undefined;
    const id = setInterval(() => {
      setCallSeconds((s) => s + 1);
      totalCallSecondsRef.current += 1;
      if (callPhase === 'listening') {
        unflushedSpeakingSecRef.current += 1;
        if (unflushedSpeakingSecRef.current >= 15) {
          flushSpeakingSeconds(false);
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [callPhase, flushSpeakingSeconds]);

  const startCaptureRef = useRef(null);

  const schedulePostAiListening = useCallback(() => {
    if (echoGuardTimerRef.current) {
      clearTimeout(echoGuardTimerRef.current);
      echoGuardTimerRef.current = null;
    }
    if (!activeCallRef.current) return;

    // Guardia anti-eco estricto de 300 ms tras finalizar voz natural en alemán
    echoGuardTimerRef.current = setTimeout(() => {
      echoGuardTimerRef.current = null;
      if (!activeCallRef.current) return;
      aiTurnEndedAtRef.current = Date.now();
      setCallPhase('listening');
      startCaptureRef.current?.();
    }, 300);
  }, []);

  const speakAiReplyRef = useRef(null);

  const handleTurnCommitted = useCallback(
    async (payload) => {
      if (!activeCallRef.current || !scenario) return;
      const textTurn = payload?.text?.trim() || '';
      const hasAudioClip = Boolean(payload?.audioBase64);
      if (!textTurn && !hasAudioClip) {
        if (activeCallRef.current) {
          setCallPhase('listening');
          startCaptureRef.current?.();
        }
        return;
      }

      setCallPhase('processing');
      setStatusError(null);
      setShowEsSubtitle(false);
      setSimplifiedTurn(null);

      if (aiTurnEndedAtRef.current) {
        const latencyMs = Math.max(0, Date.now() - aiTurnEndedAtRef.current);
        if (latencyMs <= 120000) {
          responseLatenciesRef.current.push(latencyMs);
        }
        aiTurnEndedAtRef.current = null;
      }

      const countedWords = textTurn ? textTurn.split(/\s+/).filter(Boolean).length : 3;
      userTurnsCountRef.current += 1;
      totalUserWordsRef.current += countedWords;
      setUserTurnsCount(userTurnsCountRef.current);

      const userDisplay = textTurn || '🎤 [Nota de voz en alemán]';
      const userMsgIndex = messagesRef.current.length;
      const nextHistory = [
        ...messagesRef.current,
        { role: 'user', parts: [{ text: userDisplay }] },
      ];
      setMessages(nextHistory);
      if (textTurn && isValidGermanSpokenInput(textTurn, 3)) {
        recordSkillEvidence('speaking', { accuracyPct: 80, weight: 1, countDaily: true }).catch(() => {});
      }

      turnAbortRef.current?.abort();
      const turnCtrl = new AbortController();
      turnAbortRef.current = turnCtrl;

      let speechTriggered = false;
      try {
        await onRunTurn(nextHistory, scenario, missionsRef.current, {
          audioPayload: hasAudioClip
            ? { audioBase64: payload.audioBase64, audioMimeType: payload.audioMimeType }
            : null,
          signal: turnCtrl.signal,
          onTranscriptResolved: (transcriptDe) => {
            if (!transcriptDe) return;
            const resolvedWords = transcriptDe.trim().split(/\s+/).filter(Boolean).length;
            if (!textTurn && isValidGermanSpokenInput(transcriptDe, 3)) {
              recordSkillEvidence('speaking', { accuracyPct: 80, weight: 1, countDaily: true }).catch(() => {});
            }
            if (!textTurn && resolvedWords > 0) {
              totalUserWordsRef.current = Math.max(0, totalUserWordsRef.current - 3 + resolvedWords);
            }
            setMessages((prev) =>
              prev.map((m, idx) =>
                idx === userMsgIndex && m.role === 'user'
                  ? { ...m, parts: [{ text: transcriptDe }] }
                  : m
              )
            );
          },
          onReplyDeReady: (replyDe) => {
            if (!replyDe || speechTriggered || !activeCallRef.current) return;
            speechTriggered = true;
            speakAiReplyRef.current?.(replyDe);
          },
        });
      } catch (err) {
        if (turnCtrl.signal.aborted || !activeCallRef.current) return;
        setStatusError(err?.message || 'Se perdió un instante la conexión de llamada.');
        setCallPhase('listening');
        startCaptureRef.current?.();
      }
    },
    [onRunTurn, scenario, setMessages]
  );

  const handleSpeechDetected = useCallback(() => {
    if (aiTurnEndedAtRef.current) {
      const latencyMs = Math.max(0, Date.now() - aiTurnEndedAtRef.current);
      if (latencyMs <= 120000) {
        responseLatenciesRef.current.push(latencyMs);
      }
      aiTurnEndedAtRef.current = null;
    }
  }, []);

  const {
    platformMode,
    isCapturing,
    liveTranscript,
    micRmsLevel,
    captureError,
    startCapture,
    stopCapture,
    abortCapture,
  } = useCallSpeechCapture({
    language: 'de-DE',
    silenceDebounceMs,
    maxTurnMs: 15000,
    onSpeechStart: handleSpeechDetected,
    onFinalTurn: handleTurnCommitted,
    onError: (errMsg) => {
      if (activeCallRef.current) {
        setStatusError(errMsg);
      }
    },
  });

  useEffect(() => {
    startCaptureRef.current = startCapture;
  }, [startCapture]);

  const speakAiReply = useCallback(
    async (replyDe, speakOptions = {}) => {
      if (!activeCallRef.current || !replyDe) return;
      if (echoGuardTimerRef.current) {
        clearTimeout(echoGuardTimerRef.current);
        echoGuardTimerRef.current = null;
      }

      // Semidúplex estricto: asegurar captura detenida antes de reproducir
      await abortCapture();
      if (!activeCallRef.current) return;

      setCallPhase('ai_speaking');

      ttsAbortRef.current?.abort();
      const ttsCtrl = new AbortController();
      ttsAbortRef.current = ttsCtrl;

      const targetSpeed =
        speakOptions?.overrideSpeed !== undefined
          ? speakOptions.overrideSpeed
          : speedRef.current;

      await playTextOnPrewarmedAudio(callAudioRef.current, replyDe, {
        speed: targetSpeed,
        lang: 'de',
        signal: ttsCtrl.signal,
      });

      if (!ttsCtrl.signal.aborted && activeCallRef.current) {
        schedulePostAiListening();
      }
    },
    [abortCapture, schedulePostAiListening]
  );

  useEffect(() => {
    speakAiReplyRef.current = speakAiReply;
  }, [speakAiReply]);

  const releaseAllCallHardware = useCallback(async () => {
    activeCallRef.current = false;
    flushSpeakingSeconds(false);
    if (echoGuardTimerRef.current) {
      clearTimeout(echoGuardTimerRef.current);
      echoGuardTimerRef.current = null;
    }
    ttsAbortRef.current?.abort();
    turnAbortRef.current?.abort();
    stopPrewarmedCallAudio(callAudioRef.current);
    clearEphemeralCallAudioRamCache();
    stopCurrentAudio();
    await abortCapture();
  }, [abortCapture, flushSpeakingSeconds]);

  useEffect(() => {
    return () => {
      releaseAllCallHardware().catch(() => {});
    };
  }, [releaseAllCallHardware]);

  const handleStartCall = async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setCallPhase('offline');
      return;
    }

    // Pre-calentado OBLIGATORIO del único elemento de audio dentro del gesto del usuario
    callAudioRef.current = createPrewarmedCallAudioElement();
    activeCallRef.current = true;
    totalCallSecondsRef.current = 0;
    unflushedSpeakingSecRef.current = 0;
    aiTurnEndedAtRef.current = null;
    responseLatenciesRef.current = [];
    userTurnsCountRef.current = 0;
    totalUserWordsRef.current = 0;
    spanishHintTurnSetRef.current = new Set();

    setStatusError(null);
    setShowEsSubtitle(false);
    setSimplifiedTurn(null);
    setIsSimplifyingDe(false);
    setUserTurnsCount(0);
    setSpanishHintsUsed(0);
    setSlowReplaysUsed(0);
    setSimpleGermanUsed(0);
    setCallSeconds(0);
    setCallPhase('connecting');

    const seedMsgs = [
      {
        role: 'user',
        parts: [{ text: 'Hola, inicia la simulación según las instrucciones.' }],
      },
    ];
    setMessages(seedMsgs);

    turnAbortRef.current?.abort();
    const ctrl = new AbortController();
    turnAbortRef.current = ctrl;
    let firstSpoken = false;

    try {
      await onRunTurn(seedMsgs, scenario, missionsRef.current, {
        signal: ctrl.signal,
        onReplyDeReady: (replyDe) => {
          if (!replyDe || firstSpoken || !activeCallRef.current) return;
          firstSpoken = true;
          speakAiReplyRef.current?.(replyDe);
        },
      });
    } catch {
      if (!activeCallRef.current || ctrl.signal.aborted) return;
      if (scenario?.openingLine && !firstSpoken) {
        firstSpoken = true;
        setMessages([
          ...seedMsgs,
          { role: 'model', parts: [{ text: scenario.openingLine }] },
        ]);
        speakAiReplyRef.current?.(scenario.openingLine);
      } else {
        setStatusError('No se pudo conectar la llamada IA. Verifica tu red e intenta de nuevo.');
        setCallPhase('precall');
        activeCallRef.current = false;
      }
    }
  };

  // Interrupción directa al tocar avatar mientras el interlocutor habla, o cierre manual de turno si está escuchando
  const handleAvatarTap = async () => {
    if (callPhase === 'ai_speaking') {
      ttsAbortRef.current?.abort();
      stopPrewarmedCallAudio(callAudioRef.current);
      if (echoGuardTimerRef.current) {
        clearTimeout(echoGuardTimerRef.current);
        echoGuardTimerRef.current = null;
      }
      aiTurnEndedAtRef.current = Date.now();
      setCallPhase('listening');
      setTimeout(() => {
        if (activeCallRef.current) {
          startCapture();
        }
      }, 120);
      return;
    }

    if (callPhase === 'listening') {
      if (isCapturing) {
        await stopCapture();
      } else {
        startCapture();
      }
    }
  };

  const latestModelIdx = messages.reduce((acc, m, idx) => (m.role === 'model' ? idx : acc), -1);
  const latestModelMsg = latestModelIdx >= 0 ? messages[latestModelIdx] : null;
  const latestAiText = latestModelMsg?.structuredMeta?.replyDe || latestModelMsg?.parts?.[0]?.text || '';
  const latestAiEs = latestModelMsg?.structuredMeta?.translationEs || '';
  const latestAiTurnKey = `${latestModelIdx}:${latestAiText}`;
  const isUsingSimplified =
    simplifiedTurn?.turnKey === latestAiTurnKey && Boolean(simplifiedTurn?.simplifiedDe);
  const displayedAiText = isUsingSimplified ? simplifiedTurn.simplifiedDe : latestAiText;
  const displayedAiEs = isUsingSimplified
    ? simplifiedTurn.translationEs || latestAiEs
    : latestAiEs;
  const completedCount = missionsStatus.filter((m) => m.completed).length;

  const germanThinkingIndex = computeGermanThinkingIndex({
    userTurns: userTurnsCount,
    spanishHintsUsed,
  });

  // Nivel 1: Más lento (0.75x) usando caché RAM efímero ($0 IA)
  const handleSlowReplay = async () => {
    if (!displayedAiText || !activeCallRef.current) return;
    setSlowReplaysUsed((c) => c + 1);
    await speakAiReply(displayedAiText, { overrideSpeed: 0.75 });
  };

  // Nivel 2: Reformulación en alemán simple (i+1) sin salir del alemán
  const handleSimplifyGerman = async () => {
    if (!latestAiText || !onSimplifyAiReply || isSimplifyingDe || isUsingSimplified) return;
    setIsSimplifyingDe(true);
    setStatusError(null);
    try {
      const res = await onSimplifyAiReply(latestAiText, scenario);
      if (!activeCallRef.current) return;
      const simpleDe = String(res?.simplifiedDe || '').trim();
      if (simpleDe) {
        setSimplifiedTurn({
          turnKey: latestAiTurnKey,
          simplifiedDe: simpleDe,
          translationEs: String(res?.translationEs || latestAiEs || '').trim(),
        });
        setShowEsSubtitle(false);
        setSimpleGermanUsed((c) => c + 1);
        await speakAiReply(simpleDe);
      }
    } catch {
      if (activeCallRef.current) {
        setStatusError('No se pudo simplificar la frase ahora. Prueba repetirla más lento.');
      }
    } finally {
      setIsSimplifyingDe(false);
    }
  };

  // Nivel 3: Pista explícita en español (último recurso; ajusta el Índice de Pensamiento en Alemán)
  const handleToggleSpanishHint = () => {
    if (!displayedAiEs) return;
    if (!showEsSubtitle) {
      if (!spanishHintTurnSetRef.current.has(latestAiTurnKey)) {
        spanishHintTurnSetRef.current.add(latestAiTurnKey);
        setSpanishHintsUsed(spanishHintTurnSetRef.current.size);
      }
      setShowEsSubtitle(true);
    } else {
      setShowEsSubtitle(false);
    }
  };

  const handleHangupAndEvaluateClick = async () => {
    const fluencyMetrics = computeLocalFluencyMetrics({
      userTurns: userTurnsCountRef.current,
      totalUserWords: totalUserWordsRef.current,
      speakingSeconds: totalCallSecondsRef.current,
      responseLatenciesMs: responseLatenciesRef.current,
    });
    const localSessionMetrics = {
      ...fluencyMetrics,
      germanThinkingIndex: computeGermanThinkingIndex({
        userTurns: userTurnsCountRef.current,
        spanishHintsUsed: spanishHintTurnSetRef.current.size,
      }),
      speakingSeconds: totalCallSecondsRef.current,
      totalUserWords: totalUserWordsRef.current,
      spanishHintsUsed: spanishHintTurnSetRef.current.size,
      slowReplaysUsed,
      simpleGermanUsed,
    };

    flushSpeakingSeconds(true);
    await releaseAllCallHardware();
    onHangupAndEvaluate?.(localSessionMetrics);
  };

  const handleSelectSpeed = (spd) => {
    const valid = setSavedPlaybackSpeed(spd);
    speedRef.current = valid;
    setPlaybackSpeed(valid);
  };

  const formattedTimer = `${String(Math.floor(callSeconds / 60)).padStart(2, '0')}:${String(
    callSeconds % 60
  ).padStart(2, '0')}`;

  const ringScale =
    callPhase === 'listening'
      ? 1 + Math.min(0.28, micRmsLevel * 0.28)
      : callPhase === 'ai_speaking'
        ? 1.12
        : 1;

  // =========================================================================
  // VISTA PRE-LLAMADA / SIN CONEXIÓN
  // =========================================================================
  if (callPhase === 'precall' || callPhase === 'offline') {
    return (
      <div className="bg-black text-white min-h-[calc(100dvh-5rem)] rounded-3xl border border-zinc-800 max-w-2xl mx-auto p-5 sm:p-7 flex flex-col justify-between gap-6 shadow-2xl pt-[max(1.25rem,env(safe-area-inset-top))] animate-in fade-in duration-200">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              releaseAllCallHardware();
              onExitScenario?.();
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer transition"
          >
            Cambiar escenario
          </button>
          <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            Llamada Manos Libres · {platformMode === 'android_native' ? 'Voz del dispositivo' : platformMode === 'ios_pwa_mediarecorder' ? 'Audio móvil' : 'Micrófono web'}
          </span>
        </div>

        <div className="text-center space-y-3 my-auto">
          <div className="w-24 h-24 mx-auto rounded-full bg-zinc-900 border-2 border-emerald-400/50 flex items-center justify-center text-5xl shadow-lg shadow-emerald-950/50">
            <span aria-hidden="true">{scenario.icon}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white">{scenario.title}</h2>
          <p className="text-xs sm:text-sm text-emerald-300 font-bold">{scenario.aiPersona || 'Interlocutor alemán A1–A2'}</p>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
            {scenario.desc} Llamada simulada con inteligencia artificial (voz sintética en alemán), bloqueo anti-eco e interrupción directa tocando el avatar.
          </p>

          {callPhase === 'offline' && (
            <div className="bg-amber-950/70 border border-amber-500/40 text-amber-200 rounded-2xl p-3.5 text-xs flex items-center justify-center gap-2 max-w-md mx-auto">
              <WifiOff size={16} aria-hidden="true" />
              <span>Sin conexión: la llamada en vivo requiere internet.</span>
            </div>
          )}

          {/* Misiones */}
          <div className="flex flex-wrap justify-center gap-1.5 pt-2">
            {(missionsStatus || []).map((m, idx) => (
              <span
                key={m.id || idx}
                className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300"
              >
                {idx + 1}. {m.titleEs}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-4 bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-zinc-400">Velocidad de voz:</span>
            <div className="flex items-center gap-1.5">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => handleSelectSpeed(spd)}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-black border cursor-pointer transition ${
                    Number(playbackSpeed) === spd
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {spd === 1 ? '1.0x' : `${spd}x`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-zinc-400">Pausa silencio micrófono:</span>
            <div className="flex items-center gap-1.5">
              {DEBOUNCE_OPTIONS.map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  onClick={() => setSilenceDebounceMs(opt.ms)}
                  className={`min-h-[44px] px-2.5 rounded-xl text-[11px] font-bold border cursor-pointer transition ${
                    silenceDebounceMs === opt.ms
                      ? 'bg-sky-500 border-sky-400 text-slate-950'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-zinc-300 bg-zinc-900/90 border border-zinc-800 rounded-xl px-3 py-2 leading-relaxed">
            {platformMode === 'ios_pwa_mediarecorder'
              ? 'Privacidad del micrófono: tu audio grabado se envía temporalmente al servicio de IA para transcribir tu respuesta en alemán y nunca se guarda en tu cuenta.'
              : 'Privacidad del micrófono: tu voz se usa solo para evaluar tu práctica oral mediante el reconocimiento de voz de tu dispositivo o navegador.'}
          </p>

          <button
            type="button"
            onClick={handleStartCall}
            className="w-full min-h-[56px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 font-black text-base flex items-center justify-center gap-2.5 shadow-xl shadow-emerald-950/60 cursor-pointer transition"
          >
            <Phone size={20} aria-hidden="true" />
            <span>Iniciar Llamada</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA ACTIVA DE LLAMADA MANOS LIBRES
  // =========================================================================
  return (
    <div className="bg-black text-white min-h-[calc(100dvh-5rem)] rounded-3xl border border-zinc-800 max-w-2xl mx-auto p-4 sm:p-6 flex flex-col justify-between gap-4 shadow-2xl pt-[max(1rem,env(safe-area-inset-top))] animate-in fade-in duration-200">
      {/* Cabecera: estado, timer, índice Pensar en Alemán y misiones */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Radio
              size={16}
              className={
                callPhase === 'listening'
                  ? 'text-emerald-400 animate-pulse shrink-0'
                  : callPhase === 'ai_speaking'
                    ? 'text-indigo-400 animate-pulse shrink-0'
                    : 'text-amber-400 shrink-0'
              }
              aria-hidden="true"
            />
            <span className="font-black text-sm sm:text-base truncate">{scenario.title}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-950/90 border border-indigo-400/40 text-indigo-200">
              Pensar en alemán: {germanThinkingIndex}%
            </span>
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-emerald-300">
              {formattedTimer}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <span className="text-[11px] font-black text-zinc-400 shrink-0 mr-1">
            {completedCount}/{missionsStatus.length || 3} Misiones:
          </span>
          {missionsStatus.map((m, i) => (
            <span
              key={m.id || i}
              className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                m.completed
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}
            >
              <CheckCircle2 size={11} aria-hidden="true" />
              <span>{m.titleEs}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Centro: Avatar Reactivo + Interrupción táctil */}
      <div className="flex flex-col items-center justify-center gap-4 py-2 my-auto">
        <button
          type="button"
          onClick={handleAvatarTap}
          aria-label={
            callPhase === 'ai_speaking'
              ? 'Interrumpir al tutor IA y hablar ahora'
              : 'Enviar turno de voz ahora'
          }
          className="relative flex items-center justify-center w-40 h-40 rounded-full cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400"
        >
          <span
            aria-hidden="true"
            style={{ transform: `scale(${ringScale})` }}
            className={`absolute inset-0 rounded-full transition-transform duration-150 border-4 ${
              callPhase === 'listening'
                ? 'border-emerald-400 bg-emerald-500/15 shadow-[0_0_40px_rgba(16,185,129,0.4)]'
                : callPhase === 'ai_speaking'
                  ? 'border-indigo-400 bg-indigo-500/20 animate-pulse shadow-[0_0_40px_rgba(129,140,248,0.45)]'
                  : 'border-amber-400 bg-amber-500/15'
            }`}
          />
          <span className="relative z-10 text-6xl" aria-hidden="true">
            {scenario.icon}
          </span>
        </button>

        <div className="text-center space-y-1">
          <div className="text-sm font-black uppercase tracking-wider text-emerald-300">
            {callPhase === 'connecting' && 'Conectando llamada...'}
            {callPhase === 'ai_speaking' && 'Tutor IA hablando · Toca el avatar para interrumpir'}
            {callPhase === 'listening' &&
              (isCapturing ? 'Tu turno · Habla en alemán' : 'Preparando micrófono...')}
            {callPhase === 'processing' && 'Analizando tu respuesta...'}
          </div>
          {liveTranscript && callPhase === 'listening' && (
            <p className="text-xs sm:text-sm text-sky-300 font-semibold max-w-md mx-auto">
              „{liveTranscript}“
            </p>
          )}
        </div>

        {/* Subtítulo vivo de la IA + Escalera "Pensar en alemán" en 3 niveles */}
        {displayedAiText && (
          <div className="w-full bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-3 text-left">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase text-indigo-300 flex items-center gap-1.5 min-w-0">
                <Volume2 size={14} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{scenario.aiPersona || 'Interlocutor'}</span>
              </span>
              {isUsingSimplified && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 shrink-0">
                  Alemán simplificado
                </span>
              )}
            </div>

            <p className="text-sm sm:text-base font-bold text-white leading-relaxed" lang="de">
              {displayedAiText}
            </p>

            {showEsSubtitle && displayedAiEs && (
              <p className="text-xs text-amber-200/90 bg-amber-950/40 border border-amber-500/30 rounded-xl px-3 py-2 italic">
                Pista en español: {displayedAiEs}
              </p>
            )}

            {/* Escalera progresiva: Nivel 1 (0.75x) -> Nivel 2 (Más simple en alemán) -> Nivel 3 (Pista ES) */}
            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-zinc-800/90"
              role="group"
              aria-label="Ayudas progresivas para pensar en alemán"
            >
              <button
                type="button"
                onClick={handleSlowReplay}
                disabled={callPhase === 'connecting' || callPhase === 'processing'}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-emerald-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition"
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Más lento (0.75x)</span>
              </button>

              <button
                type="button"
                onClick={handleSimplifyGerman}
                disabled={
                  !onSimplifyAiReply ||
                  isSimplifyingDe ||
                  isUsingSimplified ||
                  callPhase === 'connecting'
                }
                className="min-h-[44px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-sky-500/40 text-sky-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 transition"
              >
                {isSimplifyingDe ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles size={14} aria-hidden="true" />
                )}
                <span>{isSimplifyingDe ? 'Simplificando...' : 'Más simple (DE)'}</span>
              </button>

              {displayedAiEs && (
                <button
                  type="button"
                  onClick={handleToggleSpanishHint}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    showEsSubtitle
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-zinc-900/70 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                  }`}
                >
                  <Languages size={14} aria-hidden="true" />
                  <span>{showEsSubtitle ? 'Ocultar español' : 'Pista en español'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {(statusError || captureError) && (
          <p className="text-xs text-rose-300 bg-rose-950/70 border border-rose-500/40 rounded-xl px-3.5 py-2 text-center">
            {statusError || captureError}
          </p>
        )}
      </div>

      {/* Dock inferior de controles táctiles */}
      <div className="space-y-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Velocidad de voz">
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => handleSelectSpeed(spd)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-black border cursor-pointer transition ${
                  Number(playbackSpeed) === spd
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {spd === 1 ? '1.0x' : `${spd}x`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleAvatarTap}
            disabled={callPhase === 'processing' || callPhase === 'connecting'}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-black flex items-center gap-1.5 border cursor-pointer disabled:opacity-40 transition ${
              callPhase === 'ai_speaking'
                ? 'bg-indigo-600 border-indigo-400 text-white'
                : isCapturing
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-200'
            }`}
          >
            {callPhase === 'ai_speaking' ? (
              <>
                <Mic size={15} aria-hidden="true" />
                <span>Interrumpir y hablar</span>
              </>
            ) : isCapturing ? (
              <>
                <MicOff size={15} aria-hidden="true" />
                <span>Enviar ahora</span>
              </>
            ) : (
              <>
                <Mic size={15} aria-hidden="true" />
                <span>Hablar</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={handleHangupAndEvaluateClick}
          className="w-full min-h-[54px] rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-[0.99] text-white font-black text-base flex items-center justify-center gap-2.5 shadow-xl shadow-rose-950/60 cursor-pointer transition"
        >
          <PhoneOff size={20} aria-hidden="true" />
          <span>Colgar y Evaluar</span>
        </button>
      </div>
    </div>
  );
}
