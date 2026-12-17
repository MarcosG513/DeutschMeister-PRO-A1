import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Car,
  CheckCircle2,
  ChevronDown,
  Compass,
  FileText,
  GraduationCap,
  Headphones,
  Layers,
  List,
  MessageCircle,
  Mic,
  PenTool,
  PlayCircle,
  Trophy,
} from 'lucide-react';
import { DRIVING_ACADEMY_CLASS_COUNT } from '../data/drivingAcademyMeta';
import { countUniqueVocabularyCards } from '../utils/helpers';
import { computeStageProgress } from '../utils/learningPathEngine';

const SkillPyramidHub = lazy(() => import('./SkillPyramidHub'));

const EXPLORER_TABS = [
  { id: 'chapters', labelPrefix: 'Capítulos', icon: BookOpen },
  { id: 'studyPlan', labelPrefix: 'Clases Magistrales', icon: GraduationCap },
  { id: 'goethe', labelPrefix: 'Módulos Goethe', icon: Trophy },
];

const QUICK_SCENARIO_CHAPTER_IDS = [
  { id: 3, label: 'Kap. 3 · Personas' },
  { id: 8, label: 'Kap. 8 · Comida' },
  { id: 13, label: 'Kap. 13 · Auto' },
  { id: 16, label: 'Kap. 16 · Trabajo/Examen' },
  { id: 17, label: 'Kap. 17 · IT y Digital' },
  { id: 18, label: 'Kap. 18 · Solar/Indoor' },
  { id: 20, label: 'Kap. 20 · Herramientas' },
];

const STAGE_UI_META = [
  {
    level: 'A1',
    title: 'Etapa 1 · Cimientos A1',
    desc: 'Posición V2, género, acusativo, dativo, tiempos base y cortesía.',
    fallbackId: 'sp_1',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    barClass: 'bg-emerald-500',
    cardBorder: 'border-emerald-200 hover:border-emerald-400',
  },
  {
    level: 'A2',
    title: 'Etapa 2 · Puente A2 & DTZ',
    desc: 'Verbos + preposición, da-/wo-, ob/W-Frage, modales en Präteritum y trámites.',
    fallbackId: 'sp_a2_1',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    barClass: 'bg-sky-500',
    cardBorder: 'border-sky-200 hover:border-sky-400',
  },
  {
    level: 'B1',
    title: 'Etapa 3 · Dominio B1 & Técnica',
    desc: 'Nebensätze (weil, obwohl, damit), cohesión lógica, Plusquamperfekt y Passiv.',
    fallbackId: 'sp_13',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    barClass: 'bg-amber-500',
    cardBorder: 'border-amber-200 hover:border-amber-400',
  },
];

function MyRouteView({
  chapters = [],
  studyPlanModules = [],
  goetheModules = [],
  studiedCardsCount = 0,
  masteredCardsCount = 0,
  totalUniqueCardsCount,
  streakSummary = null,
  skillProgress = null,
  srsStats = null,
  completedModuleIds = [],
  studiedCardIds = [],
  learningMethod = 'official_cefr',
  onChangeLearningMethod,
  pyramidState = null,
  pyramidMetrics = null,
  grammarBridge = null,
  onChangePyramidSpecialty,
  onLaunchPyramidAction,
  onManualValidatePyramidStep,
  onOpenPyramidDiagnostic,
  onOpenOnboarding,
  onStartSrsReview,
  onOpenChapter,
  onOpenStudyPlan,
  onOpenGoetheModule,
  onOpenSpecialView,
  onOpenHelpCenter,
  initialExplorerTab = 'chapters',
  focusExplorerNonce = 0,
}) {
  const [explorerSelection, setExplorerSelection] = useState({
    nonce: focusExplorerNonce,
    tab: initialExplorerTab || 'chapters',
    open: true,
  });
  const [isStagesOpen, setIsStagesOpen] = useState(true);
  const tabRefs = useRef({});
  const explorerSectionRef = useRef(null);

  const activeExplorerTab =
    explorerSelection.nonce === focusExplorerNonce
      ? explorerSelection.tab
      : initialExplorerTab || 'chapters';
  const isExplorerOpen =
    explorerSelection.nonce === focusExplorerNonce ? explorerSelection.open : true;

  useEffect(() => {
    if (!focusExplorerNonce) return undefined;
    const timer = setTimeout(() => {
      explorerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      explorerSectionRef.current?.focus?.({ preventScroll: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [focusExplorerNonce]);

  const chapterMap = useMemo(() => {
    const map = new Map();
    chapters.forEach((chap) => map.set(Number(chap.id), chap));
    return map;
  }, [chapters]);

  const quickScenarioChapters = useMemo(
    () =>
      QUICK_SCENARIO_CHAPTER_IDS.filter((item) => chapterMap.has(item.id)).map((item) => ({
        ...item,
        chapter: chapterMap.get(item.id),
      })),
    [chapterMap]
  );

  const stageProgress = useMemo(
    () =>
      computeStageProgress({
        completedModuleIds,
        studyPlanModules,
        goetheModules,
        studiedCardIds,
        chapters,
      }),
    [completedModuleIds, studyPlanModules, goetheModules, studiedCardIds, chapters]
  );

  const resolvedTotalUniqueCardsCount = useMemo(() => {
    const provided = Number(totalUniqueCardsCount);
    if (Number.isFinite(provided) && provided > 0) return provided;
    return countUniqueVocabularyCards(chapters);
  }, [totalUniqueCardsCount, chapters]);

  const progressPercentage =
    resolvedTotalUniqueCardsCount > 0
      ? Math.min(100, Math.round((masteredCardsCount / resolvedTotalUniqueCardsCount) * 100))
      : 0;

  const completedModulesSet = useMemo(
    () => new Set(completedModuleIds || []),
    [completedModuleIds]
  );

  const isPyramidMethod = learningMethod === 'skill_pyramid';
  const activeRoutePercent = isPyramidMethod
    ? (pyramidMetrics?.overallPercent ?? progressPercentage)
    : stageProgress.curriculumPercent;

  const handleTabKeyDown = (event, currentIndex) => {
    const count = EXPLORER_TABS.length;
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTabId = EXPLORER_TABS[nextIndex].id;
      setExplorerSelection({ nonce: focusExplorerNonce, tab: nextTabId, open: true });
      const nextTabEl = tabRefs.current[nextTabId];
      nextTabEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      nextTabEl?.focus();
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Cabecera: Tu ruta activa + selector Plan Estructurado <-> Pirámide */}
      <section
        aria-label="Tu ruta activa y método de aprendizaje"
        className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-black uppercase tracking-wider text-slate-600">
                Tu ruta activa
              </h2>
              <div className="text-xs sm:text-sm font-bold text-slate-800 mt-0.5">
                Vocabulario dominado {masteredCardsCount}/{resolvedTotalUniqueCardsCount} ({progressPercentage}%)
                {studiedCardsCount > 0 && ` · ${studiedCardsCount} vistas`}
                {!isPyramidMethod &&
                  ` · Currículo ${stageProgress.totalCurriculumCompleted}/${stageProgress.totalCurriculumModules} (${stageProgress.curriculumPercent}%)`}
              </div>
            </div>
            {(isPyramidMethod
              ? typeof onOpenPyramidDiagnostic === 'function'
              : typeof onOpenOnboarding === 'function') && (
              <button
                type="button"
                onClick={() => (isPyramidMethod ? onOpenPyramidDiagnostic?.() : onOpenOnboarding?.())}
                className="min-h-[44px] sm:hidden inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 cursor-pointer shrink-0"
              >
                <Compass size={14} aria-hidden="true" />
                <span>Diagnóstico</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Selector de método de aprendizaje"
              className="grid grid-cols-2 sm:inline-flex gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 flex-1 sm:flex-initial"
            >
              <button
                type="button"
                aria-pressed={!isPyramidMethod}
                onClick={() => onChangeLearningMethod?.('official_cefr')}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  !isPyramidMethod
                    ? 'bg-white text-indigo-700 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap size={16} aria-hidden="true" />
                <span>Plan Estructurado A1–B1</span>
              </button>
              <button
                type="button"
                aria-pressed={isPyramidMethod}
                onClick={() => onChangeLearningMethod?.('skill_pyramid')}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  isPyramidMethod
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers size={16} aria-hidden="true" />
                <span>Pirámide 5 Habilidades</span>
              </button>
            </div>

            {(isPyramidMethod
              ? typeof onOpenPyramidDiagnostic === 'function'
              : typeof onOpenOnboarding === 'function') && (
              <button
                type="button"
                onClick={() => (isPyramidMethod ? onOpenPyramidDiagnostic?.() : onOpenOnboarding?.())}
                className="hidden sm:inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition cursor-pointer shrink-0"
              >
                <Compass size={14} aria-hidden="true" />
                <span>Diagnóstico</span>
              </button>
            )}
          </div>
        </div>

        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-indigo-600 rounded-full transition-all duration-500"
            style={{ width: `${Math.max(4, activeRoutePercent)}%` }}
          />
        </div>
      </section>

      {isPyramidMethod ? (
        <Suspense
          fallback={
            <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center text-sm font-bold text-slate-500">
              Cargando Pirámide de 5 Habilidades...
            </div>
          }
        >
          <SkillPyramidHub
            pyramidState={pyramidState}
            pyramidMetrics={pyramidMetrics}
            grammarBridge={grammarBridge}
            srsStats={srsStats}
            onChangeSpecialty={onChangePyramidSpecialty}
            onLaunchAction={onLaunchPyramidAction}
            onManualValidateStep={onManualValidatePyramidStep}
            onOpenDiagnostic={onOpenPyramidDiagnostic}
            onStartSrsReview={onStartSrsReview}
            onOpenHelp={onOpenHelpCenter}
          />
        </Suspense>
      ) : (
        <>
          {/* Mapa Progresivo A1 -> A2 -> B1 */}
          <section
            aria-labelledby="route-stages-heading"
            className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setIsStagesOpen((prev) => !prev)}
              aria-expanded={isStagesOpen}
              className="w-full min-h-[56px] p-4 sm:px-6 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition cursor-pointer"
            >
              <div className="min-w-0">
                <h2
                  id="route-stages-heading"
                  className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2 [text-wrap:balance]"
                >
                  <Compass className="text-indigo-600 shrink-0" size={22} aria-hidden="true" />
                  <span>Mapa Progresivo A1 → A2 → B1</span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  3 etapas sin bloqueos + rutas directas (Vida diaria, Goethe/DTZ y Fahrmodus).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline-flex text-xs font-extrabold px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                  {stageProgress.totalCurriculumCompleted} / {stageProgress.totalCurriculumModules} ({stageProgress.curriculumPercent}%)
                </span>
                <ChevronDown
                  size={20}
                  className={`text-slate-500 transition-transform ${isStagesOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </div>
            </button>

            {isStagesOpen && (
              <div className="px-4 pb-5 sm:px-6 sm:pb-6 pt-1 space-y-4 border-t border-slate-100">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
                  {STAGE_UI_META.map((meta) => {
                    const st = stageProgress.stages?.[meta.level] || {
                      completedCount: 0,
                      totalCount: 0,
                      percent: 0,
                      modules: [],
                      completedIds: [],
                    };
                    const doneSet = new Set(st.completedIds || []);
                    const nextInStage =
                      (st.modules || []).find((m) => !doneSet.has(m.id)) ||
                      st.modules?.[0] ||
                      { id: meta.fallbackId };

                    return (
                      <article
                        key={meta.level}
                        className={`bg-slate-50/40 rounded-2xl border-2 p-4 shadow-xs transition flex flex-col justify-between gap-3 ${meta.cardBorder}`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-black border ${meta.badgeClass}`}>
                              {meta.level}
                            </span>
                            <span className="text-xs font-extrabold text-slate-600">
                              {st.completedCount}/{st.totalCount} clases ({st.percent}%)
                            </span>
                          </div>
                          <h3 className="text-base font-black text-slate-900">{meta.title}</h3>
                          <p className="text-xs text-slate-600 leading-relaxed">{meta.desc}</p>
                        </div>

                        <div className="space-y-2.5">
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${meta.barClass}`}
                              style={{ width: `${st.percent}%` }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenStudyPlan?.(nextInStage.id)}
                            className="min-h-[44px] w-full bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <span>
                              {st.completedCount > 0 && st.completedCount < st.totalCount
                                ? `Continuar ${meta.level}`
                                : `Abrir etapa ${meta.level}`}
                            </span>
                            <ArrowRight size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Accesos rápidos de contexto */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                  <article className="bg-white rounded-2xl border border-sky-200 p-4 shadow-xs flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                        <MessageCircle size={17} className="text-sky-600 shrink-0" aria-hidden="true" />
                        <span>Vida Diaria, DTZ y Taller Indoor</span>
                      </h3>
                      <p className="text-xs text-slate-600">
                        Accede directo a los capítulos más consultados (<em>Redemittel</em> Kap. 22, StVO Auto, Solar Indoor).
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {quickScenarioChapters.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onOpenChapter?.(item.id, 'flashcards')}
                            className="min-h-[44px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-900 border border-slate-200 text-xs font-semibold transition cursor-pointer"
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenChapter?.(22, 'flashcards')}
                      className="min-h-[44px] w-full bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                    >
                      Abrir Kapitel 22: Redemittel
                    </button>
                  </article>

                  <article className="bg-white rounded-2xl border border-purple-200 p-4 shadow-xs flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                        <Trophy size={17} className="text-purple-600 shrink-0" aria-hidden="true" />
                        <span>Simulacros estilo Goethe &amp; DTZ</span>
                      </h3>
                      <p className="text-xs text-slate-600">
                        Las 4 pruebas de práctica con su presentación de estudio y pestañas Puente A2/DTZ integradas.
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {goetheModules.map((mod) => (
                          <button
                            key={mod.id}
                            type="button"
                            onClick={() => onOpenGoetheModule?.(mod.id)}
                            className="min-h-[44px] bg-purple-600 hover:bg-purple-700 text-white font-bold px-2.5 py-1.5 rounded-xl text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <PlayCircle size={14} className="shrink-0" aria-hidden="true" />
                            <span className="truncate">{mod.title.split(' ')[0]}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSpecialView?.('quiz')}
                      className="min-h-[44px] w-full bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                    >
                      Quiz Rápido A1–B1 y Repaso
                    </button>
                  </article>

                  <article className="bg-slate-900 text-white rounded-2xl border border-emerald-500/40 p-4 shadow-xs flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <h3 className="text-sm sm:text-base font-black text-emerald-300 flex items-center gap-2">
                        <Car size={18} className="shrink-0" aria-hidden="true" />
                        <span>Fahrmodus Manos Libres</span>
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {DRIVING_ACADEMY_CLASS_COUNT} clases guiadas en 4 olas + repaso inteligente al volante, 100 % sin internet.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSpecialView?.('driving')}
                      className="min-h-[44px] w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-4 py-2 rounded-xl text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Car size={16} aria-hidden="true" />
                      <span>Lanzar Fahrmodus</span>
                    </button>
                  </article>
                </div>
              </div>
            )}
          </section>

          {/* Equilibrio real en 4 habilidades */}
          <section
            aria-labelledby="route-skills-heading"
            className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="route-skills-heading" className="text-sm sm:text-base font-black text-slate-900">
                    Tu equilibrio A1–B1 en 4 habilidades
                  </h2>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                    Nivel {skillProgress?.activeLevel || 'A1'} · Media {skillProgress?.overallA1Percent || 0}%
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-600">
                  Basado en actividades evaluadas y precisión real; toca cualquier habilidad para practicar.
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0" aria-label="Actividad semanal Lunes a Domingo">
                {(streakSummary?.weekDays || []).map((wd) => (
                  <span
                    key={wd.key}
                    className={`w-6 h-6 rounded-full text-[10px] font-black flex items-center justify-center border ${
                      wd.active
                        ? 'bg-amber-400 border-amber-500 text-slate-950'
                        : wd.isToday
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {wd.key}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                {
                  data: skillProgress?.speaking,
                  fallbackLabel: 'Hablar',
                  fallbackTarget: 'roleplay',
                  icon: Mic,
                  barClass: 'bg-emerald-500',
                  badgeClass: 'text-emerald-700 bg-emerald-50',
                },
                {
                  data: skillProgress?.listening,
                  fallbackLabel: 'Escuchar',
                  fallbackTarget: 'driving',
                  icon: Headphones,
                  barClass: 'bg-sky-500',
                  badgeClass: 'text-sky-700 bg-sky-50',
                },
                {
                  data: skillProgress?.writing,
                  fallbackLabel: 'Escribir',
                  fallbackTarget: 'quiz',
                  icon: PenTool,
                  barClass: 'bg-indigo-500',
                  badgeClass: 'text-indigo-700 bg-indigo-50',
                },
                {
                  data: skillProgress?.reading,
                  fallbackLabel: 'Leer',
                  fallbackTarget: 'reading',
                  icon: BookOpen,
                  barClass: 'bg-amber-500',
                  badgeClass: 'text-amber-800 bg-amber-50',
                },
              ].map(({ data, fallbackLabel, fallbackTarget, icon: IconComp, barClass, badgeClass }) => {
                const pct = data?.percent ?? 0;
                const validEvents = data?.validEvents ?? 0;
                const targetVolume = data?.targetVolume ?? 50;
                const avgAccuracyPct = data?.avgAccuracyPct ?? 0;
                const target = data?.quickTargetView || fallbackTarget;
                return (
                  <button
                    key={fallbackLabel}
                    type="button"
                    onClick={() => onOpenSpecialView?.(target)}
                    className="min-h-[72px] p-3 rounded-xl border border-slate-200 hover:border-indigo-300 bg-slate-50/40 transition text-left flex flex-col justify-between gap-1.5 cursor-pointer min-w-0"
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 truncate">
                        <IconComp size={14} className="shrink-0 text-slate-600" aria-hidden="true" />
                        <span>{data?.label || fallbackLabel}</span>
                      </span>
                      <span className={`text-[11px] font-black px-2 py-0.5 rounded-full shrink-0 ${badgeClass}`}>
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full transition-all duration-500 ${barClass}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-[10px] font-semibold text-slate-600 truncate w-full">
                      {validEvents}/{targetVolume} válidas · Precisión {avgAccuracyPct}%
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Explorador completo del currículo (siempre accesible directo desde Clases A1-B1 o Vocabulario) */}
      <section
        ref={explorerSectionRef}
        tabIndex={-1}
        aria-labelledby="explorer-heading"
        className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
      >
        <button
          type="button"
          onClick={() =>
            setExplorerSelection((prev) => ({
              nonce: focusExplorerNonce,
              tab: prev.nonce === focusExplorerNonce ? prev.tab : initialExplorerTab || 'chapters',
              open: !(prev.nonce === focusExplorerNonce ? prev.open : true),
            }))
          }
          aria-expanded={isExplorerOpen}
          className="w-full min-h-[56px] p-4 sm:px-6 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition cursor-pointer"
        >
          <div className="min-w-0">
            <h2 id="explorer-heading" className="text-lg sm:text-xl font-black text-slate-900">
              Explorador del currículo
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Salta directamente a cualquier capítulo, clase magistral ({studyPlanModules.length} PDFs) o prueba Goethe / DTZ ({goetheModules.length} PDFs).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex text-xs font-extrabold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              {chapters.length} Cap. · {studyPlanModules.length} PDFs · {goetheModules.length} Goethe
            </span>
            <ChevronDown
              size={20}
              className={`text-slate-500 transition-transform ${isExplorerOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </div>
        </button>

        {isExplorerOpen && (
          <div className="px-4 pb-5 sm:px-6 sm:pb-6 pt-2 space-y-4 border-t border-slate-100">
            <div
              role="tablist"
              aria-label="Categorías del currículo"
              className="flex flex-nowrap items-center gap-2 overflow-x-auto border-b border-slate-200 pb-px"
            >
              {EXPLORER_TABS.map((tab, idx) => {
                const TabIcon = tab.icon;
                const isSelected = activeExplorerTab === tab.id;
                const count =
                  tab.id === 'chapters'
                    ? chapters.length
                    : tab.id === 'studyPlan'
                      ? studyPlanModules.length
                      : goetheModules.length;

                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    id={`explorer-tab-${tab.id}`}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => {
                      setExplorerSelection({ nonce: focusExplorerNonce, tab: tab.id, open: true });
                      tabRefs.current[tab.id]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                    }}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold border-b-2 transition cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 text-indigo-700 bg-indigo-50/70 rounded-t-xl'
                        : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-xl'
                    }`}
                  >
                    <TabIcon size={16} aria-hidden="true" />
                    <span>{tab.labelPrefix}</span>
                    <span
                      className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                        isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              id="explorer-panel-chapters"
              role="tabpanel"
              aria-labelledby="explorer-tab-chapters"
              hidden={activeExplorerTab !== 'chapters'}
              className={
                activeExplorerTab === 'chapters'
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1'
                  : 'hidden'
              }
            >
              {chapters.map((chap) => {
                const cleanTitle = chap.title.replace(/^(Capítulo|Kapitel)\s+\d+:\s*/i, '');
                const wordCount = chap.words?.length || 0;
                return (
                  <div
                    key={chap.id}
                    className="flex items-stretch gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-indigo-50/40 transition p-1.5 min-w-0"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenChapter?.(chap.id, 'flashcards')}
                      className="min-h-[44px] flex-1 flex items-center gap-2.5 px-2.5 py-1.5 text-left min-w-0 cursor-pointer rounded-lg"
                    >
                      <span className="text-xl shrink-0" aria-hidden="true">
                        {chap.emoji || '📘'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                          Kapitel {chap.id} · {wordCount} términos
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                          {cleanTitle}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChapter?.(chap.id, 'table')}
                      title={`Ver Kapitel ${chap.id} en formato tabla`}
                      aria-label={`Ver Kapitel ${chap.id} en formato tabla`}
                      className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg bg-white hover:bg-slate-800 text-slate-600 hover:text-white border border-slate-200 transition cursor-pointer"
                    >
                      <List size={15} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div
              id="explorer-panel-studyPlan"
              role="tabpanel"
              aria-labelledby="explorer-tab-studyPlan"
              hidden={activeExplorerTab !== 'studyPlan'}
              className={
                activeExplorerTab === 'studyPlan'
                  ? 'grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1'
                  : 'hidden'
              }
            >
              {studyPlanModules.map((mod, index) => {
                const firstSubtitle = mod.slides?.[0]?.subtitle;
                const slideCount = mod.slides?.length || 0;
                const level = mod.cefrLevel || 'A1';
                const isCompleted = completedModulesSet.has(mod.id);
                const badgeStyle =
                  level === 'B1'
                    ? 'bg-amber-100 text-amber-900 border border-amber-300/70'
                    : level === 'A2'
                      ? 'bg-sky-100 text-sky-900 border border-sky-300/70'
                      : 'bg-emerald-100 text-emerald-800';
                const numBgStyle =
                  level === 'B1'
                    ? 'bg-amber-100 text-amber-900'
                    : level === 'A2'
                      ? 'bg-sky-100 text-sky-800'
                      : 'bg-indigo-100 text-indigo-700';

                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => onOpenStudyPlan?.(mod.id)}
                    className="min-h-[44px] w-full flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-indigo-50/50 transition text-left cursor-pointer min-w-0"
                  >
                    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg font-black text-xs shrink-0 mt-0.5 ${numBgStyle}`}>
                      {mod.stageOrder || index + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 truncate">
                            {mod.stageLabel || 'Clase Magistral'} · {slideCount} bloques
                          </span>
                          <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded-full shrink-0 ${badgeStyle}`}>
                            {level}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {mod.presentationStoragePath && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                              <FileText size={10} aria-hidden="true" />
                              <span>PDF</span>
                            </span>
                          )}
                          <CheckCircle2
                            size={14}
                            className={`shrink-0 ${isCompleted ? 'text-emerald-600' : 'text-slate-300'}`}
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900 leading-snug [text-wrap:balance]">
                        {mod.title}
                      </div>
                      {firstSubtitle && (
                        <div className="text-[11px] text-slate-600 truncate">
                          {firstSubtitle}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              id="explorer-panel-goethe"
              role="tabpanel"
              aria-labelledby="explorer-tab-goethe"
              hidden={activeExplorerTab !== 'goethe'}
              className={
                activeExplorerTab === 'goethe'
                  ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1'
                  : 'hidden'
              }
            >
              {goetheModules.map((pres) => (
                <button
                  key={pres.id}
                  type="button"
                  onClick={() => onOpenGoetheModule?.(pres.id)}
                  className="min-h-[44px] w-full flex items-start gap-3 p-4 rounded-xl border border-purple-200/80 bg-purple-50/40 hover:bg-purple-50 hover:border-purple-400 transition text-left cursor-pointer min-w-0"
                >
                  <div className="p-2 rounded-xl bg-purple-600 text-white shrink-0 mt-0.5">
                    <Trophy size={18} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-black text-slate-900 leading-snug [text-wrap:balance]">
                        {pres.title}
                      </div>
                      {pres.presentationStoragePath && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 shrink-0">
                          <FileText size={10} aria-hidden="true" />
                          <span>PDF</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 leading-relaxed [text-wrap:pretty]">
                      {pres.desc || `${pres.slides?.length || 0} diapositivas de práctica guiada`}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 pt-0.5">
                      <span>Iniciar práctica guiada</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default memo(MyRouteView);
