import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Mic,
  Pause,
  Play,
  Repeat,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { microPodcastsCatalog } from '../data/microPodcasts';
import { phraseConstructionDrills } from '../data/structuredDialogues';
import {
  getSavedPlaybackSpeed,
  playGermanAudio,
  setSavedPlaybackSpeed,
  stopCurrentAudio,
} from '../services/aiAudioService';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import {
  buildCachedPracticeItems,
  evaluateReadAloudAttempt,
} from '../utils/pyramidToolsEngine';

const SPEED_OPTIONS = [0.75, 0.85, 1];
const SHADOWING_ROUND_TARGET = 5;

export default function ShadowingTrainer({
  chapters = [],
  initialTab = 'shadowing',
  technicalSpecialty = 'elektro_solar',
  readAloudSessions = 0,
  shadowingSessions = 0,
  embeddedInDrivingMode = false,
  onCompleteReadAloud,
  onCompleteShadowing,
  onExit,
}) {
  const [activeTab, setActiveTab] = useState(
    initialTab === 'read_aloud' ? 'read_aloud' : 'shadowing'
  );
  const [axisFilter, setAxisFilter] = useState('all');
  const [itemIndex, setItemIndex] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(() => getSavedPlaybackSpeed());

  // Estado Shadowing en eco
  const [phase, setPhase] = useState('idle'); // 'idle' | 'playing' | 'echo' | 'done_phrase'
  const [echoSecondsLeft, setEchoSecondsLeft] = useState(0);
  const [echoTotalSeconds, setEchoTotalSeconds] = useState(4);
  const [phrasesShadowedInRound, setPhrasesShadowedInRound] = useState(0);

  // Estado Lectura en Voz Alta STT
  const {
    isListening,
    transcript,
    error: sttError,
    startListening,
    stopListening,
  } = useSpeechRecognition('de-DE');
  const [spokenResult, setSpokenResult] = useState('');
  const [readAloudEval, setReadAloudEval] = useState(null);
  const [readAloudCountInSession, setReadAloudCountInSession] = useState(0);
  const [feedbackBanner, setFeedbackBanner] = useState(null);

  const audioAbortRef = useRef(null);
  const echoIntervalRef = useRef(null);

  const allItems = useMemo(
    () =>
      buildCachedPracticeItems({
        chapters,
        podcasts: microPodcastsCatalog,
        dialogues: phraseConstructionDrills,
        specialtyId: technicalSpecialty,
      }),
    [chapters, technicalSpecialty]
  );

  const filteredItems = useMemo(() => {
    if (axisFilter === 'all') return allItems;
    const list = allItems.filter((item) => item.axis === axisFilter);
    return list.length > 0 ? list : allItems;
  }, [allItems, axisFilter]);

  const currentItem = filteredItems[itemIndex % Math.max(1, filteredItems.length)] || {
    id: 'fallback_spk',
    de: 'Ich möchte am Freitag einen Termin vereinbaren.',
    es: 'Quisiera acordar una cita el viernes.',
    sourceLabel: 'Frase Base',
    axis: 'survival',
  };

  const clearEchoTimer = () => {
    if (echoIntervalRef.current) {
      clearInterval(echoIntervalRef.current);
      echoIntervalRef.current = null;
    }
  };

  const stopAll = () => {
    audioAbortRef.current?.abort();
    clearEchoTimer();
    stopCurrentAudio();
    stopListening({ deliverPartial: false }).catch(() => {});
    setPhase('idle');
    setEchoSecondsLeft(0);
  };

  useEffect(() => {
    return () => {
      audioAbortRef.current?.abort();
      if (echoIntervalRef.current) clearInterval(echoIntervalRef.current);
      stopCurrentAudio();
      stopListening({ deliverPartial: false }).catch(() => {});
    };
  }, [stopListening]);

  const startEchoWindow = (phraseText) => {
    clearEchoTimer();
    const wordsCount = String(phraseText || '').trim().split(/\s+/).filter(Boolean).length;
    const windowSecs = Math.min(7, Math.max(3, Math.ceil(wordsCount * 0.6)));
    setEchoTotalSeconds(windowSecs);
    setEchoSecondsLeft(windowSecs);
    setPhase('echo');

    echoIntervalRef.current = setInterval(() => {
      setEchoSecondsLeft((prev) => {
        if (prev <= 1) {
          clearEchoTimer();
          setPhase('done_phrase');
          setPhrasesShadowedInRound((cnt) => cnt + 1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleStartShadowingPhrase = () => {
    if (phase === 'playing' || phase === 'echo') {
      stopAll();
      return;
    }

    audioAbortRef.current?.abort();
    clearEchoTimer();
    const controller = new AbortController();
    audioAbortRef.current = controller;
    setFeedbackBanner(null);
    setPhase('playing');

    playGermanAudio(currentItem.de, {
      voice: 'Charon',
      type: 'sentence',
      speed: playbackSpeed,
      signal: controller.signal,
      onEnd: () => {
        if (!controller.signal.aborted) {
          startEchoWindow(currentItem.de);
        }
      },
      onError: () => {
        if (!controller.signal.aborted) {
          startEchoWindow(currentItem.de);
        }
      },
    }).catch(() => {
      if (!controller.signal.aborted) {
        setPhase('idle');
      }
    });
  };

  const handleNextPhrase = () => {
    stopAll();
    setItemIndex((prev) => (prev + 1) % Math.max(1, filteredItems.length));
    setSpokenResult('');
    setReadAloudEval(null);
    setFeedbackBanner(null);
  };

  const handleStartReadAloudStt = async () => {
    if (isListening) {
      await stopListening({ deliverPartial: true });
      return;
    }
    stopAll();
    setSpokenResult('');
    setReadAloudEval(null);
    setFeedbackBanner(null);

    await startListening(
      (finalTranscript) => {
        setSpokenResult(finalTranscript);
        const res = evaluateReadAloudAttempt(currentItem.de, finalTranscript);
        setReadAloudEval(res);
        if (res.passed) {
          setReadAloudCountInSession((c) => c + 1);
        }
      },
      {
        expectedText: currentItem.de,
        autoStopOnMatch: true,
      }
    );
  };

  const handleListenModelBeforeReading = () => {
    audioAbortRef.current?.abort();
    const controller = new AbortController();
    audioAbortRef.current = controller;
    playGermanAudio(currentItem.de, {
      voice: 'Charon',
      type: 'sentence',
      speed: playbackSpeed,
      signal: controller.signal,
    }).catch(() => {});
  };

  const handleSaveShadowingSession = async () => {
    if (phrasesShadowedInRound < 3) return;
    await onCompleteShadowing?.({ phrasesCompleted: phrasesShadowedInRound });
    setPhrasesShadowedInRound(0);
    setFeedbackBanner('¡Sesión de Shadowing (+1) registrada en tu Pirámide!');
  };

  const handleSaveReadAloudSession = async () => {
    if (readAloudCountInSession < 3) return;
    const accPct = Math.round(Number(readAloudEval?.coveragePct) || 80);
    await onCompleteReadAloud?.({ phrasesCompleted: readAloudCountInSession, accuracyPct: accPct });
    setReadAloudCountInSession(0);
    setFeedbackBanner('¡Sesión de Lectura en Voz Alta (+1) registrada en tu Pirámide!');
  };

  const cardSurface = embeddedInDrivingMode
    ? 'bg-zinc-900 border-zinc-700 text-zinc-100'
    : 'bg-white border-slate-200 text-slate-900';

  const mutedText = embeddedInDrivingMode ? 'text-zinc-400' : 'text-slate-600';

  return (
    <div
      className={
        embeddedInDrivingMode
          ? 'w-full max-w-4xl mx-auto space-y-4 py-2'
          : 'max-w-4xl mx-auto px-3 sm:px-6 pb-14 pt-[max(0.75rem,env(safe-area-inset-top))] space-y-4 animate-in fade-in duration-200'
      }
    >
      {/* Cabecera */}
      <div className={`border rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!embeddedInDrivingMode && typeof onExit === 'function' ? (
            <button
              type="button"
              onClick={() => {
                stopAll();
                onExit();
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Volver</span>
            </button>
          ) : (
            <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
              Modo Eco Integrado · Audio natural en alemán
            </span>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs font-black">
            <span
              className={
                embeddedInDrivingMode
                  ? 'px-2.5 py-1 rounded-full bg-zinc-800 border border-zinc-700 text-emerald-300'
                  : 'px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800'
              }
            >
              Voz Alta: {readAloudSessions}/3 · Shadowing: {shadowingSessions}/3
            </span>
          </div>
        </div>

        {/* Pestañas Lectura en Voz Alta (E1) vs Shadowing (E2) */}
        <div
          role="tablist"
          aria-label="Modos de entrenamiento oral"
          className={`grid grid-cols-2 sm:flex sm:items-center border-b ${
            embeddedInDrivingMode ? 'border-zinc-700' : 'border-slate-200'
          }`}
        >
          {[
            {
              id: 'read_aloud',
              mobileLabel: '1. Voz Alta',
              desktopLabel: '1. Lectura en Voz Alta',
            },
            {
              id: 'shadowing',
              mobileLabel: '2. Shadowing Eco',
              desktopLabel: '2. Repetición en Eco',
            },
          ].map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`shadowing-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="shadowing-tabpanel"
                tabIndex={selected ? 0 : -1}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    stopAll();
                    const nextId = tab.id === 'read_aloud' ? 'shadowing' : 'read_aloud';
                    setActiveTab(nextId);
                    setFeedbackBanner(null);
                    document.getElementById(`shadowing-tab-${nextId}`)?.focus();
                  }
                }}
                onClick={() => {
                  stopAll();
                  setActiveTab(tab.id);
                  setFeedbackBanner(null);
                }}
                className={`relative min-h-[44px] px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm text-center whitespace-nowrap cursor-pointer transition ${
                  selected
                    ? embeddedInDrivingMode
                      ? 'text-emerald-300 font-black after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-emerald-400'
                      : 'text-emerald-800 font-black after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-emerald-700'
                    : `${mutedText} font-bold`
                }`}
              >
                <span className="sm:hidden">{tab.mobileLabel}</span>
                <span className="hidden sm:inline">{tab.desktopLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Controles de eje y velocidad */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5" role="group" aria-label="Eje temático">
            {[
              { id: 'all', label: 'Todo' },
              { id: 'survival', label: 'Diario' },
              { id: 'work', label: 'Técnico' },
            ].map((ax) => (
              <button
                key={ax.id}
                type="button"
                aria-pressed={axisFilter === ax.id}
                onClick={() => {
                  stopAll();
                  setAxisFilter(ax.id);
                  setItemIndex(0);
                }}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-extrabold border cursor-pointer ${
                  axisFilter === ax.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : embeddedInDrivingMode
                      ? 'bg-zinc-800 text-zinc-300 border-zinc-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {ax.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5" role="group" aria-label="Velocidad de voz">
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                aria-pressed={Number(playbackSpeed) === spd}
                onClick={() => setPlaybackSpeed(setSavedPlaybackSpeed(spd))}
                className={`min-h-[44px] px-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                  Number(playbackSpeed) === spd
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : embeddedInDrivingMode
                      ? 'bg-zinc-800 text-zinc-300 border-zinc-700'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {spd === 1 ? '1.0x' : `${spd}x`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tarjeta de Frase Activa */}
      <div
        id="shadowing-tabpanel"
        role="tabpanel"
        aria-labelledby={`shadowing-tab-${activeTab}`}
        className={`border rounded-2xl p-5 shadow-sm space-y-4 ${cardSurface}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={
              embeddedInDrivingMode
                ? 'text-[11px] font-black uppercase text-amber-300'
                : 'text-[11px] font-black uppercase text-indigo-700'
            }
          >
            {currentItem.sourceLabel}
          </span>
          <span className={`text-xs font-bold ${mutedText}`}>
            Frase {(itemIndex % Math.max(1, filteredItems.length)) + 1} / {filteredItems.length || 1}
          </span>
        </div>

        <p
          className={`text-xl sm:text-2xl font-black leading-snug ${
            embeddedInDrivingMode ? 'text-white' : 'text-slate-900'
          }`}
          lang="de"
        >
          {currentItem.de}
        </p>
        {currentItem.es && <p className={`text-sm italic ${mutedText}`}>{currentItem.es}</p>}

        {activeTab === 'shadowing' ? (
          <div className="space-y-4 pt-2">
            {/* Ventana visual de eco */}
            {phase === 'echo' && (
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400 space-y-2">
                <div className={`flex items-center justify-between text-xs font-black ${embeddedInDrivingMode ? 'text-emerald-300' : 'text-emerald-800'}`}>
                  <span className="inline-flex items-center gap-1.5">
                    <Repeat size={15} className="animate-spin" aria-hidden="true" />
                    ¡TU TURNO EN ECO! Repite imitando el ritmo...
                  </span>
                  <span>{echoSecondsLeft}s</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-700"
                    style={{
                      width: `${Math.round((echoSecondsLeft / Math.max(1, echoTotalSeconds)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleStartShadowingPhrase}
                className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer ${
                  phase === 'playing' || phase === 'echo'
                    ? 'bg-rose-700 hover:bg-rose-800 text-white'
                    : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                }`}
              >
                {phase === 'playing' || phase === 'echo' ? (
                  <>
                    <Pause size={16} aria-hidden="true" />
                    <span>Detener ciclo</span>
                  </>
                ) : (
                  <>
                    <Play size={16} aria-hidden="true" />
                    <span>Escuchar + Ventana Eco ({playbackSpeed === 1 ? '1.0x' : `${playbackSpeed}x`})</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleNextPhrase}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
                  embeddedInDrivingMode
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-100 hover:bg-zinc-700'
                    : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                }`}
              >
                <SkipForward size={16} aria-hidden="true" />
                <span>Siguiente</span>
              </button>

              <button
                type="button"
                disabled={phrasesShadowedInRound < 3}
                onClick={handleSaveShadowingSession}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  {phrasesShadowedInRound < 3
                    ? `Eco completado (${phrasesShadowedInRound}/3 mín.)`
                    : `Completar ronda (${Math.min(phrasesShadowedInRound, SHADOWING_ROUND_TARGET)}/${SHADOWING_ROUND_TARGET})`}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleStartReadAloudStt}
                className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer transition ${
                  isListening
                    ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse ring-2 ring-rose-400/50 shadow-sm'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {isListening ? (
                  <Square size={14} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Mic size={16} aria-hidden="true" />
                )}
                <span>{isListening ? 'Escuchando… Toca para evaluar' : 'Leer en voz alta'}</span>
              </button>
              <span className="text-[11px] text-slate-600">
                El micrófono usa el reconocimiento de voz de tu dispositivo/navegador solo durante este ejercicio.
              </span>

              <button
                type="button"
                onClick={handleListenModelBeforeReading}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
                  embeddedInDrivingMode
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                    : 'bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <Volume2 size={15} aria-hidden="true" />
                <span>Oír referencia</span>
              </button>

              <button
                type="button"
                onClick={handleNextPhrase}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
                  embeddedInDrivingMode
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                    : 'bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <SkipForward size={15} aria-hidden="true" />
                <span>Siguiente</span>
              </button>

              <button
                type="button"
                disabled={readAloudCountInSession < 3}
                onClick={handleSaveReadAloudSession}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <Sparkles size={15} aria-hidden="true" />
                <span>
                  {readAloudCountInSession < 3
                    ? `Lee al menos 3 frases (${readAloudCountInSession}/3)`
                    : `Registrar sesión (+1) · ${readAloudCountInSession} leídas`}
                </span>
              </button>
            </div>

            {(isListening || (transcript && !readAloudEval)) && (
              <div
                aria-live="polite"
                className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border flex items-center gap-2.5 text-xs sm:text-sm ${
                  embeddedInDrivingMode
                    ? 'bg-zinc-800/90 border-rose-500/40 text-zinc-100'
                    : 'bg-rose-50/80 border-rose-200 text-slate-800'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    isListening ? 'bg-rose-500 animate-ping' : 'bg-emerald-500'
                  }`}
                  aria-hidden="true"
                />
                <p className="min-w-0 break-words">
                  <span className="font-black mr-1.5">
                    {isListening ? 'Transcripción en vivo:' : 'Captado:'}
                  </span>
                  <span className={transcript ? 'font-semibold italic' : mutedText}>
                    {transcript
                      ? `„${transcript}“`
                      : 'Lee la frase alemana de arriba en voz alta…'}
                  </span>
                </p>
              </div>
            )}

            {sttError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                {sttError}
              </div>
            )}

            {readAloudEval && (
              <div
                className={`p-4 rounded-2xl border space-y-2 ${
                  embeddedInDrivingMode
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-black">
                    Cobertura léxica: {readAloudEval.coveragePct}% (
                    {readAloudEval.matchedCount}/{readAloudEval.totalTargetWords} palabras)
                  </span>
                  <span
                    className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                      readAloudEval.passed
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {readAloudEval.passed ? 'Pronunciación clara' : 'Intenta articular más despacio'}
                  </span>
                </div>
                <p className={`text-xs ${mutedText}`}>
                  Transcripción detectada: <strong>„{spokenResult}“</strong>
                </p>
                {readAloudEval.missedWords.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-bold">Faltó captar:</span>
                    {readAloudEval.missedWords.map((w, idx) => (
                      <span
                        key={`${w}_${idx}`}
                        className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-950 font-bold"
                      >
                        {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {feedbackBanner && (
          <div
            aria-live="polite"
            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900"
          >
            {feedbackBanner}
          </div>
        )}
      </div>
    </div>
  );
}
