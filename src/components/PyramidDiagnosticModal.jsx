import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Layers, Sparkles, X } from 'lucide-react';
import {
  PYRAMID_DIAGNOSTIC_STEPS,
  TECHNICAL_SPECIALTIES,
  evaluatePyramidDiagnostic,
  normalizeSkillPyramidState,
} from '../utils/skillPyramidEngine';

export default function PyramidDiagnosticModal({
  isOpen,
  initialState = null,
  onComplete,
  onSkip,
  onDismiss,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const contentRef = useRef(null);

  const normalizedInitial = normalizeSkillPyramidState(initialState);

  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState(() => ({
    vocabulary: normalizedInitial.levels.vocabulary,
    reading: normalizedInitial.levels.reading,
    listening: normalizedInitial.levels.listening,
    writing: normalizedInitial.levels.writing,
    speaking: normalizedInitial.levels.speaking,
    technicalSpecialty: normalizedInitial.technicalSpecialty,
  }));
  const [saving, setSaving] = useState(false);

  const [prevOpen, setPrevOpen] = useState(isOpen);
  if (isOpen && !prevOpen) {
    const fresh = normalizeSkillPyramidState(initialState);
    setPrevOpen(true);
    setStepIndex(0);
    setAnswers({
      vocabulary: fresh.levels.vocabulary,
      reading: fresh.levels.reading,
      listening: fresh.levels.listening,
      writing: fresh.levels.writing,
      speaking: fresh.levels.speaking,
      technicalSpecialty: fresh.technicalSpecialty,
    });
  } else if (!isOpen && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (isOpen && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Entornos headless sin soporte showModal
      }
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }

    const handleNativeClose = () => {
      onDismiss?.();
    };
    dialog.addEventListener('close', handleNativeClose);
    return () => {
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, [isOpen, onDismiss]);

  if (!isOpen) return null;

  const totalSteps = PYRAMID_DIAGNOSTIC_STEPS.length;
  const currentStep = PYRAMID_DIAGNOSTIC_STEPS[stepIndex] || PYRAMID_DIAGNOSTIC_STEPS[0];
  const currentAnswer = answers[currentStep.skillId];

  const handleBackdropClick = (e) => {
    // Fallback para navegadores sin closedby="any" (Safari / iOS WebView)
    const box = contentRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const clickedInside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!clickedInside) {
      onDismiss?.();
    }
  };

  const handleSelectOption = (recommendedLevel) => {
    setAnswers((prev) => ({
      ...prev,
      [currentStep.skillId]: recommendedLevel,
    }));
  };

  const handleFinish = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const nextState = evaluatePyramidDiagnostic(answers, initialState);
      await onComplete?.(nextState);
    } finally {
      setSaving(false);
    }
  };

  const handleSkipNow = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSkip?.();
    } finally {
      setSaving(false);
    }
  };

  const progressPct = Math.round(((stepIndex + 1) / totalSteps) * 100);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClick={handleBackdropClick}
      className="m-auto w-[min(94vw,680px)] max-h-[92dvh] rounded-3xl p-0 border border-slate-200 bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs overflow-hidden"
    >
      <div ref={contentRef} className="flex flex-col max-h-[92dvh]">
        <header className="px-5 sm:px-6 pt-5 pb-4 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-amber-400/20 text-amber-300 border border-amber-300/30 shrink-0">
                <Compass size={20} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                  Diagnóstico Inicial · Paso {stepIndex + 1} de {totalSteps}
                </div>
                <h2 id={titleId} className="text-base sm:text-lg font-black leading-tight">
                  Ubica tus 5 Habilidades en la Pirámide
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss?.()}
              aria-label="Cerrar diagnóstico de pirámide"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </header>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
              <Layers size={12} aria-hidden="true" />
              {currentStep.titleEs}
            </span>
            <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
              {currentStep.questionEs}
            </h3>
          </div>

          <div className="space-y-2.5">
            {currentStep.options.map((opt) => {
              const isSelected = Number(currentAnswer) === opt.recommendedLevel;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectOption(opt.recommendedLevel)}
                  className={`w-full min-h-[44px] p-3.5 rounded-2xl border-2 text-left transition flex items-start gap-3 cursor-pointer ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50/80 shadow-xs'
                      : 'border-slate-200 bg-slate-50/60 hover:border-indigo-300'
                  }`}
                >
                  <CheckCircle2
                    size={18}
                    aria-hidden="true"
                    className={`shrink-0 mt-0.5 ${isSelected ? 'text-indigo-600' : 'text-slate-300'}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {opt.labelEs}
                      </span>
                      <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                        Escalón {opt.recommendedLevel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                      {opt.descriptionEs}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {stepIndex === totalSteps - 1 && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700">
                <Sparkles size={14} className="text-amber-500" aria-hidden="true" />
                <span>Especialidad Técnica (Escalón 3 Vocabulario / Escalón 5 Lectura)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TECHNICAL_SPECIALTIES.map((spec) => {
                  const selected = answers.technicalSpecialty === spec.id;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, technicalSpecialty: spec.id }))
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                        selected
                          ? 'border-amber-500 bg-amber-50 text-amber-950 font-extrabold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-semibold'
                      }`}
                    >
                      <div className="text-xs leading-tight">{spec.shortLabel}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleSkipNow}
            className="min-h-[44px] px-3 py-2 text-xs sm:text-sm font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-xl transition cursor-pointer"
          >
            Saltar y empezar desde el Escalón 1
          </button>

          <div className="flex items-center gap-2 ml-auto">
            {stepIndex > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs sm:text-sm font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Anterior</span>
              </button>
            )}

            {stepIndex < totalSteps - 1 ? (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1))}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>Siguiente</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>Aplicar mi Pirámide</span>
                <CheckCircle2 size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
