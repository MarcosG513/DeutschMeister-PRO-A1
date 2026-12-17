import { useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Compass,
  Headphones,
  HelpCircle,
  Layers,
  Mic,
  PenTool,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  TECHNICAL_SPECIALTIES,
  getTechnicalSpecialtyById,
} from '../utils/skillPyramidEngine';

const SKILL_ICON_MAP = {
  vocabulary: Layers,
  reading: BookOpen,
  listening: Headphones,
  writing: PenTool,
  speaking: Mic,
};

const SKILL_THEME_MAP = {
  vocabulary: {
    border: 'border-amber-200',
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    bar: 'bg-amber-500',
    button: 'bg-amber-500 hover:bg-amber-600 text-slate-950',
  },
  reading: {
    border: 'border-sky-200',
    badge: 'bg-sky-100 text-sky-900 border-sky-300',
    bar: 'bg-sky-600',
    button: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
  listening: {
    border: 'border-indigo-200',
    badge: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    bar: 'bg-indigo-600',
    button: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  },
  writing: {
    border: 'border-violet-200',
    badge: 'bg-violet-100 text-violet-900 border-violet-300',
    bar: 'bg-violet-600',
    button: 'bg-violet-600 hover:bg-violet-700 text-white',
  },
  speaking: {
    border: 'border-emerald-200',
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    bar: 'bg-emerald-600',
    button: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
};

function SkillPyramidCard({
  skill,
  vocabularyTiers,
  confirmingKey,
  onSetConfirmingKey,
  onLaunchAction,
  onManualValidateStep,
}) {
  const Icon = SKILL_ICON_MAP[skill.id] || Layers;
  const theme = SKILL_THEME_MAP[skill.id] || SKILL_THEME_MAP.vocabulary;
  const currentStep = skill.currentStep;
  const confirmToken = `${skill.id}:${skill.currentLevel}`;
  const isConfirming = confirmingKey === confirmToken;
  const canValidateStep =
    !(skill.currentLevel >= skill.maxLevel && currentStep?.isManuallyValidated);

  return (
    <article
      className={`rounded-3xl bg-white border ${theme.border} shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-4`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`p-2.5 rounded-2xl border shrink-0 ${theme.badge}`}>
              <Icon size={20} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {skill.layerLabelEs}
                </span>
                <span className={`text-[11px] font-black px-2 py-0.5 rounded-full border ${theme.badge}`}>
                  Escalón {skill.currentLevel} / {skill.maxLevel}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
                {skill.titleEs}
              </h3>
              <p className="text-xs text-slate-600 leading-snug">{skill.subtitleEs}</p>
            </div>
          </div>
        </div>

        {/* Visualizador de escalones */}
        <div className="flex items-center gap-1.5" aria-label={`Escalones de ${skill.titleEs}`}>
          {skill.steps.map((step) => {
            const isDone =
              step.level < skill.currentLevel ||
              (step.level === skill.maxLevel && skill.isMastered);
            const isCurrent = step.level === skill.currentLevel && !isDone;
            return (
              <div
                key={step.level}
                title={`Escalón ${step.level}: ${step.titleEs}`}
                className={`h-2.5 flex-1 rounded-full transition-all ${
                  isDone
                    ? theme.bar
                    : isCurrent
                      ? `${theme.bar} opacity-45 ring-2 ring-offset-1 ring-slate-300`
                      : 'bg-slate-200'
                }`}
              />
            );
          })}
        </div>

        {/* Escalón activo */}
        {currentStep && (
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-900">
                Escalón {currentStep.level}: {currentStep.titleEs}
              </span>
              <span className="text-[11px] font-extrabold text-slate-600">
                {currentStep.currentValue} / {currentStep.targetValue} {currentStep.unit}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-snug">{currentStep.goalEs}</p>
            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${theme.bar}`}
                style={{ width: `${currentStep.progressPct}%` }}
              />
            </div>

            {skill.id === 'vocabulary' && vocabularyTiers && (
              <div className="grid grid-cols-3 gap-1.5 pt-1 text-[11px]">
                <div className="rounded-lg bg-white border border-slate-200 px-2 py-1">
                  <div className="font-bold text-slate-500">Bloque 1 (Básico)</div>
                  <div className="font-black text-slate-900">
                    {vocabularyTiers.tier1Studied}/{vocabularyTiers.tier1Total}
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 px-2 py-1">
                  <div className="font-bold text-slate-500">Bloque 2 (Intermedio)</div>
                  <div className="font-black text-slate-900">
                    {vocabularyTiers.tier2Studied}/{vocabularyTiers.tier2Total}
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 px-2 py-1">
                  <div className="font-bold text-slate-500">Técnica</div>
                  <div className="font-black text-slate-900">
                    {vocabularyTiers.tier3SpecialtyStudied}/{vocabularyTiers.tier3SpecialtyTotal}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Acciones del escalón */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {currentStep && (
          <button
            type="button"
            onClick={() =>
              onLaunchAction?.({
                ...currentStep,
                skillId: skill.id,
              })
            }
            className={`min-h-[44px] flex-1 px-4 py-2 rounded-xl text-xs sm:text-sm font-black shadow-xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer ${theme.button}`}
          >
            <span>{currentStep.actionLabelEs}</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}

        {canValidateStep && (
          isConfirming ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-300">
              <span className="text-[11px] font-bold text-emerald-950">
                ¿Confirmas que ya dominas este escalón?
              </span>
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => onSetConfirmingKey(null)}
                  className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    onSetConfirmingKey(null);
                    await onManualValidateStep?.(skill.id, skill.currentLevel);
                  }}
                  className="min-h-[44px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                >
                  Confirmar subida
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onSetConfirmingKey(confirmToken)}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Ya domino esto (Validar y subir)</span>
            </button>
          )
        )}
      </div>
    </article>
  );
}

export default function SkillPyramidHub({
  pyramidState,
  pyramidMetrics,
  grammarBridge,
  srsStats,
  onChangeSpecialty,
  onLaunchAction,
  onManualValidateStep,
  onOpenDiagnostic,
  onStartSrsReview,
  onOpenHelp = null,
}) {
  const [confirmingKey, setConfirmingKey] = useState(null);

  const activeSpecialty = getTechnicalSpecialtyById(pyramidState?.technicalSpecialty);
  const skills = pyramidMetrics?.skills || {};
  const speaking = skills.speaking;
  const writing = skills.writing;
  const reading = skills.reading;
  const listening = skills.listening;
  const vocabulary = skills.vocabulary;

  return (
    <section aria-label="Pirámide de 5 Habilidades Independientes" className="space-y-5">
      {/* Cabecera Resumen de la Pirámide */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-6 shadow-xl border border-indigo-400/20 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300 bg-amber-400/15 border border-amber-300/30 px-2.5 py-0.5 rounded-full">
              <Award size={13} aria-hidden="true" />
              <span>Método Pirámide · 5 Habilidades Independientes</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black leading-tight">
              Tu progreso por habilidad real (Comprensión → Expresión)
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Avanza cada habilidad a su ritmo real sin depender de etiquetas A1/A2/B1. Todo tu
              vocabulario, audios de pronunciación y repaso inteligente permanecen 100 % sincronizados.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {Number(srsStats?.dueNow || 0) > 0 && typeof onStartSrsReview === 'function' && (
              <button
                type="button"
                onClick={onStartSrsReview}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles size={15} aria-hidden="true" />
                <span>Repasar {srsStats.dueNow} tarjetas hoy</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenDiagnostic}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Compass size={15} aria-hidden="true" />
              <span>
                {pyramidState?.diagnosticCompleted ? 'Reajustar diagnóstico' : 'Hacer diagnóstico inicial'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onOpenHelp?.('start', 'pyramid')}
              aria-label="Ayuda sobre la Pirámide de 5 Habilidades"
              title="Ayuda sobre la Pirámide de 5 Habilidades"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-sky-200 border border-white/20 flex items-center justify-center transition cursor-pointer"
            >
              <HelpCircle size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-200">
            <span>
              Escalones superados: {pyramidMetrics?.completedStepsTotal || 0} /{' '}
              {pyramidMetrics?.totalStepsCount || 21}
            </span>
            <span>{pyramidMetrics?.overallProgressPct || 0}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-sky-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${pyramidMetrics?.overallProgressPct || 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* Selector de Especialidad Técnica */}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-900">
              Especialidad Técnica Activa (Vocabulario E3 · Lectura E5)
            </h3>
            <p className="text-xs text-slate-600">{activeSpecialty.description}</p>
          </div>
          <span className="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
            Capítulos {activeSpecialty.chapterIds.map((id) => `K${id}`).join(' + ')}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {TECHNICAL_SPECIALTIES.map((spec) => {
            const isActive = spec.id === activeSpecialty.id;
            return (
              <button
                key={spec.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onChangeSpecialty?.(spec.id)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs transition text-left cursor-pointer ${
                  isActive
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-950 font-black shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 font-bold'
                }`}
              >
                {spec.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pirámide Visual: Cima (Habla) -> Output (Escritura) -> Input (Lectura/Escucha) -> Base (Vocabulario) */}
      <div className="space-y-4">
        {/* Cima */}
        {speaking && (
          <div className="mx-auto w-full lg:max-w-3xl">
            <SkillPyramidCard
              skill={speaking}
              confirmingKey={confirmingKey}
              onSetConfirmingKey={setConfirmingKey}
              onLaunchAction={onLaunchAction}
              onManualValidateStep={onManualValidateStep}
            />
          </div>
        )}

        {/* Nivel Output Escrito */}
        {writing && (
          <div className="mx-auto w-full lg:max-w-4xl">
            <SkillPyramidCard
              skill={writing}
              confirmingKey={confirmingKey}
              onSetConfirmingKey={setConfirmingKey}
              onLaunchAction={onLaunchAction}
              onManualValidateStep={onManualValidateStep}
            />
          </div>
        )}

        {/* Nivel Input Comprensivo: Escucha (3) + Lectura (2) para mantener orden estricto 5 -> 4 -> 3 -> 2 -> 1 */}
        <div className="mx-auto w-full lg:max-w-5xl grid grid-cols-1 md:grid-cols-2 gap-4">
          {listening && (
            <SkillPyramidCard
              skill={listening}
              confirmingKey={confirmingKey}
              onSetConfirmingKey={setConfirmingKey}
              onLaunchAction={onLaunchAction}
              onManualValidateStep={onManualValidateStep}
            />
          )}
          {reading && (
            <SkillPyramidCard
              skill={reading}
              confirmingKey={confirmingKey}
              onSetConfirmingKey={setConfirmingKey}
              onLaunchAction={onLaunchAction}
              onManualValidateStep={onManualValidateStep}
            />
          )}
        </div>

        {/* Base Ancha: Vocabulario */}
        {vocabulary && (
          <div className="w-full">
            <SkillPyramidCard
              skill={vocabulary}
              vocabularyTiers={pyramidMetrics?.vocabularyTiers}
              confirmingKey={confirmingKey}
              onSetConfirmingKey={setConfirmingKey}
              onLaunchAction={onLaunchAction}
              onManualValidateStep={onManualValidateStep}
            />
          </div>
        )}
      </div>

      {/* Puente Gramatical Inteligente */}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div
              className={`p-2 rounded-xl border shrink-0 ${
                grammarBridge?.hasActiveAlerts
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {grammarBridge?.hasActiveAlerts ? (
                <Wrench size={18} aria-hidden="true" />
              ) : (
                <ShieldCheck size={18} aria-hidden="true" />
              )}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Puente Gramatical Inteligente (Según tus fallos)
              </h3>
              <p className="text-xs text-slate-600">
                {grammarBridge?.statusMessageEs ||
                  'La gramática se desbloquea solo cuando tus propios fallos de práctica la piden.'}
              </p>
            </div>
          </div>
          {Number(grammarBridge?.totalTrackedErrors || 0) > 0 && (
            <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 shrink-0">
              {grammarBridge.totalTrackedErrors === 1
                ? '1 fallo detectado'
                : `${grammarBridge.totalTrackedErrors} fallos detectados`}
            </span>
          )}
        </div>

        {Array.isArray(grammarBridge?.recommendations) && grammarBridge.recommendations.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            {grammarBridge.recommendations.map((rec) => (
              <div
                key={rec.category}
                className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase text-indigo-700">
                      {rec.badgeEs}
                    </span>
                    <span className="text-[11px] font-extrabold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                      {rec.errorCount}x
                    </span>
                  </div>
                  <div className="text-xs sm:text-sm font-black text-slate-900">
                    {rec.labelEs}
                  </div>
                  <p className="text-xs text-slate-600 leading-snug">{rec.explanationEs}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onLaunchAction?.({
                      actionType: rec.actionType,
                      targetId: rec.targetId,
                      preset: {},
                      skillId: 'writing',
                    })
                  }
                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{rec.actionLabelEs}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
