import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Keyboard,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Volume2,
  X
} from 'lucide-react';
import { playEphemeralGermanAudio, stopCurrentAudio } from '../../services/aiAudioService';
import { evaluateReadAloudAttempt } from '../../utils/pyramidToolsEngine';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { recordSkillEvidence, recordSpeakingSeconds } from '../../utils/helpers';
import { isValidGermanSpokenInput } from '../../utils/realTelemetryEngine';

const LAB_HUMAN_LABELS = {
  accusative_shield: 'Escudo de Acusativo',
  verb_preposition: 'Verbos con Preposición',
  syntax_transform: 'Orden de la Frase',
  pincer_switch: 'Pinza Verbal'
};

export default function PostCallMicroDrillModal({
  isOpen = true,
  drills = [],
  topErrors = [],
  recommendedLabId = 'none',
  alreadySavedToSrs = false,
  onSaveErrorsToSrs,
  onOpenRecommendedLab,
  onClose
}) {
  const safeDrills = useMemo(() => {
    const direct = (Array.isArray(drills) ? drills : [])
      .filter((d) => d && (d.targetDe || d.naturalDe))
      .slice(0, 3)
      .map((d, idx) => ({
        id: `drill_${idx}`,
        promptEs: String(d.promptEs || 'Repite esta frase natural en alemán').trim(),
        targetDe: String(d.targetDe || d.naturalDe || '').trim(),
        focusHintEs: String(d.focusHintEs || 'Pronuncia con calma y claridad.').trim()
      }));

    if (direct.length > 0) return direct;

    return (Array.isArray(topErrors) ? topErrors : [])
      .filter((e) => e && (e.naturalDe || e.userSaidDe))
      .slice(0, 3)
      .map((e, idx) => ({
        id: `err_drill_${idx}`,
        promptEs: String(e.ruleEs || 'Repite la forma natural correcta').trim(),
        targetDe: String(e.naturalDe || e.userSaidDe || '').trim(),
        focusHintEs: e.userSaidDe
          ? `En lugar de: "${String(e.userSaidDe).trim()}"`
          : 'Escucha primero a velocidad suave.'
      }));
  }, [drills, topErrors]);

  const [stepIndex, setStepIndex] = useState(0);
  const [completedIndices, setCompletedIndices] = useState(() => ({}));
  const [showWrittenInput, setShowWrittenInput] = useState(false);
  const [writtenByStep, setWrittenByStep] = useState(() => ({}));
  const [checkedByStep, setCheckedByStep] = useState(() => ({}));
  const [activeAudioSpeed, setActiveAudioSpeed] = useState(null);
  const [audioStatusMsg, setAudioStatusMsg] = useState('');
  const [isCompletedView, setIsCompletedView] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveDone, setSaveDone] = useState(alreadySavedToSrs);

  const audioAbortRef = useRef(null);
  const listenStartedAtRef = useRef(0);
  const wasListeningRef = useRef(false);
  const transcriptRef = useRef('');

  const { isListening, transcript, error: micError, startListening, stopListening } = useSpeechRecognition('de-DE');

  useEffect(() => {
    transcriptRef.current = transcript || '';
  }, [transcript]);

  const flushListeningSeconds = useCallback(() => {
    if (!listenStartedAtRef.current) return;
    const elapsedSec = Math.round((Date.now() - listenStartedAtRef.current) / 1000);
    listenStartedAtRef.current = 0;
    if (elapsedSec > 0 && isValidGermanSpokenInput(transcriptRef.current, 2)) {
      recordSpeakingSeconds(Math.min(90, elapsedSec), {
        scenarioId: 'post_call_micro_drill',
        countSession: false
      });
    }
  }, []);

  useEffect(() => {
    if (isListening && !wasListeningRef.current) {
      listenStartedAtRef.current = Date.now();
    } else if (!isListening && wasListeningRef.current) {
      flushListeningSeconds();
    }
    wasListeningRef.current = isListening;
  }, [isListening, flushListeningSeconds]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      flushListeningSeconds();
      if (audioAbortRef.current) {
        audioAbortRef.current.abort();
      }
      stopCurrentAudio();
    };
  }, [isOpen, onClose, flushListeningSeconds]);

  const currentDrill = safeDrills[stepIndex] || null;
  const writtenText = writtenByStep[stepIndex] || '';
  const effectiveSpoken = (writtenText || transcript || '').trim();

  const readAloudEval = useMemo(() => {
    if (!currentDrill || !effectiveSpoken) return null;
    return evaluateReadAloudAttempt(currentDrill.targetDe, effectiveSpoken);
  }, [currentDrill, effectiveSpoken]);

  const handlePlayAudio = async (speed) => {
    if (!currentDrill?.targetDe) return;
    if (isListening) {
      stopListening({ deliverPartial: false });
    }
    if (audioAbortRef.current) {
      audioAbortRef.current.abort();
    }
    const controller = new AbortController();
    audioAbortRef.current = controller;
    setAudioStatusMsg('');

    try {
      await playEphemeralGermanAudio(currentDrill.targetDe, {
        speed,
        lang: 'de',
        signal: controller.signal,
        onStart: () => setActiveAudioSpeed(speed),
        onEnd: () => {
          setActiveAudioSpeed(null);
        },
        onError: () => {
          setActiveAudioSpeed(null);
          setAudioStatusMsg('No se pudo reproducir el audio ahora. Puedes leer y practicar la frase.');
        }
      });
    } catch {
      setActiveAudioSpeed(null);
    }
  };

  const handleToggleMic = () => {
    if (isListening) {
      stopListening({ deliverPartial: true });
      setCheckedByStep((prev) => ({ ...prev, [stepIndex]: true }));
    } else {
      stopCurrentAudio();
      setActiveAudioSpeed(null);
      setAudioStatusMsg('');
      startListening(undefined, {
        expectedText: currentDrill?.targetDe || null,
        autoStopOnMatch: Boolean(currentDrill?.targetDe),
      });
    }
  };

  const handleTriggerSaveToDeck = async () => {
    if (saveDone || isSaving || !onSaveErrorsToSrs) return;
    setIsSaving(true);
    try {
      await onSaveErrorsToSrs();
      setSaveDone(true);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdvanceStep = async () => {
    if (isListening) {
      stopListening({ deliverPartial: false });
    }
    stopCurrentAudio();
    setActiveAudioSpeed(null);
    if (currentDrill && readAloudEval) {
      if (transcript.trim().length > 0 && isValidGermanSpokenInput(transcript, 2)) {
        recordSkillEvidence('speaking', {
          accuracyPct: readAloudEval.coveragePct,
          weight: 1,
          countDaily: true
        }).catch(() => {});
      } else if (writtenText.trim().length > 0) {
        recordSkillEvidence('writing', {
          accuracyPct: readAloudEval.coveragePct,
          weight: 1,
          countDaily: true
        }).catch(() => {});
      }
    }
    setCompletedIndices((prev) => ({ ...prev, [stepIndex]: true }));

    if (stepIndex + 1 < safeDrills.length) {
      setStepIndex((prev) => prev + 1);
      setAudioStatusMsg('');
      return;
    }

    setIsCompletedView(true);
    if (!saveDone && onSaveErrorsToSrs) {
      await handleTriggerSaveToDeck();
    }
  };

  const handleRestartCircuit = () => {
    stopCurrentAudio();
    setStepIndex(0);
    setIsCompletedView(false);
    setCheckedByStep({});
    setAudioStatusMsg('');
  };

  if (!isOpen) return null;

  const passedCount = Object.keys(completedIndices).length;
  const totalCount = safeDrills.length;
  const hasAttempt = Boolean(effectiveSpoken.length > 0);
  const showEvalBox = Boolean(hasAttempt && (checkedByStep[stepIndex] || !isListening));
  const labLabel = LAB_HUMAN_LABELS[recommendedLabId] || null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="micro-drill-modal-title"
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto border border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-100 block">
              Práctica guiada (2 min)
            </span>
            <h2 id="micro-drill-modal-title" className="text-lg font-extrabold truncate">
              {isCompletedView
                ? 'Entrenamiento completado'
                : `Frase ${Math.min(stepIndex + 1, Math.max(1, totalCount))} de ${Math.max(1, totalCount)}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar práctica guiada"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {totalCount === 0 ? (
            <div className="text-center py-6 space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
              <div className="space-y-1">
                <p className="text-base font-bold text-slate-900">No quedaron errores pendientes</p>
                <p className="text-sm text-slate-600">
                  Tu llamada estuvo muy sólida. Puedes iniciar otra práctica cuando quieras.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 cursor-pointer"
              >
                Volver al resumen
              </button>
            </div>
          ) : isCompletedView ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto" />
                <h3 className="text-base font-extrabold text-emerald-950">
                  ¡Circuito de {passedCount || totalCount} frases superado!
                </h3>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  Repetir en voz alta fija el orden alemán sin traducir palabra por palabra.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800">Repaso inteligente</p>
                  <p className="text-xs text-slate-600">
                    {isSaving
                      ? 'Guardando estas frases clave...'
                      : saveDone
                        ? 'Tus frases clave quedaron listas para repasar.'
                        : 'Guarda estas correcciones para reforzarlas luego.'}
                  </p>
                </div>
                {!saveDone && onSaveErrorsToSrs && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleTriggerSaveToDeck}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-60 cursor-pointer shrink-0"
                  >
                    {isSaving ? 'Guardando...' : 'Guardar ahora'}
                  </button>
                )}
              </div>

              {labLabel && onOpenRecommendedLab && (
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onOpenRecommendedLab(recommendedLabId);
                  }}
                  className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>Reforzar en laboratorio: {labLabel}</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleRestartCircuit}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Repetir circuito</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Listo, volver
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Barra de progreso simple */}
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {safeDrills.map((d, idx) => (
                  <div
                    key={d.id}
                    className={`h-2 flex-1 rounded-full transition-colors ${
                      idx < stepIndex
                        ? 'bg-emerald-500'
                        : idx === stepIndex
                          ? 'bg-indigo-600'
                          : 'bg-slate-200'
                    }`}
                  />
                ))}
              </div>

              {/* Objetivo y pista */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <p className="text-xs font-bold text-indigo-700">{currentDrill.promptEs}</p>
                <p className="text-lg font-extrabold text-slate-900 leading-snug break-words">
                  {currentDrill.targetDe}
                </p>
                <div className="flex items-start gap-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>{currentDrill.focusHintEs}</span>
                </div>
              </div>

              {/* Controles de voz natural (0.85x -> 1.0x) */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handlePlayAudio(0.85)}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeAudioSpeed === 0.85
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>Despacio (0.85x)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePlayAudio(1.0)}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeAudioSpeed === 1.0
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>Ritmo real (1.0x)</span>
                </button>
              </div>

              {audioStatusMsg && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  {audioStatusMsg}
                </p>
              )}

              {/* Captura de voz + opción escrita */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`flex-1 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      isListening
                        ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 shrink-0" />}
                    <span>{isListening ? 'Escuchando… Toca para evaluar' : 'Repetir en voz alta'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowWrittenInput((prev) => !prev)}
                    aria-label="Escribir respuesta como alternativa"
                    className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Keyboard className="w-4 h-4" />
                    <span>Escribir</span>
                  </button>
                </div>

                {isListening && (
                  <div
                    aria-live="polite"
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-slate-800 flex items-center gap-2"
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                    <span className="break-words">
                      <strong className="mr-1">Transcripción en vivo:</strong>
                      {transcript ? `«${transcript}»` : 'repite la frase de arriba en alemán…'}
                    </span>
                  </div>
                )}

                {micError && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    {micError}
                  </p>
                )}

                {showWrittenInput && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={writtenText}
                      onChange={(e) =>
                        setWrittenByStep((prev) => ({
                          ...prev,
                          [stepIndex]: e.target.value
                        }))
                      }
                      placeholder="Escribe la frase en alemán..."
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setCheckedByStep((prev) => ({ ...prev, [stepIndex]: true }))}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold cursor-pointer"
                    >
                      Probar
                    </button>
                  </div>
                )}

                {showEvalBox && readAloudEval && (
                  <div
                    className={`p-3 rounded-2xl border text-xs space-y-1 ${
                      readAloudEval.passed
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-blue-50 border-blue-200 text-blue-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span>
                        {readAloudEval.passed
                          ? '¡Bien dicho! Ritmo y palabras clave claras.'
                          : 'Buen intento: escucha despacio y vuelve a probar si quieres.'}
                      </span>
                      <span className="shrink-0">{readAloudEval.coveragePct} %</span>
                    </div>
                    <p className="text-slate-700 break-words">
                      Tu versión: «{effectiveSpoken}»
                    </p>
                  </div>
                )}
              </div>

              {/* Pie de avance */}
              <div className="pt-1 flex items-center justify-between gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                >
                  Salir
                </button>
                <button
                  type="button"
                  onClick={handleAdvanceStep}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>
                    {stepIndex + 1 < totalCount ? 'Siguiente frase' : 'Finalizar entrenamiento'}
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
