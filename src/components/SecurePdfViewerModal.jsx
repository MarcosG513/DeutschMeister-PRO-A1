import { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  FileWarning,
  Clock,
  Lock,
} from 'lucide-react';
import { fetchAuthenticatedPresentationPdf } from '../services/presentationPdfService';
import { useAccessibleModal } from '../hooks/useAccessibleModal';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;

const SecurePdfViewerModal = ({ title, storagePath, uid, onClose }) => {
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [errorInfo, setErrorInfo] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1.0);
  const [fromCache, setFromCache] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);
  const [pageText, setPageText] = useState('');

  const dialogRef = useRef(null);
  const canvasRef = useRef(null);
  const viewportContainerRef = useRef(null);
  const pdfDocRef = useRef(null);
  const renderTaskRef = useRef(null);
  const touchStartRef = useRef(null);

  useAccessibleModal(true, onClose, dialogRef);

  // Medir ancho disponible del visor para ajustar la página a la pantalla móvil o escritorio
  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el) return undefined;

    const updateWidth = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Cargar PDF autenticado desde Storage privado o caché offline
  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();

    const destroyExistingDoc = async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignorar
        }
        renderTaskRef.current = null;
      }
      if (pdfDocRef.current) {
        try {
          await pdfDocRef.current.destroy();
        } catch {
          // Ignorar
        }
        pdfDocRef.current = null;
      }
    };

    const loadDocument = async () => {
      setStatus('loading');
      setErrorInfo(null);
      await destroyExistingDoc();

      try {
        const result = await fetchAuthenticatedPresentationPdf({
          storagePath,
          uid,
          signal: abortController.signal,
        });
        if (cancelled) return;

        setFromCache(Boolean(result.fromCache));

        const loadingTask = pdfjsLib.getDocument({
          data: result.data,
          isEvalSupported: false,
          useSystemFonts: true,
        });

        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await pdfDoc.destroy().catch(() => {});
          return;
        }

        pdfDocRef.current = pdfDoc;
        setNumPages(pdfDoc.numPages || 1);
        setPageNumber((prev) => Math.min(Math.max(1, prev), pdfDoc.numPages || 1));
        setStatus('ready');
      } catch (err) {
        if (cancelled || err?.code === 'aborted') return;
        setErrorInfo({
          code: err?.code || 'network',
          message: err?.message || 'No se pudo cargar la presentación.',
        });
        setStatus('error');
      }
    };

    loadDocument();

    return () => {
      cancelled = true;
      abortController.abort();
      destroyExistingDoc();
    };
  }, [storagePath, uid, reloadNonce]);

  // Renderizar página actual con soporte HiDPI
  useEffect(() => {
    const pdfDoc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (status !== 'ready' || !pdfDoc || !canvas) return undefined;

    let cancelled = false;

    const renderPage = async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignorar cancelación previa
        }
        renderTaskRef.current = null;
      }

      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(260, (containerWidth || window.innerWidth || 360) - 24);
        const fitScale = availableWidth / baseViewport.width;
        const effectiveScale = Math.max(0.4, fitScale * zoom);
        const viewport = page.getViewport({ scale: effectiveScale });

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({
          canvasContext: context,
          viewport,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          renderTaskRef.current = null;
          try {
            const textContent = await page.getTextContent();
            if (!cancelled && Array.isArray(textContent?.items)) {
              const extracted = textContent.items
                .map((item) => item?.str || '')
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
              setPageText(extracted);
            }
          } catch {
            // PDF sin capa de texto seleccionable: mantener resumen de página accesible
            if (!cancelled) setPageText('');
          }
        }
      } catch (err) {
        if (err?.name === 'RenderingCancelledException' || cancelled) return;
        setErrorInfo({
          code: 'render',
          message: 'No se pudo renderizar esta diapositiva del PDF.',
        });
        setStatus('error');
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignorar
        }
        renderTaskRef.current = null;
      }
    };
  }, [status, pageNumber, zoom, containerWidth]);

  const goPrevPage = useCallback(() => {
    setPageNumber((p) => Math.max(1, p - 1));
  }, []);

  const goNextPage = useCallback(() => {
    setPageNumber((p) => Math.min(Math.max(1, numPages), p + 1));
  }, [numPages]);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  }, []);

  const handleResetZoom = useCallback(() => {
    setZoom(1.0);
  }, []);

  const handleRetry = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  // Atajos de teclado (Escape lo gestiona useAccessibleModal)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'ArrowLeft') {
        goPrevPage();
      } else if (e.key === 'ArrowRight') {
        goNextPage();
      } else if (e.key === '+' || e.key === '=') {
        handleZoomIn();
      } else if (e.key === '-') {
        handleZoomOut();
      } else if (e.key === '0') {
        handleResetZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrevPage, goNextPage, handleZoomIn, handleZoomOut, handleResetZoom]);

  // Deslizamiento horizontal táctil cuando no hay zoom ampliado
  const handleTouchStart = (e) => {
    if (zoom > 1.05 || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || zoom > 1.05 || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (dx < 0) {
        goNextPage();
      } else {
        goPrevPage();
      }
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Presentación PDF: ${title || 'Clase Magistral'}`}
      className="fixed inset-0 z-[95] min-h-[100dvh] w-full bg-slate-950/95 text-slate-100 flex flex-col overflow-hidden focus:outline-none"
    >
      {/* Cabecera fija con safe-area */}
      <header className="flex-shrink-0 bg-slate-900/95 border-b border-slate-800 px-3 sm:px-5 py-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-400/15 text-amber-400 border border-amber-400/30 shrink-0" aria-hidden="true">
            <ShieldCheck size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-bold text-white truncate">
              {title || 'Presentación PDF'}
            </h2>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <Lock size={10} /> Privado
              </span>
              {status === 'ready' && (
                <span>· {fromCache ? 'Guardado en tu teléfono' : 'Cargado desde la nube'}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar visor PDF"
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 flex items-center justify-center transition active:scale-95 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>
      </header>

      {/* Área central del documento */}
      <div
        ref={viewportContainerRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex-1 w-full overflow-auto overscroll-contain flex items-start justify-center p-3 sm:p-5 select-none"
      >
        {status === 'loading' && (
          <div className="w-full max-w-2xl my-auto flex flex-col items-center gap-4 p-6">
            <div className="w-full aspect-[4/3] rounded-2xl bg-slate-800/80 border border-slate-700 animate-pulse flex flex-col items-center justify-center gap-3 p-6">
              <div className="w-12 h-12 rounded-2xl bg-amber-400/15 text-amber-400 flex items-center justify-center">
                <RefreshCw size={24} className="animate-spin" />
              </div>
              <p className="text-sm font-bold text-slate-200">
                Abriendo presentación...
              </p>
              <p className="text-xs text-slate-400 text-center max-w-xs">
                Verificando tu acceso y preparando las diapositivas en alta definición.
              </p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="w-full max-w-md my-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-800 flex items-center justify-center text-amber-400">
              {errorInfo?.code === 'not-found' ? (
                <Clock size={28} />
              ) : errorInfo?.code === 'permission-denied' || errorInfo?.code === 'unauthenticated' ? (
                <Lock size={28} className="text-rose-400" />
              ) : errorInfo?.code === 'network' ? (
                <WifiOff size={28} className="text-amber-400" />
              ) : (
                <FileWarning size={28} className="text-rose-400" />
              )}
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-extrabold text-white">
                {errorInfo?.code === 'not-found'
                  ? 'Presentación en preparación'
                  : errorInfo?.code === 'permission-denied' || errorInfo?.code === 'unauthenticated'
                    ? 'Acceso restringido'
                    : 'No se pudo abrir el PDF'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {errorInfo?.message || 'Ocurrió un error al cargar el archivo.'}
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 pt-1">
              {errorInfo?.code !== 'permission-denied' && errorInfo?.code !== 'invalid-path' && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-2 transition active:scale-95 cursor-pointer"
                >
                  <RefreshCw size={16} /> Reintentar
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm border border-slate-700 transition active:scale-95 cursor-pointer"
              >
                Volver a la clase
              </button>
            </div>
          </div>
        )}

        {status === 'ready' && (
          <div className="my-auto flex flex-col items-center">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={`Página ${pageNumber} de ${numPages || '?'} — ${title || 'Presentación PDF'}`}
              onContextMenu={(e) => e.preventDefault()}
              className="rounded-xl shadow-2xl bg-white border border-slate-800 max-w-none"
            />
            <div className="sr-only" aria-live="polite">
              {`Página ${pageNumber} de ${numPages || '?'}. ${pageText || 'Diapositiva visual.'}`}
            </div>
          </div>
        )}
      </div>

      {/* Barra inferior de controles táctiles (min 44px) */}
      <footer className="flex-shrink-0 bg-slate-900/95 border-t border-slate-800 px-3 sm:px-5 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrevPage}
            disabled={status !== 'ready' || pageNumber <= 1}
            aria-label="Página anterior"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-1 border border-slate-700 transition active:scale-95 cursor-pointer"
          >
            <ChevronLeft size={18} />
            <span className="hidden sm:inline">Anterior</span>
          </button>

          <label className="sr-only" htmlFor="pdf-page-select">
            Ir a página
          </label>
          <select
            id="pdf-page-select"
            value={pageNumber}
            disabled={status !== 'ready' || numPages <= 1}
            onChange={(e) => setPageNumber(Number(e.target.value))}
            className="min-h-[44px] px-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs sm:text-sm font-mono font-bold text-slate-100 disabled:opacity-50 cursor-pointer"
          >
            {Array.from({ length: Math.max(1, numPages) }, (_, idx) => (
              <option key={idx + 1} value={idx + 1}>
                {idx + 1} / {Math.max(1, numPages)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={goNextPage}
            disabled={status !== 'ready' || pageNumber >= numPages}
            aria-label="Página siguiente"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-1 border border-slate-700 transition active:scale-95 cursor-pointer"
          >
            <span className="hidden sm:inline">Siguiente</span>
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={status !== 'ready' || zoom <= MIN_ZOOM}
            aria-label="Reducir zoom"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700 flex items-center justify-center transition active:scale-95 cursor-pointer"
          >
            <ZoomOut size={17} />
          </button>

          <button
            type="button"
            onClick={handleResetZoom}
            disabled={status !== 'ready'}
            aria-label="Restablecer zoom al 100%"
            className="min-h-[44px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-mono font-bold text-slate-200 border border-slate-700 flex items-center gap-1 transition active:scale-95 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>{Math.round(zoom * 100)}%</span>
          </button>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={status !== 'ready' || zoom >= MAX_ZOOM}
            aria-label="Aumentar zoom"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700 flex items-center justify-center transition active:scale-95 cursor-pointer"
          >
            <ZoomIn size={17} />
          </button>
        </div>
      </footer>
    </div>
  );
};

export default SecurePdfViewerModal;
