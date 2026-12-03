import { useEffect, useId, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  FileText,
  HelpCircle,
  X,
} from 'lucide-react';
import { WELCOME_TOUR_STEPS } from '../data/helpGuidesContent';

const STEP_ICONS = {
  choose_path: Compass,
  presentations_24: FileText,
  contextual_help: HelpCircle,
};

export default function WelcomeTourModal({
  isOpen,
  onComplete,
  onSkip,
  onOpenHelp,
}) {
  const titleId = useId();
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onSkip?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onSkip]);

  if (!isOpen) return null;

  const totalSteps = WELCOME_TOUR_STEPS.length;
  const safeIndex = Math.min(Math.max(stepIndex, 0), totalSteps - 1);
  const currentStep = WELCOME_TOUR_STEPS[safeIndex];
  const StepIcon = STEP_ICONS[currentStep.id] || Compass;
  const isLastStep = safeIndex === totalSteps - 1;
  const progressPct = Math.round(((safeIndex + 1) / totalSteps) * 100);

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      onClick={() => onSkip?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] bg-white text-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden overflow-x-hidden"
      >
        {/* Cabecera Tour */}
        <div className="bg-slate-900 text-white px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30">
              <StepIcon size={13} aria-hidden="true" />
              <span>{currentStep.badge}</span>
            </span>
            <button
              type="button"
              onClick={() => onSkip?.()}
              className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <span>Omitir</span>
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
              <span>Tour rápido DeutschMeister PRO</span>
              <span>
                {safeIndex + 1} / {totalSteps}
              </span>
            </div>
          </div>
        </div>

        {/* Cuerpo */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
            <StepIcon size={24} aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <h2 id={titleId} className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
              {currentStep.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {currentStep.description}
            </p>
          </div>

          <ul className="space-y-2">
            {currentStep.bullets.map((bullet) => (
              <li
                key={bullet}
                className="flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed"
              >
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Footer acciones */}
        <div className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          {safeIndex > 0 ? (
            <button
              type="button"
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Atrás</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSkip?.()}
              className="min-h-[44px] px-3 py-2 rounded-xl text-slate-500 hover:text-slate-800 text-xs font-bold transition cursor-pointer"
            >
              Omitir tour
            </button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {isLastStep && (
              <button
                type="button"
                onClick={() => onOpenHelp?.('start')}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <HelpCircle size={14} aria-hidden="true" />
                <span>Abrir Guía completa</span>
              </button>
            )}

            {isLastStep ? (
              <button
                type="button"
                onClick={() => onComplete?.()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              >
                <span>¡Empezar ahora!</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1))}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <span>Siguiente</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
