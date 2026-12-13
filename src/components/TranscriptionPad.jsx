import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  NotebookPen,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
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
import { captureGrammarErrorToSrs, captureVocabToSrs } from '../services/srsBridgeService';
import { scrollInputIntoView } from '../utils/helpers';
import {
  buildCachedPracticeItems,
  evaluateTranscriptionAttempt,
} from '../utils/pyramidToolsEngine';

const SPEED_OPTIONS = [0.75, 0.85, 1];

export default function TranscriptionPad({
  chapters = [],
  technicalSpecialty = 'elektro_solar',
  transcriptionMinutes = 0,
  onLogMinutes,
  onExit,
}) {
  const inputId = useId();
  const [activeTab, setActiveTab] = useState('notebook'); // 'notebook' | 'active'
  const [axisFilter, setAxisFilter] = useState('all'); // 'all' | 'survival' | 'work'
  const [itemIndex, setItemIndex] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(() => getSavedPlaybackSpeed());
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  // Libreta Física (cronómetro)
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [repeatCount, setRepeatCount] = useState(0);
  const [loggedBanner, setLoggedBanner] = useState(null);

  // Copia Activa
  const [typedText, setTypedText] = useState('');
  const [showModelInActive, setShowModelInActive] = useState(false);
  const [evaluationResult, setEvaluationResult] = useState(null);
  const [srsSavedMsg, setSrsSavedMsg] = useState(null);

  const audioAbortRef = useRef(null);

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
    id: 'fallback_trans',
    de: 'Ich muss heute meine Adresse im Bürgeramt anmelden.',
    es: 'Debo empadronar hoy mi dirección en el Bürgeramt.',
    sourceLabel: 'Frase Base',
    axis: 'survival',
  };

  useEffect(() => {
    if (!isTimerRunning) return undefined;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isTimerRunning]);

  useEffect(() => {
    return () => {
      audioAbortRef.current?.abort();
      stopCurrentAudio();
    };
  }, []);

  const stopPlayback = () => {
    audioAbortRef.current?.abort();
    stopCurrentAudio();
    setIsPlayingAudio(false);
  };

  const handlePlayCurrent = () => {
    if (isPlayingAudio) {
      stopPlayback();
      return;
    }
    audioAbortRef.current?.abort();
    const controller = new AbortController();
    audioAbortRef.current = controller;
    setIsPlayingAudio(true);
    setRepeatCount((c) => c + 1);

    playGermanAudio(currentItem.de, {
      voice: 'Charon',
      type: 'sentence',
      speed: playbackSpeed,
      signal: controller.signal,
      onEnd: () => {
        if (!controller.signal.aborted) setIsPlayingAudio(false);
      },
      onError: () => {
        if (!controller.signal.aborted) setIsPlayingAudio(false);
      },
    }).catch(() => {
      if (!controller.signal.aborted) setIsPlayingAudio(false);
    });
  };

  const handleSelectSpeed = (spd) => {
    const valid = setSavedPlaybackSpeed(spd);
    setPlaybackSpeed(valid);
    if (isPlayingAudio) {
      stopPlayback();
    }
  };

  const handleNextPhrase = () => {
    stopPlayback();
    setItemIndex((prev) => (prev + 1) % Math.max(1, filteredItems.length));
    setTypedText('');
    setEvaluationResult(null);
    setSrsSavedMsg(null);
    setShowModelInActive(false);
  };

  const handleLogNotebookSession = async () => {
    if (elapsedSeconds < 60) {
      setLoggedBanner('Practica al menos 1 minuto en libreta antes de registrar la sesión.');
      return;
    }
    const minutesToAdd = Math.max(1, Math.round(elapsedSeconds / 60));
    setIsTimerRunning(false);
    setElapsedSeconds(0);
    await onLogMinutes?.({ minutesAdded: minutesToAdd, accuracyPct: 80 });
    setLoggedBanner(`+${minutesToAdd} min registrados en Libreta Física.`);
  };

  const handleCheckActiveCopy = async () => {
    if (!typedText.trim()) return;
    const res = evaluateTranscriptionAttempt(currentItem.de, typedText);
    setEvaluationResult(res);
    setSrsSavedMsg(null);
    const acc = Math.round(Number(res?.accuracyPct) || 0);
    if (acc >= 50) {
      await onLogMinutes?.({ minutesAdded: 2, accuracyPct: acc });
    }
  };

  const handleSaveErrorsToSrs = async () => {
    const candidates = evaluationResult?.srsCandidates || [];
    if (candidates.length === 0) return;

    let saved = 0;
    for (const c of candidates.slice(0, 5)) {
      const card = await captureVocabToSrs({
        termDe: c.termDe,
        audioDe: currentItem.de,
        translationEs: c.explanationEs || currentItem.es || 'Transcripción activa',
        axis: currentItem.axis === 'work' ? 'work' : 'survival',
        source: 'pyramid_lab',
        sourceRef: `transcription:${currentItem.id}`,
      });
      if (card) saved += 1;
    }

    await captureGrammarErrorToSrs({
      userUtteranceDe: typedText.trim(),
      correctedDe: currentItem.de,
      errorCategory: 'lexical',
      explanationEs: `Transcripción (${evaluationResult.accuracyPct}% precisión): ${candidates
        .slice(0, 3)
        .map((c) => c.termDe)
        .join(', ')}`,
      translationEs: currentItem.es,
      axis: currentItem.axis === 'work' ? 'work' : 'survival',
      source: 'pyramid_lab',
      sourceRef: `transcription:${currentItem.id}`,
    });

    setSrsSavedMsg(`${saved + 1} elementos guardados para repasar.`);
  };

  const mm = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const ss = String(elapsedSeconds % 60).padStart(2, '0');

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 pb-14 pt-[max(0.75rem,env(safe-area-inset-top))] space-y-4 animate-in fade-in duration-200">
      {/* Cabecera */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onExit?.();
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Volver</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-black px-3 py-1.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200">
              Total acumulado: {transcriptionMinutes} / 15 min
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900">
              Escritura E1 · Taller de Transcripción ($0 Audio Cacheado)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Fija ortografía alemana, diéresis (ä, ö, ü, ß) y mayúsculas con audios ya guardados en tu dispositivo.
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0" role="group" aria-label="Filtro de eje">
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
                  setAxisFilter(ax.id);
                  setItemIndex(0);
                  setEvaluationResult(null);
                  setTypedText('');
                }}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                  axisFilter === ax.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {ax.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tarjeta de Frase / Audio Charon */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-md space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 bg-amber-400/15 border border-amber-300/30 px-2.5 py-1 rounded-full">
            {currentItem.sourceLabel}
          </span>
          <div className="flex items-center gap-1.5" role="group" aria-label="Velocidad de voz">
            {SPEED_OPTIONS.map((spd) => {
              const active = Number(playbackSpeed) === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectSpeed(spd)}
                  className={`min-h-[44px] px-2.5 rounded-xl text-xs font-black border cursor-pointer transition ${
                    active
                      ? 'bg-emerald-400 border-emerald-300 text-slate-950'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {spd === 1 ? '1.0x' : `${spd}x`}
                </button>
              );
            })}
          </div>
        </div>

        {(activeTab === 'notebook' || showModelInActive || evaluationResult) ? (
          <div className="space-y-1.5 bg-white/5 rounded-xl p-3.5 border border-white/10">
            <p className="text-base sm:text-lg font-extrabold leading-relaxed text-white" lang="de">
              {currentItem.de}
            </p>
            {currentItem.es && (
              <p className="text-xs text-slate-300 italic">{currentItem.es}</p>
            )}
          </div>
        ) : (
          <div className="bg-white/5 rounded-xl p-3.5 border border-white/10 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs sm:text-sm text-slate-300">
              Escucha el dictado sin mirar el texto y escríbelo abajo (puedes revelar si dudas).
            </p>
            <button
              type="button"
              onClick={() => setShowModelInActive(true)}
              className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-amber-300 cursor-pointer"
            >
              Ver frase guía
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePlayCurrent}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer"
          >
            {isPlayingAudio ? <Pause size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
            <span>{isPlayingAudio ? 'Detener audio' : 'Escuchar frase en alemán'}</span>
          </button>

          <button
            type="button"
            onClick={handleNextPhrase}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SkipForward size={16} aria-hidden="true" />
            <span>Siguiente frase</span>
          </button>
        </div>
      </div>

      {/* Pestañas: Libreta Física vs Copia Activa */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div
          role="tablist"
          aria-label="Modos de transcripción"
          className="grid grid-cols-2 sm:flex sm:items-center border-b border-slate-200 px-1 sm:px-3"
        >
          {[
            {
              id: 'notebook',
              mobileLabel: 'Libreta Física',
              desktopLabel: 'Libreta Física (Sin conexión)',
              icon: NotebookPen,
            },
            {
              id: 'active',
              mobileLabel: 'Copia Activa',
              desktopLabel: 'Copia Activa (En Pantalla)',
              icon: PenTool,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[44px] px-2 sm:px-4 py-3 text-xs sm:text-sm whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer transition ${
                  selected
                    ? 'text-violet-700 font-black after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-violet-600'
                    : 'text-slate-600 hover:text-slate-900 font-bold'
                }`}
              >
                <Icon size={16} aria-hidden="true" />
                <span className="sm:hidden">{tab.mobileLabel}</span>
                <span className="hidden sm:inline">{tab.desktopLabel}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'notebook' ? (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Clock size={14} aria-hidden="true" />
                  <span>Temporizador en Papel</span>
                </div>
                <div className="text-3xl font-black font-mono text-slate-900">
                  {mm}:{ss}
                </div>
                <p className="text-xs text-slate-600">
                  Escucha y copia a mano en tu libreta. Repeticiones reproducidas: <strong>{repeatCount}</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsTimerRunning((v) => !v)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer ${
                    isTimerRunning
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  }`}
                >
                  {isTimerRunning ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                  <span>{isTimerRunning ? 'Pausar' : 'Iniciar reloj'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsTimerRunning(false);
                    setElapsedSeconds(0);
                  }}
                  aria-label="Reiniciar cronómetro"
                  className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 inline-flex items-center justify-center cursor-pointer"
                >
                  <RotateCcw size={16} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={handleLogNotebookSession}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>Registrar sesión (+{Math.max(1, Math.round(elapsedSeconds / 60))} min)</span>
                </button>
              </div>
            </div>

            {loggedBanner && (
              <div
                aria-live="polite"
                className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900"
              >
                {loggedBanner}
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 sm:p-6 space-y-4">
            <label htmlFor={inputId} className="block text-xs font-black uppercase tracking-wider text-slate-600">
              Escribe exactamente lo que oyes (sin autocorrector)
            </label>
            <textarea
              id={inputId}
              lang="de"
              autoCorrect="off"
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              onFocus={scrollInputIntoView}
              placeholder="Escribe la frase alemana aquí..."
              className="w-full min-h-[112px] p-3.5 rounded-2xl border-2 border-slate-200 focus:border-violet-600 focus:outline-none text-sm sm:text-base font-medium text-slate-900"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!typedText.trim()}
                onClick={handleCheckActiveCopy}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>Comprobar transcripción</span>
              </button>

              {evaluationResult && evaluationResult.srsCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={handleSaveErrorsToSrs}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookmarkPlus size={16} aria-hidden="true" />
                  <span>Enviar {evaluationResult.srsCandidates.length} fallos a repaso</span>
                </button>
              )}
            </div>

            {evaluationResult && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-black text-slate-900">
                    Precisión: {evaluationResult.accuracyPct}% ({evaluationResult.exactMatches}/
                    {evaluationResult.totalTargetWords} exactas)
                  </span>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                    {evaluationResult.caseErrors > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        {evaluationResult.caseErrors} mayúscula
                      </span>
                    )}
                    {evaluationResult.spellingErrors > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900">
                        {evaluationResult.spellingErrors} ortografía
                      </span>
                    )}
                    {evaluationResult.missingWords > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-800">
                        {evaluationResult.missingWords} omitidas
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5" lang="de">
                  {evaluationResult.tokenDiffs.map((diff) => {
                    const cls =
                      diff.status === 'exact'
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                        : diff.status === 'case_mismatch'
                          ? 'bg-amber-100 text-amber-950 border-amber-300'
                          : 'bg-rose-100 text-rose-950 border-rose-300';
                    return (
                      <span
                        key={`${diff.index}_${diff.expected}`}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${cls}`}
                      >
                        {diff.status === 'exact'
                          ? diff.expected
                          : `${diff.actual || '∅'} → ${diff.expected}`}
                      </span>
                    );
                  })}
                </div>

                {srsSavedMsg && (
                  <p className="text-xs font-bold text-emerald-700" aria-live="polite">
                    {srsSavedMsg}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
