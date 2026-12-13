import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Compass,
  FileText,
  HelpCircle,
  LayoutGrid,
  PlayCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  FAQ_ITEMS,
  HELP_TABS,
  HELP_ZONES,
  PRESENTATIONS_GUIDE,
  REPLAY_TOUR_META,
  START_GUIDE,
  WELCOME_TOUR_STEPS,
  filterToolsAtlas,
} from '../data/helpGuidesContent';
import { APP_VERSION } from '../config/appVersion';

const TAB_ICON_MAP = {
  compass: Compass,
  'file-text': FileText,
  grid: LayoutGrid,
  'help-circle': HelpCircle,
};

function resolveHelpTargetState(tab, topicId) {
  const allTools = filterToolsAtlas('', 'all');
  if (topicId === 'pyramid') {
    return { tab: 'start', highlightedTopicId: 'pyramid', expandedToolId: null };
  }
  if (topicId && allTools.some((t) => t.id === topicId)) {
    return { tab: 'tools', highlightedTopicId: topicId, expandedToolId: topicId };
  }
  const validTabIds = new Set(HELP_TABS.map((t) => t.id));
  return {
    tab: validTabIds.has(tab) ? tab : 'start',
    highlightedTopicId: topicId || null,
    expandedToolId: null,
  };
}

export default function HelpCenterModal({
  isOpen,
  onClose,
  initialTab = 'start',
  initialTopicId = null,
  onExecuteAction,
  onReplayTour,
}) {
  const titleId = useId();
  const initialResolved = useMemo(
    () => resolveHelpTargetState(initialTab, initialTopicId),
    [initialTab, initialTopicId]
  );

  const [syncKey, setSyncKey] = useState(
    () => `${Boolean(isOpen)}|${initialTab || 'start'}|${initialTopicId || ''}`
  );
  const [activeTab, setActiveTab] = useState(initialResolved.tab);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeZone, setActiveZone] = useState('all');
  const [expandedToolId, setExpandedToolId] = useState(initialResolved.expandedToolId);
  const [openFaqId, setOpenFaqId] = useState(FAQ_ITEMS[0]?.id || null);
  const [highlightedTopicId, setHighlightedTopicId] = useState(
    initialResolved.highlightedTopicId
  );

  const tabRefs = useRef({});
  const topicRefs = useRef({});

  const nextSyncKey = `${Boolean(isOpen)}|${initialTab || 'start'}|${initialTopicId || ''}`;
  if (nextSyncKey !== syncKey) {
    setSyncKey(nextSyncKey);
    if (isOpen) {
      const next = resolveHelpTargetState(initialTab, initialTopicId);
      setActiveTab(next.tab);
      setHighlightedTopicId(next.highlightedTopicId);
      setExpandedToolId(next.expandedToolId);
      if (next.tab === 'tools' && next.expandedToolId) {
        setSearchQuery('');
        setActiveZone('all');
      }
    }
  }

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !highlightedTopicId) return undefined;
    const timer = setTimeout(() => {
      const targetEl = topicRefs.current[highlightedTopicId];
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    return () => clearTimeout(timer);
  }, [isOpen, highlightedTopicId, activeTab]);

  const filteredTools = useMemo(
    () => filterToolsAtlas(searchQuery, activeZone),
    [searchQuery, activeZone]
  );

  if (!isOpen) return null;

  const handleTabKeyDown = (event, currentIndex) => {
    const count = HELP_TABS.length;
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTabId = HELP_TABS[nextIndex].id;
      setActiveTab(nextTabId);
      tabRefs.current[nextTabId]?.focus();
    }
  };

  const triggerAction = (actionId) => {
    if (!actionId) return;
    onExecuteAction?.(actionId);
  };

  return (
    <div
      className="fixed inset-0 z-[85] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      onClick={() => onClose?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-3xl max-h-[94dvh] sm:max-h-[88dvh] bg-white text-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden overflow-x-hidden"
      >
        {/* Header con safe-area */}
        <div className="shrink-0 bg-slate-900 text-white px-4 pb-3 pt-[max(0.875rem,env(safe-area-inset-top))] sm:px-6 border-b border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-sky-300 mb-1">
                <HelpCircle size={13} aria-hidden="true" />
                <span>Centro de Ayuda y Guías · v{APP_VERSION}</span>
              </div>
              <h2 id={titleId} className="text-lg sm:text-xl font-black leading-tight">
                Domina todo el ecosistema DeutschMeister PRO
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onClose?.()}
              aria-label="Cerrar Centro de Ayuda"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 flex items-center justify-center transition cursor-pointer"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          {/* Barra de 4 Pestañas Accesibles */}
          <div
            role="tablist"
            aria-label="Secciones del Centro de Ayuda"
            className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pt-3 -mx-1 px-1"
          >
            {HELP_TABS.map((tab, idx) => {
              const IconComp = TAB_ICON_MAP[tab.iconName] || HelpCircle;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  id={`help-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`min-h-[44px] shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs'
                      : 'bg-slate-800/80 text-slate-200 border-slate-700 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <IconComp size={15} aria-hidden="true" />
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Contenido Scrollable */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-5 bg-slate-50/60">
          {/* PESTAÑA 1: EMPIEZA AQUÍ */}
          {activeTab === 'start' && (
            <div role="tabpanel" aria-labelledby="help-tab-start" className="space-y-5">
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {START_GUIDE.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {START_GUIDE.subtitle}
                </p>
              </div>

              {/* Comparativa de 2 caminos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {START_GUIDE.paths.map((pathItem) => {
                  const isHighlighted = highlightedTopicId === pathItem.id;
                  return (
                    <article
                      key={pathItem.id}
                      ref={(el) => {
                        topicRefs.current[pathItem.id] = el;
                      }}
                      className={`rounded-2xl bg-white p-4 border-2 shadow-xs flex flex-col justify-between gap-3 transition ${
                        isHighlighted
                          ? 'border-indigo-600 ring-2 ring-indigo-300/70'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm sm:text-base font-black text-slate-900">
                            {pathItem.title}
                          </h4>
                          {isHighlighted && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 shrink-0">
                              Tu vista actual
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {pathItem.audience}
                        </p>
                        <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                          {pathItem.highlights.map((bullet) => (
                            <li key={bullet}>{bullet}</li>
                          ))}
                        </ul>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerAction(pathItem.actionId)}
                        className="min-h-[44px] w-full bg-slate-900 hover:bg-indigo-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span>{pathItem.actionLabel}</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    </article>
                  );
                })}
              </div>

              {/* Rutina diaria en 4 pasos */}
              <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs">
                <h4 className="text-sm font-black text-slate-900">
                  Rutina recomendada (15–30 min/día)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {START_GUIDE.dailyRoutine.map((item) => (
                    <div
                      key={item.step}
                      className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1"
                    >
                      <div className="text-xs font-black text-indigo-800">{item.title}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Leyenda oficial de 4 colores */}
              <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs">
                <h4 className="text-sm font-black text-slate-900">
                  Leyenda oficial de colores (género y plural)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {START_GUIDE.colorLegend.map((entry) => (
                    <div
                      key={entry.article}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1"
                    >
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black border ${entry.badgeClass}`}
                      >
                        {entry.article} · {entry.colorName}
                      </span>
                      <div className="text-[11px] font-bold text-slate-800">{entry.meaning}</div>
                      <div className="text-[11px] text-slate-500 italic">{entry.example}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PESTAÑA 2: CLASES Y 24 PRESENTACIONES PDF */}
          {activeTab === 'presentations' && (
            <div role="tabpanel" aria-labelledby="help-tab-presentations" className="space-y-4">
              <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-4 sm:p-5 space-y-2.5 shadow-sm">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black px-2.5 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30">
                  <FileText size={13} aria-hidden="true" />
                  <span>{PRESENTATIONS_GUIDE.badge}</span>
                </span>
                <h3 className="text-base sm:text-lg font-black leading-tight">
                  {PRESENTATIONS_GUIDE.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {PRESENTATIONS_GUIDE.subtitle}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {PRESENTATIONS_GUIDE.quickActions.map((act) => (
                    <button
                      key={act.actionId}
                      type="button"
                      onClick={() => triggerAction(act.actionId)}
                      className="min-h-[44px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-3.5 py-2 rounded-xl transition inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PlayCircle size={15} aria-hidden="true" />
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Desglose de las 24 presentaciones */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PRESENTATIONS_GUIDE.breakdown.map((grp) => (
                  <div
                    key={grp.id}
                    className="rounded-2xl bg-white border border-slate-200 p-3.5 space-y-1 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                        {grp.cefr}
                      </span>
                      <span className="text-xs font-extrabold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                        {grp.count} PDFs
                      </span>
                    </div>
                    <h4 className="text-sm font-black text-slate-900">{grp.title}</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">{grp.detail}</p>
                  </div>
                ))}
              </div>

              {/* Flujo en 3 pasos */}
              <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2.5 shadow-xs">
                <h4 className="text-sm font-black text-slate-900">
                  Cómo abrir y usar el Visor PDF seguro
                </h4>
                <div className="space-y-2">
                  {PRESENTATIONS_GUIDE.steps.map((s) => (
                    <div
                      key={s.step}
                      className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-0.5"
                    >
                      <div className="text-xs font-black text-slate-900">{s.title}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{s.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Nota modo sin conexión */}
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-start gap-2.5">
                <ShieldCheck size={18} className="text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs text-emerald-950 leading-relaxed">
                  {PRESENTATIONS_GUIDE.offlineCacheNote}
                </p>
              </div>
            </div>
          )}

          {/* PESTAÑA 3: ATLAS DE HERRAMIENTAS */}
          {activeTab === 'tools' && (
            <div role="tabpanel" aria-labelledby="help-tab-tools" className="space-y-3.5">
              {/* Buscador instantáneo + filtros de zona */}
              <div className="space-y-2.5 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="relative">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Buscar herramienta en el Atlas"
                    placeholder="Buscar (ej. PDF, Fahrmodus, verbos, Goethe, repaso)..."
                    className="w-full min-h-[44px] pl-9 pr-9 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5">
                  {HELP_ZONES.map((z) => {
                    const isZoneActive = activeZone === z.id;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        aria-pressed={isZoneActive}
                        onClick={() => setActiveZone(z.id)}
                        className={`min-h-[44px] shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                          isZoneActive
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {z.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fichas del Atlas */}
              {filteredTools.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-700">
                    No encontramos herramientas que coincidan con «{searchQuery}».
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveZone('all');
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Ver las 9 herramientas
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredTools.map((tool) => {
                    const isHighlighted = highlightedTopicId === tool.id;
                    const isExpanded =
                      expandedToolId === tool.id ||
                      isHighlighted ||
                      searchQuery.trim().length > 0;
                    return (
                      <article
                        key={tool.id}
                        ref={(el) => {
                          topicRefs.current[tool.id] = el;
                        }}
                        className={`rounded-2xl bg-white border-2 p-3.5 sm:p-4 shadow-xs space-y-2.5 transition ${
                          isHighlighted
                            ? 'border-indigo-600 ring-2 ring-indigo-300/70'
                            : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <span className="inline-flex text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {tool.badge}
                            </span>
                            <h4 className="text-sm sm:text-base font-black text-slate-900 leading-snug">
                              {tool.title}
                            </h4>
                          </div>
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedToolId((prev) => (prev === tool.id ? null : tool.id))
                            }
                            aria-label={isExpanded ? `Contraer ${tool.title}` : `Expandir ${tool.title}`}
                            className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer"
                          >
                            <ChevronDown
                              size={18}
                              className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="space-y-2 pt-1 text-xs text-slate-700 leading-relaxed">
                            <p>
                              <strong className="text-slate-900">¿Qué es? </strong>
                              {tool.whatIs}
                            </p>
                            <p>
                              <strong className="text-slate-900">¿Cuándo usarla? </strong>
                              {tool.whenToUse}
                            </p>
                            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-amber-950">
                              <strong>Truco clave: </strong>
                              {tool.proTip}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => triggerAction(tool.actionId)}
                            className="min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>{tool.actionLabel || 'Abrir ahora'}</span>
                            <ArrowRight size={14} aria-hidden="true" />
                          </button>
                          {tool.secondaryActionId && (
                            <button
                              type="button"
                              onClick={() => triggerAction(tool.secondaryActionId)}
                              className="min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer"
                            >
                              {tool.secondaryActionLabel}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* PESTAÑA 4: PREGUNTAS FRECUENTES */}
          {activeTab === 'faq' && (
            <div role="tabpanel" aria-labelledby="help-tab-faq" className="space-y-4">
              <div className="space-y-2">
                {FAQ_ITEMS.map((item) => {
                  const isOpenFaq = openFaqId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpenFaq}
                        onClick={() => setOpenFaqId((prev) => (prev === item.id ? null : item.id))}
                        className="w-full min-h-[48px] px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition cursor-pointer"
                      >
                        <span className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                          {item.question}
                        </span>
                        <ChevronDown
                          size={18}
                          className={`text-slate-500 shrink-0 transition-transform ${
                            isOpenFaq ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {isOpenFaq && (
                        <div className="px-4 pb-4 pt-1 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-100">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Botón para repetir el Tour de Bienvenida de 3 pasos */}
              <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-900">
                    <Sparkles size={15} className="text-indigo-600 shrink-0" aria-hidden="true" />
                    <span>Tour rápido ({WELCOME_TOUR_STEPS.length} pasos)</span>
                  </div>
                  <p className="text-xs text-indigo-900/80 leading-relaxed">
                    {REPLAY_TOUR_META.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReplayTour?.()}
                  className="min-h-[44px] shrink-0 bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs px-4 py-2 rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{REPLAY_TOUR_META.label}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
