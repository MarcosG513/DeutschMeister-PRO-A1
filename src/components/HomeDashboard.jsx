import { memo, useMemo } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Bot,
  Car,
  Flame,
  Layers,
  MessageCircle,
  Mic,
  PhoneCall,
  RefreshCw,
  Route,
  Sparkles,
  Stethoscope,
  Trophy,
  Wrench,
} from 'lucide-react';
import { HOME_DESKTOP_SECTIONS } from '../data/homeDesktopCatalog';
import { getRecommendedNextStep } from '../utils/learningPathEngine';
import { computeDailySpeakingProgress } from '../utils/oralImmersionEngine';

const DESKTOP_ICON_MAP = {
  'book-open': BookOpen,
  layers: Layers,
  'message-circle': MessageCircle,
  'refresh-cw': RefreshCw,
  'phone-call': PhoneCall,
  bot: Bot,
  'book-marked': BookMarked,
  car: Car,
  wrench: Wrench,
  trophy: Trophy,
  route: Route,
  stethoscope: Stethoscope,
};

const DESKTOP_TINT_MAP = {
  purple: 'bg-purple-100/90 text-purple-700',
  amber: 'bg-amber-100/90 text-amber-800',
  sky: 'bg-sky-100/90 text-sky-700',
  rose: 'bg-rose-100/90 text-rose-700',
  emerald: 'bg-emerald-100/90 text-emerald-700',
  indigo: 'bg-indigo-100/90 text-indigo-700',
  cyan: 'bg-cyan-100/90 text-cyan-700',
  teal: 'bg-teal-100/90 text-teal-700',
  orange: 'bg-orange-100/90 text-orange-700',
  violet: 'bg-violet-100/90 text-violet-700',
  slate: 'bg-slate-200/80 text-slate-700',
};

function HomeDashboard({
  user,
  chapters = [],
  studyPlanModules = [],
  goetheModules = [],
  lastActivity = null,
  streakSummary = null,
  srsStats = null,
  oralImmersionState = null,
  learningProfile = null,
  completedModuleIds = [],
  onStartSrsReview,
  onOpenChapter,
  onOpenStudyPlan,
  onOpenGoetheModule,
  onOpenSpecialView,
  onOpenSubcategorySheet,
  onExecuteDesktopAction,
}) {
  const firstName = useMemo(() => {
    const raw = user?.displayName?.trim();
    if (!raw) return 'Estudiante';
    return raw.split(/\s+/)[0] || 'Estudiante';
  }, [user]);

  const chapterMap = useMemo(() => {
    const map = new Map();
    chapters.forEach((chap) => map.set(Number(chap.id), chap));
    return map;
  }, [chapters]);

  const recommendedStep = useMemo(
    () =>
      getRecommendedNextStep({
        learningProfile: learningProfile || undefined,
        completedModuleIds,
        studyPlanModules,
        goetheModules,
        srsStats,
        lastActivity,
      }),
    [learningProfile, completedModuleIds, studyPlanModules, goetheModules, srsStats, lastActivity]
  );

  const heroStep = useMemo(() => {
    const launchRecommended = () => {
      if (!recommendedStep) return;
      if (recommendedStep.actionType === 'srs') onStartSrsReview?.();
      else if (recommendedStep.actionType === 'studyPlan') onOpenStudyPlan?.(recommendedStep.targetId);
      else if (recommendedStep.actionType === 'goethe') onOpenGoetheModule?.(recommendedStep.targetId);
      else if (recommendedStep.actionType === 'special') onOpenSpecialView?.(recommendedStep.targetId);
      else if (recommendedStep.actionType === 'chapter') onOpenChapter?.(recommendedStep.targetId, 'flashcards');
    };

    if (lastActivity?.type && lastActivity?.id !== undefined && lastActivity?.id !== null) {
      if (lastActivity.type === 'chapter') {
        const chap = chapterMap.get(Number(lastActivity.id));
        if (chap) {
          return {
            title: chap.title,
            subtitle: `${chap.words?.length || 0} términos listos para practicar con voz natural en alemán`,
            onLaunch: () => onOpenChapter?.(chap.id, 'flashcards'),
          };
        }
      }
      if (lastActivity.type === 'studyPlan') {
        const mod = studyPlanModules.find((m) => m.id === lastActivity.id);
        if (mod) {
          return {
            title: mod.title,
            subtitle: mod.slides?.[0]?.subtitle || `${mod.slides?.length || 0} bloques interactivos`,
            onLaunch: () => onOpenStudyPlan?.(mod.id),
          };
        }
      }
      if (lastActivity.type === 'goethe') {
        const mod = goetheModules.find((g) => g.id === lastActivity.id);
        if (mod) {
          return {
            title: mod.title,
            subtitle: mod.desc || 'Práctica independiente estilo examen',
            onLaunch: () => onOpenGoetheModule?.(mod.id),
          };
        }
      }
      if (lastActivity.type === 'special') {
        const specialMeta = {
          driving: { title: 'Fahrmodus Manos Libres', sub: 'Retoma tus clases guiadas en audio' },
          roleplay: { title: 'Juegos de Rol A1–B1', sub: 'Conversaciones guiadas en situaciones reales' },
          call: { title: 'Llamada en vivo (10 min)', sub: 'Conversación oral diaria con metas claras' },
          photo: { title: 'Modo Foto', sub: 'Describe escenas reales en alemán y guarda vocabulario' },
          phrase: { title: 'Frase y Diálogo', sub: 'Construye oraciones y dialoga paso a paso' },
          podcast: { title: 'Micro-Pódcasts sin internet', sub: 'Episodios con texto sincronizado y velocidad ajustable' },
          reading: { title: 'Laboratorio de Lectura (Leselabor)', sub: 'Lectura interactiva A1–B1 con voz en alemán' },
          quiz: { title: 'Evaluación Rápida A1–B1', sub: 'Pon a prueba vocabulario y errores pendientes' },
          verb_prep_lab: { title: 'Verbos con Preposición', sub: 'Práctica A2–B1 conectada al repaso inteligente' },
          syntax_lab: { title: 'Transformación Sintáctica', sub: 'Subordinadas, modales y estructura verbal' },
        }[lastActivity.id];
        if (specialMeta) {
          return {
            title: specialMeta.title,
            subtitle: specialMeta.sub,
            onLaunch: () => onOpenSpecialView?.(lastActivity.id),
          };
        }
      }
    }

    return {
      title: recommendedStep?.title || 'Capítulo 1 · Sintaxis',
      subtitle: recommendedStep?.subtitle || 'La Célula Sintáctica, Verbo y Estructura',
      onLaunch: launchRecommended,
    };
  }, [
    lastActivity,
    chapterMap,
    studyPlanModules,
    goetheModules,
    recommendedStep,
    onStartSrsReview,
    onOpenStudyPlan,
    onOpenGoetheModule,
    onOpenSpecialView,
    onOpenChapter,
  ]);

  const dailyOralProgress = useMemo(
    () => computeDailySpeakingProgress(oralImmersionState),
    [oralImmersionState]
  );

  const streakDays = Number(streakSummary?.currentStreak || 0);
  const streakLabel = streakDays === 1 ? '1 día' : `${streakDays} días`;

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in duration-300">
      {/* =====================================================================
          HERO ÚNICO: TU PASO DE HOY + META ORAL INTEGRADA
      ====================================================================== */}
      <section
        aria-labelledby="home-hero-heading"
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 text-white p-5 sm:p-6 shadow-xl border border-slate-800 space-y-4"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-amber-400/15 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <h2
            id="home-hero-heading"
            className="text-2xl sm:text-3xl font-black tracking-tight leading-tight"
          >
            ¡Hallo, <span className="text-amber-400">{firstName}</span>!
          </h2>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-400/15 text-amber-300 border border-amber-400/30 whitespace-nowrap shrink-0">
            <Flame size={13} aria-hidden="true" />
            <span>{streakLabel}</span>
          </span>
        </div>

        <div className="relative z-10 space-y-1 min-w-0">
          <div className="text-[11px] font-black uppercase tracking-wider text-amber-400">
            TU PASO DE HOY
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-white leading-snug [text-wrap:balance]">
            {heroStep.title}
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed line-clamp-2">
            {heroStep.subtitle}
          </p>
        </div>

        <div className="relative z-10">
          <button
            type="button"
            onClick={heroStep.onLaunch}
            className="min-h-[48px] w-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-5 py-3 rounded-2xl transition shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 text-sm sm:text-base cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>Empezar ahora</span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="relative z-10 rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Mic size={16} className="text-slate-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
              <span className="text-slate-300 font-semibold">Hablar hoy:</span>
              <span className="text-white font-black">
                {dailyOralProgress.displayMinutes} / {dailyOralProgress.goalMinutes} min
              </span>
              {dailyOralProgress.goalReached && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  Meta cumplida
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenSpecialView?.('call')}
            aria-label="Llamada en vivo de 10 minutos"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-extrabold text-xs sm:text-sm transition shadow-xs shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            Llamar
          </button>
        </div>
      </section>

      {/* =====================================================================
          ESCRITORIO DE HERRAMIENTAS: 3 SECCIONES × 4 ICONOS = 12 BOTONES
      ====================================================================== */}
      <div className="space-y-5">
        {HOME_DESKTOP_SECTIONS.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`home-desktop-${section.id}`}
            className="space-y-2.5"
          >
            <h2
              id={`home-desktop-${section.id}`}
              className="text-base sm:text-lg font-black text-slate-900 tracking-tight px-0.5"
            >
              {section.title}
            </h2>

            <div className="grid grid-cols-4 gap-2 sm:gap-3.5">
              {section.items.map((item) => {
                const IconComp = DESKTOP_ICON_MAP[item.iconName] || Sparkles;
                const tintClass = DESKTOP_TINT_MAP[item.tint] || DESKTOP_TINT_MAP.indigo;
                const isSheet = item.kind === 'sheet';

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-haspopup={isSheet ? 'dialog' : undefined}
                    onClick={() =>
                      isSheet
                        ? onOpenSubcategorySheet?.(item)
                        : onExecuteDesktopAction?.(item.actionId)
                    }
                    className="relative min-h-[88px] sm:min-h-[104px] rounded-2xl bg-white border border-slate-200/90 hover:border-indigo-300 hover:shadow-md shadow-xs px-1.5 py-3 sm:p-4 flex flex-col items-center justify-center gap-2 text-center transition active:scale-[0.98] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 min-w-0"
                  >
                    {isSheet && (
                      <span
                        aria-hidden="true"
                        className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-slate-400"
                      />
                    )}
                    <div
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center shrink-0 ${tintClass}`}
                    >
                      <IconComp size={22} aria-hidden="true" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-800 leading-tight w-full">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

export default memo(HomeDashboard);
