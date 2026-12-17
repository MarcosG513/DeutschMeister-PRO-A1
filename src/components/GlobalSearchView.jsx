import { memo, useMemo } from 'react';
import { ArrowRight, BookOpen, LayoutGrid, List, Search, Volume2, X } from 'lucide-react';
import { splitGermanTitle } from '../utils/helpers';

const QUICK_SEARCH_TERMS = ['Bahnhof', 'essen', 'Termin', 'Wechselrichter', 'brauchen', 'Bürgeramt'];

const QUICK_CHAPTER_IDS = [22, 18, 16, 13];

function normalizeSearchStr(str) {
  return str
    ? String(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
    : '';
}

function GlobalSearchView({
  chapters = [],
  searchTerm = '',
  onChangeSearchTerm,
  onOpenChapter,
  onOpenResultsInView,
  onSpeakText,
}) {
  const totalTermsCount = useMemo(
    () => chapters.reduce((acc, chap) => acc + (chap.words?.length || 0), 0),
    [chapters]
  );

  const quickChapters = useMemo(
    () =>
      QUICK_CHAPTER_IDS.map((id) => chapters.find((c) => Number(c.id) === id)).filter(Boolean),
    [chapters]
  );

  const matches = useMemo(() => {
    const normTerm = normalizeSearchStr(searchTerm);
    if (!normTerm) return [];
    const results = [];
    for (const chap of chapters) {
      for (const word of chap.words || []) {
        if (
          normalizeSearchStr(word.de).includes(normTerm) ||
          normalizeSearchStr(word.es).includes(normTerm) ||
          normalizeSearchStr(word.pron).includes(normTerm) ||
          normalizeSearchStr(word.type).includes(normTerm) ||
          (word.category && normalizeSearchStr(word.category).includes(normTerm))
        ) {
          results.push({
            ...word,
            chapterId: chap.id,
            chapterTitle: chap.title,
            chapterEmoji: chap.emoji || '📘',
          });
        }
      }
    }
    return results;
  }, [chapters, searchTerm]);

  const visibleMatches = useMemo(() => matches.slice(0, 60), [matches]);
  const hasQuery = searchTerm.trim().length > 0;

  return (
    <section aria-labelledby="global-search-heading" className="space-y-5 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
        <div>
          <h2 id="global-search-heading" className="text-lg sm:text-xl font-black text-slate-900">
            Buscar en todo el vocabulario
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Busca al instante entre {chapters.length} capítulos y {totalTermsCount.toLocaleString('es-ES')} entradas en alemán o español.
          </p>
        </div>

        <div className="relative flex items-center">
          <label htmlFor="global-vocab-search" className="sr-only">
            Buscar palabra en alemán o español
          </label>
          <Search
            size={18}
            className="absolute left-3.5 text-slate-500 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="global-vocab-search"
            type="search"
            value={searchTerm}
            onChange={(e) => onChangeSearchTerm?.(e.target.value)}
            placeholder="Escribe una palabra (ej. Bahnhof, essen, cita)..."
            className="w-full min-h-[48px] pl-10 pr-12 py-2.5 rounded-2xl bg-slate-50 border border-slate-300 text-sm sm:text-base text-slate-900 placeholder-slate-500 focus:outline-none focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 transition"
          />
          {hasQuery && (
            <button
              type="button"
              onClick={() => onChangeSearchTerm?.('')}
              aria-label="Limpiar búsqueda"
              title="Limpiar búsqueda"
              className="absolute right-1.5 min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center transition cursor-pointer"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        {!hasQuery && (
          <div className="space-y-4 pt-1">
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Búsquedas sugeridas
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_SEARCH_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => onChangeSearchTerm?.(term)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs sm:text-sm font-bold transition cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            {quickChapters.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Capítulos más consultados
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {quickChapters.map((chap) => (
                    <button
                      key={chap.id}
                      type="button"
                      onClick={() => onOpenChapter?.(chap.id, 'flashcards')}
                      className="min-h-[52px] flex items-center justify-between gap-3 p-3 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-indigo-50/50 hover:border-indigo-300 text-left transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xl shrink-0" aria-hidden="true">
                          {chap.emoji || '📘'}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[11px] font-extrabold uppercase text-indigo-700">
                            Kapitel {chap.id}
                          </span>
                          <span className="block text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {chap.title.replace(/^(Capítulo|Kapitel)\s+\d+:\s*/i, '')}
                          </span>
                        </span>
                      </span>
                      <ArrowRight size={16} className="text-slate-400 shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {hasQuery && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
            <div className="text-xs sm:text-sm font-bold text-slate-800">
              {matches.length === 0
                ? `Sin coincidencias para "${searchTerm.trim()}".`
                : matches.length === 1
                  ? '1 resultado encontrado'
                  : `${matches.length} resultados encontrados`}
            </div>
            {matches.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenResultsInView?.('flashcards')}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <LayoutGrid size={15} aria-hidden="true" />
                  <span>Ver en Flashcards</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenResultsInView?.('table')}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <List size={15} aria-hidden="true" />
                  <span>Ver en Tabla</span>
                </button>
              </div>
            )}
          </div>

          {visibleMatches.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {visibleMatches.map((word, idx) => {
                const { main } = splitGermanTitle(word.de);
                const audioText = word.audioDe || main || word.de;
                return (
                  <article
                    key={`${word.chapterId}_${word.de}_${idx}`}
                    className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs flex items-center justify-between gap-3 min-w-0"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenChapter?.(word.chapterId, 'flashcards')}
                      className="min-h-[44px] flex-1 text-left min-w-0 cursor-pointer rounded-xl px-1 py-0.5 hover:bg-slate-50 transition"
                    >
                      <div className="text-sm sm:text-base font-black text-slate-900 truncate" lang="de">
                        {word.de}
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-slate-700 truncate">
                        {word.es}
                      </div>
                      <div className="text-[11px] font-bold text-indigo-700 flex items-center gap-1 mt-0.5 truncate">
                        <BookOpen size={12} aria-hidden="true" />
                        <span>
                          {word.chapterEmoji} Kap. {word.chapterId}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpeakText?.(audioText)}
                      aria-label={`Escuchar ${audioText}`}
                      title={`Escuchar ${audioText}`}
                      className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center transition cursor-pointer"
                    >
                      <Volume2 size={18} aria-hidden="true" />
                    </button>
                  </article>
                );
              })}
            </div>
          )}

          {matches.length > visibleMatches.length && (
            <p className="text-center text-xs font-semibold text-slate-600 pt-1">
              Mostrando los primeros {visibleMatches.length} resultados de {matches.length}. Refina tu búsqueda o ábrelos en Flashcards/Tabla.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export default memo(GlobalSearchView);
