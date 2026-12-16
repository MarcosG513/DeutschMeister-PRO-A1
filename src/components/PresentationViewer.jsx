import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { Presentation, X, ChevronLeft, ChevronRight, FileText, HelpCircle, CheckCircle2, Award, XCircle } from 'lucide-react';
import { goetheModules, studyPlanModules } from '../data/chapters';
import { recordModuleCompleted, recordSkillEvidence } from '../utils/helpers';
import { buildStudyPlanMicroQuiz, isStudyPlanModulePassing } from '../utils/realTelemetryEngine';
import { stopCurrentAudio } from '../services/aiAudioService';
import { useAccessibleModal } from '../hooks/useAccessibleModal';
import {
  protectGrammarHyphens,
  tokenizeInlineCodeWithPunctuation,
  SHORT_ITALIC_NOTE_MAX_CHARS,
} from '../utils/uiVisualHelpers';

const PresentationViewer = ({
  presentation,
  onClose,
  cardImages,
  generateCardImage,
  isImageLoading,
  openAiTutor,
  setFullscreenImage,
  unlockedCards,
  speakText,
  lazyLoadImage,
  onOpenPdfPresentation,
  onOpenHelp = null,
  onNextModule
}) => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [prevPresId, setPrevPresId] = useState(presentation?.id);
  const [visitedSlides, setVisitedSlides] = useState(() => new Set([0]));
  const [showMicroQuiz, setShowMicroQuiz] = useState(false);
  const [pendingExitAction, setPendingExitAction] = useState('close');
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizResult, setQuizResult] = useState(null);
  const [slideCoverageWarning, setSlideCoverageWarning] = useState('');
  const mainRef = useRef(null);
  const microQuizDialogRef = useRef(null);

  useAccessibleModal(showMicroQuiz, () => setShowMicroQuiz(false), microQuizDialogRef);

  if (presentation?.id !== prevPresId) {
    setPrevPresId(presentation?.id);
    setCurrentSlide(0);
    setVisitedSlides(new Set([0]));
    setShowMicroQuiz(false);
    setQuizAnswers({});
    setQuizResult(null);
    setSlideCoverageWarning('');
  }

  useEffect(() => {
    return () => {
      stopCurrentAudio();
    };
  }, [currentSlide, presentation?.id]);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [currentSlide, presentation?.id]);

  const goToSlide = (idx) => {
    setCurrentSlide(idx);
    setSlideCoverageWarning('');
    setVisitedSlides((prev) => {
      if (prev.has(idx)) return prev;
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  };

  const nextSlide = () => {
    if (presentation && currentSlide < presentation.slides.length - 1) {
      goToSlide(currentSlide + 1);
    }
  };

  const prevSlide = () => {
    if (currentSlide > 0) {
      goToSlide(currentSlide - 1);
    }
  };

  const microQuizQuestions = useMemo(
    () => buildStudyPlanMicroQuiz(presentation),
    [presentation]
  );

  if (!presentation) return null;

  let currentCollection = goetheModules;
  let currentModuleIndex = goetheModules.findIndex(m => m.id === presentation?.id);

  // Si no está en Goethe, buscamos en el Plan de Estudios
  if (currentModuleIndex === -1) {
    currentModuleIndex = studyPlanModules.findIndex(m => m.id === presentation?.id);
    if (currentModuleIndex !== -1) {
      currentCollection = studyPlanModules;
    }
  }

  const nextModule = (currentModuleIndex >= 0 && currentModuleIndex < currentCollection.length - 1) 
    ? currentCollection[currentModuleIndex + 1] 
    : null;
  
  const slide = presentation?.slides?.[currentSlide] || presentation?.slides?.[0] || { title: '', subtitle: '', content: null };
  const isLastSlide = currentSlide === (presentation?.slides?.length || 0) - 1;
  const isGoetheModule = goetheModules.some((g) => g.id === presentation?.id);
  const totalSlidesCount = presentation?.slides?.length || 0;
  const visitedRatioOk = totalSlidesCount > 0 && visitedSlides.size / totalSlidesCount >= 0.7;

  const executeCompletionAction = (action) => {
    if (action === 'next' && nextModule?.id) {
      onNextModule?.(nextModule.id);
    } else {
      onClose?.();
    }
  };

  const handleRequestFinish = (action) => {
    if (isGoetheModule) {
      executeCompletionAction(action);
      return;
    }
    if (quizResult?.passed || microQuizQuestions.length === 0) {
      executeCompletionAction(action);
      return;
    }
    if (!visitedRatioOk) {
      setPendingExitAction(action);
      setSlideCoverageWarning(
        `Recorre al menos el 70 % de las diapositivas (${visitedSlides.size} de ${totalSlidesCount}) antes de validar esta clase.`
      );
      return;
    }
    setPendingExitAction(action);
    setShowMicroQuiz(true);
  };

  const handleEvaluateMicroQuiz = () => {
    const totalQ = microQuizQuestions.length;
    if (totalQ === 0) return;
    const correctCount = microQuizQuestions.reduce(
      (acc, q, idx) => acc + (quizAnswers[idx] === q.correctIndex ? 1 : 0),
      0
    );
    const accuracyPct = Math.round((correctCount / totalQ) * 100);
    const passed = isStudyPlanModulePassing({
      visitedSlidesCount: visitedSlides.size,
      totalSlides: totalSlidesCount,
      correctCount,
      totalQuestions: totalQ,
    });
    if (passed && presentation?.id) {
      recordModuleCompleted(presentation.id);
      recordSkillEvidence('reading', { accuracyPct, countDaily: false });
    }
    setQuizResult({ passed, correctCount, total: totalQ, accuracyPct });
  };

  const isBlueprint = presentation.theme === 'blueprint';
  const isMedical = presentation.theme === 'medical';
  const isNotebook = presentation.theme === 'notebook';

  const slideProps = {
    cardImages,
    generateCardImage,
    isImageLoading,
    openAiTutor,
    setFullscreenImage,
    unlockedCards,
    speakText,
    lazyLoadImage
  };

  // Helper de Formato Inline para Negritas (**texto**), Cursivas (*texto* con **negritas** anidadas) y Código (`texto`)
  const formatBoldOnly = (str, keyPrefix = '') => {
    const safeStr = protectGrammarHyphens(str);
    const boldParts = safeStr.split(/(\*\*[^*]+\*\*)/g);
    return boldParts.map((bp, bi) => {
      if (bp.startsWith('**') && bp.endsWith('**') && bp.length > 4) {
        return <strong key={`${keyPrefix}b${bi}`} className="font-extrabold text-slate-900">{bp.slice(2, -2)}</strong>;
      }
      return bp;
    });
  };

  const formatInlineMarkdown = (text) => {
    if (!text) return '';

    const clean = text.trim();
    const tokens = tokenizeInlineCodeWithPunctuation(clean);
    const codeColorClass = isBlueprint
      ? 'bg-blue-100/80 text-blue-900 border-blue-200'
      : 'bg-amber-100 text-amber-900 border-amber-200';

    return tokens.map((token, tIdx) => {
      if (token.type === 'code') {
        const safeCodeContent = protectGrammarHyphens(token.content);
        if (token.isShort) {
          return (
            <span key={`c${tIdx}`} className="whitespace-nowrap">
              <code className={`inline-flex items-baseline whitespace-nowrap px-1.5 py-0.5 rounded font-mono text-[0.86em] leading-snug font-semibold border ${codeColorClass}`}>
                {safeCodeContent}
              </code>
              {token.trailingPunct}
            </span>
          );
        }
        return (
          <React.Fragment key={`c${tIdx}`}>
            <code className={`inline-block max-w-full whitespace-normal break-words align-baseline px-1.5 py-0.5 rounded font-mono text-[0.86em] leading-snug font-semibold border ${codeColorClass}`}>
              {safeCodeContent}
            </code>
            {token.trailingPunct}
          </React.Fragment>
        );
      }

      const inlineParts = token.value.split(/(\*\*[^*]+\*\*|(?<!\*)\*(?!\*)(?!\s)(?:[^*]|\*\*[^*]+\*\*)+?(?<!\s)(?<!\*)\*(?!\*))/g);
      return inlineParts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={`c${tIdx}_s${i}`} className="font-extrabold text-slate-900">
              {protectGrammarHyphens(part.slice(2, -2))}
            </strong>
          );
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          const inner = part.slice(1, -1);
          const isShortParenNote =
            inner.startsWith('(') && inner.endsWith(')') && inner.length <= SHORT_ITALIC_NOTE_MAX_CHARS;
          return (
            <em
              key={`c${tIdx}_e${i}`}
              className={`italic text-indigo-950 font-semibold${isShortParenNote ? ' whitespace-nowrap' : ''}`}
            >
              {formatBoldOnly(inner, `c${tIdx}_e${i}_`)}
            </em>
          );
        }
        return protectGrammarHyphens(part);
      });
    });
  };

  const renderTextOrBulletLine = (line, key, bulletClass = 'bg-blue-600') => {
    const trimmed = line.trim();
    if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
      return (
        <div key={key} className="flex items-start gap-2.5 leading-relaxed">
          <span className={`inline-block w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${bulletClass}`} aria-hidden="true" />
          <div className="leading-relaxed">{formatInlineMarkdown(trimmed.replace(/^[*-]\s+/, ''))}</div>
        </div>
      );
    }
    return (
      <p key={key} className="leading-relaxed">
        {formatInlineMarkdown(line)}
      </p>
    );
  };

  // --- UNIVERSAL SLIDE ENGINE ---
  const renderSlideContent = (slide, props) => {
    if (!slide) return null;

    if (slide.customComponent) {
      const CustomComponent = slide.customComponent;
      return (
        <div className="w-full my-2 animate-in fade-in zoom-in-95 duration-200">
          {React.isValidElement(CustomComponent) ? CustomComponent : <CustomComponent {...props} />}
        </div>
      );
    }

    if (!slide.content) return null;

    // 1. Ejecutar componentes interactivos si es una función de React
    if (typeof slide.content === 'function') {
      return (
        <div className="w-full my-2 animate-in fade-in zoom-in-95 duration-200">
          {slide.content(props)}
        </div>
      );
    }

    // 2. Si es un elemento React JSX directo
    if (React.isValidElement(slide.content)) {
      return (
        <div className="w-full my-2 animate-in fade-in zoom-in-95 duration-200">
          {slide.content}
        </div>
      );
    }

    // 3. Procesar contenido en formato Texto / Markdown / Tablas
    if (typeof slide.content === 'string') {
      const cleanContent = slide.content.replace(/\n\n+/g, '\n\n');

      const blocks = cleanContent.split('\n\n');

      return (
        <div className="space-y-4 text-slate-800 leading-relaxed text-sm md:text-base text-left max-w-4xl mx-auto prose prose-slate max-w-none">
          {blocks.map((block, bIdx) => {
            const lines = block.split('\n').filter(l => l.trim() !== '');
            if (lines.length === 0) return null;

            // A. TABLAS MARKDOWN ESTILIZADAS CON TAILWIND (requiere fila separadora ---)
            if (
              lines.length >= 2 &&
              lines[0].includes('|') &&
              lines[1].includes('|') &&
              lines.some((l) => /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(l))
            ) {
              const tableRows = lines.filter(line => !/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line));
              const headerCells = tableRows[0].split('|').map(c => c.trim()).filter(Boolean);
              const bodyRows = tableRows.slice(1).map(row => row.split('|').map(c => c.trim()).filter(Boolean));

              return (
                <div key={bIdx} className="my-4 overflow-x-auto rounded-xl border border-slate-200 shadow-sm bg-white not-prose">
                  <table className="w-full text-left text-xs sm:text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-800 text-white font-semibold">
                        {headerCells.map((cell, hIdx) => (
                          <th key={hIdx} className="p-3 border-b border-slate-700">
                            {formatInlineMarkdown(cell)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bodyRows.map((row, rIdx) => (
                        <tr key={rIdx} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="p-3 text-slate-800 font-medium">
                              {formatInlineMarkdown(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }

            // B. FÓRMULAS Y ESTRUCTURAS SINTÁCTICAS ($$ o \text)
            if (block.includes('$$') || block.includes('\\text{') || block.includes('\\mathbf{')) {
              const cleanFormula = block
                .replace(/\$\$/g, '')
                .replace(/\\text\{([^}]+)\}/g, '$1')
                .replace(/\\mathbf\{([^}]+)\}/g, '$1')
                .replace(/\\implies/g, '➔')
                .replace(/\\to/g, '➔')
                .trim();

              return (
                <div key={bIdx} className="my-3 p-4 bg-slate-900 text-amber-300 rounded-xl font-mono text-center text-xs md:text-sm border border-slate-700 shadow-inner not-prose">
                  {cleanFormula}
                </div>
              );
            }

            // C. LLAMADAS Y ALERTAS DIDÁCTICAS (⚠️, ⚡, 🚫, 💡, 🎯, 💶, 🔍)
            if (block.startsWith('⚠️') || block.startsWith('⚡')) {
              return (
                <div key={bIdx} className="my-3 p-4 bg-amber-50 border-l-4 border-amber-500 rounded-r-xl text-amber-950 text-xs md:text-sm font-medium space-y-1.5 shadow-sm not-prose">
                  {lines.map((line, lIdx) => renderTextOrBulletLine(line, lIdx, 'bg-amber-600'))}
                </div>
              );
            }

            if (block.startsWith('🚫')) {
              return (
                <div key={bIdx} className="my-3 p-4 bg-rose-50 border-l-4 border-rose-500 rounded-r-xl text-rose-950 text-xs md:text-sm font-medium space-y-1.5 shadow-sm not-prose">
                  {lines.map((line, lIdx) => renderTextOrBulletLine(line, lIdx, 'bg-rose-600'))}
                </div>
              );
            }

            if (block.startsWith('💡') || block.startsWith('🎯') || block.startsWith('💶') || block.startsWith('🔍')) {
              return (
                <div key={bIdx} className="my-3 p-4 bg-blue-50/80 border-l-4 border-blue-500 rounded-r-xl text-slate-800 text-xs md:text-sm font-medium space-y-1.5 shadow-sm not-prose">
                  {lines.map((line, lIdx) => renderTextOrBulletLine(line, lIdx, 'bg-blue-600'))}
                </div>
              );
            }

            // D. LISTAS CON VIÑETA
            if (lines.every(l => l.trim().startsWith('* ') || l.trim().startsWith('- '))) {
              return (
                <ul key={bIdx} className="space-y-2 my-2 pl-1 text-slate-800 not-prose">
                  {lines.map((line, lIdx) => {
                    const itemText = line.trim().replace(/^[*-]\s+/, '');
                    return (
                      <li key={lIdx} className="flex items-start gap-2.5 text-slate-800">
                        <span className="inline-block w-2 h-2 rounded-full bg-blue-600 mt-2 shrink-0" />
                        <div className="leading-relaxed">{formatInlineMarkdown(itemText)}</div>
                      </li>
                    );
                  })}
                </ul>
              );
            }

            // E. PÁRRAFO ESTÁNDAR (soporta sub-viñetas bajo encabezados)
            return (
              <div key={bIdx} className="space-y-1.5 text-slate-800">
                {lines.map((line, lIdx) => renderTextOrBulletLine(line, lIdx, 'bg-blue-600'))}
              </div>
            );
          })}
        </div>
      );
    }

    return null;
  };

  const bodyBackground = isBlueprint
    ? "bg-slate-50 bg-[linear-gradient(to_right,#e2e8f0_1px,transparent_1px),linear-gradient(to_bottom,#e2e8f0_1px,transparent_1px)] bg-[size:24px_24px]"
    : isMedical
      ? "bg-slate-50 bg-white/50"
      : "bg-[#fdfbf7] bg-[linear-gradient(transparent_95%,#e5e7eb_5%)] bg-[size:100%_2rem]";

  return (
    <div className={`fixed inset-0 z-50 flex flex-col h-[100dvh] w-full overflow-hidden bg-slate-50 ${isNotebook ? 'font-serif' : 'font-sans'} animate-in fade-in duration-200`}>
      {/* 1. HEADER (SUPERIOR FIJO) */}
      <header className="flex-shrink-0 w-full z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-3 pb-3 sm:px-4 sm:pb-4 pt-[max(0.75rem,env(safe-area-inset-top))] shadow-xs">
        {/* Fila 1: Título y Botón Cerrar */}
        <div className="w-full flex justify-between items-center gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className={`p-2 rounded-xl shrink-0 ${isBlueprint ? 'bg-blue-100 text-blue-700' : isMedical ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-700'}`}>
              <Presentation size={20} className="sm:w-6 sm:h-6" />
            </div>
            <h2 className="text-base sm:text-lg md:text-xl font-extrabold leading-tight truncate text-slate-900 flex-1 min-w-0">
              {presentation.title}
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onOpenHelp?.('presentations')}
              aria-label="Ayuda sobre Clases y 24 Presentaciones PDF"
              title="Ayuda sobre Clases y 24 PDFs"
              className="min-h-[44px] min-w-[44px] p-2 rounded-full transition shrink-0 hover:bg-sky-50 text-sky-600 hover:text-sky-800 cursor-pointer active:scale-95 flex items-center justify-center"
            >
              <HelpCircle size={20} aria-hidden="true" />
            </button>
            <button 
              onClick={onClose} 
              className="min-h-[44px] min-w-[44px] p-2 rounded-full transition shrink-0 hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer active:scale-95 flex items-center justify-center"
              aria-label="Cerrar presentación"
            >
              <X size={22} />
            </button>
          </div>
        </div>

        {/* Fila 2: Barra de Controles (< Slide X / Y > y [Diapositivas]) */}
        <div className="flex items-center justify-between gap-2 bg-slate-100/90 border border-slate-200/80 px-2.5 py-1.5 sm:py-2 rounded-xl w-full mt-2.5">
          {/* Controles de Navegación de Diapositiva */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={prevSlide}
              disabled={currentSlide === 0}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs border border-slate-200 text-slate-800 active:scale-95 cursor-pointer"
              aria-label="Diapositiva anterior"
            >
              <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <span className="text-xs sm:text-sm font-bold px-1.5 sm:px-2 font-mono text-slate-700 select-none">
              Slide {currentSlide + 1} / {presentation.slides.length}
            </span>

            <button
              onClick={nextSlide}
              disabled={currentSlide === presentation.slides.length - 1}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs border border-slate-200 text-slate-800 active:scale-95 cursor-pointer"
              aria-label="Siguiente diapositiva"
            >
              <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          {/* Botón "Presentación PDF" (Visor interno Zero-Trust o respaldo Goethe) */}
          <div>
            {presentation.presentationStoragePath ? (
              <button
                type="button"
                onClick={() =>
                  onOpenPdfPresentation?.({
                    id: presentation.id,
                    title: presentation.title,
                    storagePath: presentation.presentationStoragePath,
                  })
                }
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 shadow-xs border border-indigo-200 rounded-lg transition-all active:scale-95 text-indigo-900 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-indigo-600" />
                <span>Presentación PDF</span>
              </button>
            ) : presentation.presentationUrl ? (
              <a
                href={presentation.presentationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 text-xs font-bold bg-white hover:bg-slate-50 shadow-xs border border-slate-200 rounded-lg transition-all active:scale-95 text-slate-800"
              >
                <svg className="w-3.5 h-3.5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
                <span>Diapositivas</span>
              </a>
            ) : (
              <button
                disabled
                title="Sin presentación disponible"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 text-xs font-semibold bg-slate-100 border border-slate-200 rounded-lg cursor-not-allowed opacity-60 text-slate-500"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                <span>Próximamente</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 2. MAIN (ÁREA DE CONTENIDO SCROLLEABLE) */}
      <main ref={mainRef} className={`flex-1 w-full overflow-y-auto overscroll-contain px-4 sm:px-6 md:px-10 py-6 pb-6 ${bodyBackground}`}>
        <div className="max-w-4xl mx-auto w-full animate-in slide-in-from-bottom-3 fade-in duration-200" key={`${presentation.id}-${currentSlide}`}>
          <div className="mb-6 md:mb-8 text-center">
            <h1 className={`text-2xl sm:text-3xl md:text-4xl mb-2 tracking-tight ${isBlueprint ? 'text-slate-900 font-extrabold' : isMedical ? 'text-emerald-950 font-black' : 'text-amber-950 font-black'}`}>
              {slide.title}
            </h1>
            {slide.subtitle && (
              <h2 className={`text-sm sm:text-base md:text-lg ${isBlueprint ? 'text-blue-700 font-semibold' : isMedical ? 'text-emerald-800 font-medium' : 'text-amber-800 font-medium'}`}>
                {slide.subtitle}
              </h2>
            )}
          </div>
          <div className="w-full text-slate-800 leading-relaxed">
            <Suspense fallback={<div className="p-8 text-center text-slate-400 animate-pulse">Cargando módulo interactivo...</div>}>
              {renderSlideContent(slide, slideProps)}
            </Suspense>
          </div>
          {slideCoverageWarning && (
            <div className="mt-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2.5">
              <span className="font-semibold">{slideCoverageWarning}</span>
              <button
                type="button"
                onClick={() => executeCompletionAction(pendingExitAction)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 font-bold text-amber-950 cursor-pointer shrink-0"
              >
                Continuar sin registrar clase
              </button>
            </div>
          )}
        </div>
      </main>

      {showMicroQuiz && (
        <div
          ref={microQuizDialogRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="study-micro-eval-title"
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 block">
                  Comprobación de la clase ({visitedSlides.size}/{totalSlidesCount} diapositivas vistas)
                </span>
                <h3 id="study-micro-eval-title" className="text-lg font-extrabold text-slate-900">
                  Evaluación rápida para completar
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMicroQuiz(false)}
                aria-label="Cerrar comprobación"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              {microQuizQuestions.map((q, qIdx) => {
                const picked = quizAnswers[qIdx];
                return (
                  <div key={q.id || qIdx} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                    <p className="text-xs sm:text-sm font-bold text-slate-900">
                      {qIdx + 1}. {q.prompt}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const selected = picked === optIdx;
                        const showFeedback = Boolean(quizResult);
                        const isRightOpt = showFeedback && optIdx === q.correctIndex;
                        const isWrongSelected = showFeedback && selected && optIdx !== q.correctIndex;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={Boolean(quizResult)}
                            onClick={() =>
                              setQuizAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                            }
                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold text-left transition cursor-pointer ${
                              isRightOpt
                                ? 'bg-emerald-700 text-white border-emerald-800'
                                : isWrongSelected
                                  ? 'bg-rose-100 text-rose-900 border-rose-300'
                                  : selected
                                    ? 'bg-indigo-600 text-white border-indigo-700'
                                    : 'bg-white text-slate-800 border-slate-200 hover:border-indigo-400'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {quizResult && (
              <div
                className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
                  quizResult.passed
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50 border-rose-200 text-rose-950'
                }`}
              >
                {quizResult.passed ? (
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-extrabold">
                    {quizResult.passed
                      ? `¡Clase aprobada con ${quizResult.correctCount} de ${quizResult.total} (${quizResult.accuracyPct}%)!`
                      : `Obtuviste ${quizResult.correctCount} de ${quizResult.total} (${quizResult.accuracyPct}%).`}
                  </p>
                  <p className="mt-0.5 opacity-90">
                    {quizResult.passed
                      ? 'Esta clase ya cuenta en tu progreso real de preparación.'
                      : `Necesitas al menos ${quizResult.total >= 4 ? '3 de 4 (75%)' : '2 de 3'} aciertos para aprobarla.`}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {!quizResult ? (
                <>
                  <button
                    type="button"
                    onClick={() => executeCompletionAction(pendingExitAction)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                  >
                    Salir sin registrar
                  </button>
                  <button
                    type="button"
                    disabled={Object.keys(quizAnswers).length < microQuizQuestions.length}
                    onClick={handleEvaluateMicroQuiz}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Award size={16} />
                    <span>Comprobar respuestas</span>
                  </button>
                </>
              ) : quizResult.passed ? (
                <button
                  type="button"
                  onClick={() => executeCompletionAction(pendingExitAction)}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black cursor-pointer"
                >
                  {pendingExitAction === 'next' ? 'Continuar al siguiente módulo' : 'Volver al inicio'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => executeCompletionAction(pendingExitAction)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                  >
                    Salir sin registrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizAnswers({});
                      setQuizResult(null);
                    }}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-black cursor-pointer"
                  >
                    Intentar de nuevo
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. FOOTER (INFERIOR DE NAVEGACIÓN ANCLADO) */}
      <footer className="flex-shrink-0 w-full z-20 bg-white/95 backdrop-blur border-t border-slate-200 py-2.5 sm:py-3 px-2.5 sm:px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-1.5 sm:gap-2 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
        <button 
          onClick={prevSlide} 
          disabled={currentSlide === 0} 
          className={`flex items-center gap-1 sm:gap-1.5 min-h-[44px] px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition disabled:opacity-30 active:scale-95 cursor-pointer shrink-0 ${isBlueprint ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300 shadow-xs' : isMedical ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200' : 'bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-200'}`}
        >
          <ChevronLeft size={18} /> Anterior
        </button>
        
        <div className="flex flex-1 min-w-0 gap-0 sm:gap-1 items-center justify-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-0.5">
          {presentation.slides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => goToSlide(idx)}
              aria-label={`Ir a diapositiva ${idx + 1} de ${presentation.slides.length}`}
              aria-current={idx === currentSlide ? 'step' : undefined}
              className="min-w-[20px] sm:min-w-[24px] min-h-[36px] sm:min-h-[44px] flex items-center justify-center shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span
                className={`h-2 rounded-full transition-all duration-300 ${
                  idx === currentSlide 
                    ? isBlueprint ? 'bg-blue-600 w-4 sm:w-6' : isMedical ? 'bg-emerald-500 w-4 sm:w-6' : 'bg-amber-600 w-4 sm:w-6' 
                    : isBlueprint ? 'bg-slate-300 w-2' : isMedical ? 'bg-emerald-200 w-2' : 'bg-amber-200 w-2'
                }`}
              />
            </button>
          ))}
        </div>

        {isLastSlide && nextModule && nextModule.id ? (
          <button 
            type="button"
            onClick={() => handleRequestFinish('next')} 
            className="flex flex-col items-center justify-center min-h-[44px] px-2.5 sm:px-4 py-1.5 rounded-xl font-bold transition bg-emerald-700 text-white hover:bg-emerald-800 shadow-md shadow-emerald-700/20 text-center active:scale-95 cursor-pointer shrink-0"
          >
            <div className="flex items-center gap-0.5 sm:gap-1 text-[11px] sm:text-sm font-bold whitespace-nowrap">
              {isGoetheModule ? 'Siguiente Módulo' : 'Evaluar y Siguiente'} <ChevronRight size={15} />
            </div>
            <span className="block text-[9px] sm:text-[10px] font-normal text-emerald-100 truncate max-w-[96px] sm:max-w-[140px]">
              {nextModule?.title}
            </span>
          </button>
        ) : (
          <button 
            type="button"
            onClick={() => {
              if (isLastSlide) {
                handleRequestFinish('close');
              } else {
                nextSlide();
              }
            }} 
            className={`flex items-center gap-1 sm:gap-1.5 min-h-[44px] px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition shadow-sm active:scale-95 cursor-pointer shrink-0 ${isBlueprint ? 'bg-blue-600 text-white hover:bg-blue-700' : isMedical ? 'bg-emerald-700 text-white hover:bg-emerald-800' : 'bg-amber-700 text-white hover:bg-amber-800'}`}
          >
            {isLastSlide ? (isGoetheModule ? 'Finalizar' : 'Evaluar y Finalizar') : 'Siguiente'} <ChevronRight size={18} />
          </button>
        )}
      </footer>
    </div>
  );
};

export default React.memo(PresentationViewer);
