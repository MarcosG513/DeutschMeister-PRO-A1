import { useEffect, useId, useMemo, useRef, useState } from 'react';
import localforage from 'localforage';
import { httpsCallable } from 'firebase/functions';
import {
  ArrowLeft,
  BookOpen,
  BookmarkPlus,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { functions } from '../config/firebase';
import {
  getSavedPlaybackSpeed,
  playGermanAudio,
  setSavedPlaybackSpeed,
  stopCurrentAudio,
} from '../services/aiAudioService';
import { captureVocabToSrs } from '../services/srsBridgeService';
import { recordSkillEvidence, scrollInputIntoView } from '../utils/helpers';
import { parseTextToTokens } from '../utils/textTokenizer';
import { getTechnicalSpecialtyById } from '../utils/skillPyramidEngine';
import {
  SERIALIZED_BOOK_CONFIGS,
  SERIALIZED_STARTER_TOPICS,
  appendEpisodeSynopsis,
  buildSerializedEpisodePrompt,
  getSerializedBookCategory,
} from '../utils/pyramidToolsEngine';

const SERIALIZED_BOOKS_KEY = 'dm_serialized_books_v1';
const booksStore = localforage.createInstance({
  name: 'DeutschMeisterSerializedBooks',
  storeName: 'serialized_books_state',
});

const persistSerializedBooks = (nextBooks) => {
  booksStore
    .setItem(SERIALIZED_BOOKS_KEY, { books: nextBooks, updatedAt: Date.now() })
    .catch(() => {});
};

const buildNewSerializedBook = ({ title, lengthCfg, technicalSpecialty }) => {
  const createdAt = Date.now();
  return {
    id: `book_${createdAt.toString(36)}`,
    title,
    bookLength: lengthCfg.id,
    totalEpisodes: lengthCfg.totalEpisodes,
    levelHint: lengthCfg.levelHint,
    technicalSpecialty,
    synopsis: '',
    episodes: [],
    completedEpisodeNumbers: [],
    createdAt,
  };
};

const SPEED_OPTIONS = [0.75, 0.85, 1];

export default function SerializedBookReader({
  initialBookLength = 'short',
  technicalSpecialty = 'elektro_solar',
  serializedEpisodesRead = 0,
  onEpisodeCompleted,
  onExit,
}) {
  const topicInputId = useId();
  const [selectedLength, setSelectedLength] = useState(
    SERIALIZED_BOOK_CONFIGS[initialBookLength] ? initialBookLength : 'short'
  );
  const [books, setBooks] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeBookId, setActiveBookId] = useState(null);
  const [activeEpisodeIdx, setActiveEpisodeIdx] = useState(0);

  const [customTitle, setCustomTitle] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState(null);

  const [showSpanish, setShowSpanish] = useState(true);
  const [selectedTokenInfo, setSelectedTokenInfo] = useState(null);
  const [savedWordFeedback, setSavedWordFeedback] = useState(null);
  const [examAnswers, setExamAnswers] = useState({});

  const [playbackSpeed, setPlaybackSpeed] = useState(() => getSavedPlaybackSpeed());
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const audioAbortRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    booksStore
      .getItem(SERIALIZED_BOOKS_KEY)
      .then((stored) => {
        if (cancelled) return;
        const list = Array.isArray(stored?.books) ? stored.books : [];
        setBooks(list);
        setIsLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setIsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      audioAbortRef.current?.abort();
      stopCurrentAudio();
    };
  }, []);

  const persistBooks = (nextBooks) => {
    setBooks(nextBooks);
    persistSerializedBooks(nextBooks);
  };

  const stopAudioPlayback = () => {
    audioAbortRef.current?.abort();
    stopCurrentAudio();
    setIsPlayingAudio(false);
  };

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) || null,
    [books, activeBookId]
  );

  const activeEpisode = useMemo(() => {
    if (!activeBook?.episodes?.length) return null;
    return activeBook.episodes[activeEpisodeIdx] || activeBook.episodes[0] || null;
  }, [activeBook, activeEpisodeIdx]);

  const starterTopics = useMemo(() => {
    if (selectedLength === 'technical') {
      return SERIALIZED_STARTER_TOPICS[technicalSpecialty] || SERIALIZED_STARTER_TOPICS.elektro_solar;
    }
    return SERIALIZED_STARTER_TOPICS[selectedLength] || SERIALIZED_STARTER_TOPICS.short;
  }, [selectedLength, technicalSpecialty]);

  const activeSpec = getTechnicalSpecialtyById(technicalSpecialty);
  const activeLengthCfg = SERIALIZED_BOOK_CONFIGS[selectedLength] || SERIALIZED_BOOK_CONFIGS.short;

  const generateNextEpisodeForBook = async (targetBook) => {
    if (!targetBook || isGenerating) return;
    if (!functions) {
      setGenError('Sin conexión a internet: necesitas red para generar un nuevo episodio.');
      return;
    }
    const nextEpNum = (targetBook.episodes?.length || 0) + 1;
    if (nextEpNum > targetBook.totalEpisodes) return;

    stopAudioPlayback();
    setIsGenerating(true);
    setGenError(null);
    setSelectedTokenInfo(null);
    setExamAnswers({});

    try {
      const generateFn = httpsCallable(functions, 'generateReadingTest');
      const tema = buildSerializedEpisodePrompt({
        bookTitle: targetBook.title,
        bookLength: targetBook.bookLength,
        episodeNumber: nextEpNum,
        totalEpisodes: targetBook.totalEpisodes,
        previousSynopsis: targetBook.synopsis,
        technicalSpecialty: targetBook.technicalSpecialty,
      });
      const res = await generateFn({
        tema,
        mode: 'immersive_readle',
        category: getSerializedBookCategory(targetBook.bookLength, targetBook.technicalSpecialty),
        level: targetBook.levelHint || 'A2',
      });

      const epData = res?.data;
      if (!epData?.sentences?.length) {
        throw new Error('No se recibieron oraciones válidas para el episodio.');
      }

      const episodeRecord = {
        ...epData,
        episodeNumber: nextEpNum,
      };
      const updatedBook = {
        ...targetBook,
        synopsis: appendEpisodeSynopsis(targetBook.synopsis, episodeRecord),
        episodes: [...(targetBook.episodes || []), episodeRecord],
      };

      const nextList = [updatedBook, ...books.filter((b) => b.id !== updatedBook.id)];
      persistBooks(nextList);
      setActiveBookId(updatedBook.id);
      setActiveEpisodeIdx(updatedBook.episodes.length - 1);
    } catch (err) {
      setGenError(err?.message || 'Error al generar episodio. Verifica tu conexión.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartNewBook = async (seedTitle) => {
    const title = String(seedTitle || customTitle || starterTopics[0] || 'Meine Geschichte').trim();
    if (!title || isGenerating) return;
    const newBook = buildNewSerializedBook({
      title,
      lengthCfg: activeLengthCfg,
      technicalSpecialty,
    });
    const nextList = [newBook, ...books];
    persistBooks(nextList);
    setCustomTitle('');
    await generateNextEpisodeForBook(newBook);
  };

  const handleDeleteBook = (bookId) => {
    if (activeBookId === bookId) {
      stopAudioPlayback();
      setActiveBookId(null);
    }
    persistBooks(books.filter((b) => b.id !== bookId));
  };

  const handlePlayEpisodeAudio = () => {
    if (!activeEpisode?.sentences?.length) return;
    if (isPlayingAudio) {
      stopAudioPlayback();
      return;
    }
    const fullText = activeEpisode.sentences.map((s) => s.de).join(' ');
    audioAbortRef.current?.abort();
    const controller = new AbortController();
    audioAbortRef.current = controller;
    setIsPlayingAudio(true);

    playGermanAudio(fullText, {
      voice: 'Charon',
      type: 'story',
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

  const handleSelectWordToken = (rawWord, sentence) => {
    const clean = String(rawWord || '')
      .trim()
      .replace(/^[.,!?;:„“"‚‘'()[\]<>-]+|[.,!?;:„“"‚‘'()[\]<>-]+$/g, '');
    if (!clean) return;
    const low = clean.toLowerCase();
    const glossEntry = activeEpisode?.wordGlossary?.[low];
    const keyWordMatch = (activeEpisode?.keyWords || []).find((kw) =>
      String(kw.de || '').toLowerCase().includes(low)
    );
    setSavedWordFeedback(null);
    setSelectedTokenInfo({
      termDe: glossEntry?.lemma || keyWordMatch?.de || clean,
      translationEs:
        glossEntry?.translationEs ||
        keyWordMatch?.es ||
        sentence?.es ||
        'Vocabulario extraído de lectura',
      pos: glossEntry?.pos || keyWordMatch?.pos || 'Wort',
      exampleDe: sentence?.de || clean,
    });
  };

  const handleSaveTokenToSrs = async () => {
    if (!selectedTokenInfo) return;
    await captureVocabToSrs({
      termDe: selectedTokenInfo.termDe,
      audioDe: selectedTokenInfo.exampleDe,
      translationEs: selectedTokenInfo.translationEs,
      axis: activeBook?.bookLength === 'technical' ? 'work' : 'general',
      source: 'pyramid_lab',
      sourceRef: `book:${activeBook?.id || 'ep'}`,
    });
    setSavedWordFeedback(`„${selectedTokenInfo.termDe}“ guardado para repasar.`);
  };

  const episodeQuestions = activeEpisode?.examQuestions || [];
  const allEpisodeQuestionsAnswered =
    episodeQuestions.length === 0 ||
    episodeQuestions.every((_, idx) => examAnswers[idx] !== undefined);

  const handleCompleteCurrentEpisode = async () => {
    if (!activeBook || !activeEpisode || !allEpisodeQuestionsAnswered) return;
    const epNum = activeEpisode.episodeNumber || activeEpisodeIdx + 1;
    const alreadyDone = (activeBook.completedEpisodeNumbers || []).includes(epNum);
    if (!alreadyDone) {
      const correctCount = episodeQuestions.reduce(
        (acc, q, idx) => acc + (examAnswers[idx] === q.correctIndex ? 1 : 0),
        0
      );
      const accuracyPct =
        episodeQuestions.length > 0
          ? Math.round((correctCount / episodeQuestions.length) * 100)
          : 75;
      const updated = {
        ...activeBook,
        completedEpisodeNumbers: [...(activeBook.completedEpisodeNumbers || []), epNum],
      };
      persistBooks(books.map((b) => (b.id === updated.id ? updated : b)));
      recordSkillEvidence('reading', { accuracyPct, weight: 2, countDaily: true });
      await onEpisodeCompleted?.({ bookId: updated.id, episodeNumber: epNum, accuracyPct });
    }
  };

  // =========================================================================
  // VISTA 1: BIBLIOTECA DE LIBROS SERIALIZADOS
  // =========================================================================
  if (!activeBook) {
    return (
      <div className="max-w-4xl mx-auto px-3 sm:px-6 pb-14 pt-[max(0.75rem,env(safe-area-inset-top))] space-y-4 animate-in fade-in duration-200">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                stopAudioPlayback();
                onExit?.();
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Volver</span>
            </button>
            <span className="text-xs font-black px-3 py-1.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
              Episodios leídos: {serializedEpisodesRead}
            </span>
          </div>

          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900">
              Lectura E3–E5 · Libros Serializados en Alemán
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Episodios y audio sintético generados con inteligencia artificial para practicar lectura. Toca cualquier palabra para guardarla para repasar.
            </p>
          </div>

          {/* Selector de longitud */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {Object.values(SERIALIZED_BOOK_CONFIGS).map((cfg) => {
              const active = selectedLength === cfg.id;
              return (
                <button
                  key={cfg.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedLength(cfg.id)}
                  className={`min-h-[44px] p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                    active
                      ? 'border-sky-600 bg-sky-50 text-slate-900'
                      : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 text-slate-700'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-black">{cfg.labelEs}</div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{cfg.descEs}</p>
                </button>
              );
            })}
          </div>

          {selectedLength === 'technical' && (
            <div className="text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
              Especialidad activa para Libro Técnico: <strong>{activeSpec.label}</strong>
            </div>
          )}

          {/* Crear nuevo libro serializado */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <label htmlFor={topicInputId} className="block text-xs font-black uppercase tracking-wider text-slate-600">
              Iniciar nueva serie ({activeLengthCfg.totalEpisodes} episodios)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id={topicInputId}
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                onFocus={scrollInputIntoView}
                placeholder="Ej: Mi primer mes trabajando en Múnich..."
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900"
              />
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => handleStartNewBook(customTitle)}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>Generando Ep. 1...</span>
                  </>
                ) : (
                  <>
                    <Plus size={16} aria-hidden="true" />
                    <span>Crear Libro</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {starterTopics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleStartNewBook(topic)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white hover:bg-sky-50 border border-slate-200 text-xs font-bold text-slate-700 text-left cursor-pointer"
                >
                  ✨ {topic}
                </button>
              ))}
            </div>

            {genError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                {genError}
              </div>
            )}
          </div>
        </div>

        {/* Libros guardados en localforage */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-black text-slate-800 px-1">
            Tu Biblioteca Serializada ({isLoaded ? books.length : '...'})
          </h3>
          {isLoaded && books.length === 0 && (
            <div className="p-6 rounded-2xl bg-white border border-dashed border-slate-300 text-center text-xs sm:text-sm text-slate-500">
              Aún no has iniciado un libro serializado. Elige una serie arriba para generar el Episodio 1.
            </div>
          )}
          {books.map((book) => {
            const doneCount = (book.completedEpisodeNumbers || []).length;
            const epCount = (book.episodes || []).length;
            return (
              <div
                key={book.id}
                className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-sky-100 text-sky-900">
                      {SERIALIZED_BOOK_CONFIGS[book.bookLength]?.labelEs || 'Serie'}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {doneCount}/{book.totalEpisodes} completados · {epCount} descargados
                    </span>
                  </div>
                  <h4 className="text-sm sm:text-base font-black text-slate-900 truncate">{book.title}</h4>
                  {book.synopsis && (
                    <p className="text-xs text-slate-500 line-clamp-2">{book.synopsis}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBookId(book.id);
                      setActiveEpisodeIdx(Math.max(0, (book.episodes?.length || 1) - 1));
                      setSelectedTokenInfo(null);
                      setExamAnswers({});
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen size={15} aria-hidden="true" />
                    <span>Abrir</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar libro ${book.title}`}
                    onClick={() => handleDeleteBook(book.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-700 border border-slate-200 cursor-pointer"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA 2: LECTOR DEL EPISODIO ACTIVO
  // =========================================================================
  const completedSet = new Set(activeBook.completedEpisodeNumbers || []);
  const currentEpNumber = activeEpisode?.episodeNumber || activeEpisodeIdx + 1;
  const isCurrentEpDone = completedSet.has(currentEpNumber);
  const canGenerateNext =
    (activeBook.episodes?.length || 0) < activeBook.totalEpisodes;

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 pb-14 pt-[max(0.75rem,env(safe-area-inset-top))] space-y-4 animate-in fade-in duration-200">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              stopAudioPlayback();
              setActiveBookId(null);
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Mis Libros</span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            {(activeBook.episodes || []).map((ep, idx) => (
              <button
                key={ep.id || idx}
                type="button"
                aria-pressed={idx === activeEpisodeIdx}
                onClick={() => {
                  stopAudioPlayback();
                  setActiveEpisodeIdx(idx);
                  setSelectedTokenInfo(null);
                  setExamAnswers({});
                }}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-black border cursor-pointer ${
                  idx === activeEpisodeIdx
                    ? 'bg-sky-600 text-white border-sky-600'
                    : completedSet.has(ep.episodeNumber || idx + 1)
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                Ep. {ep.episodeNumber || idx + 1}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-sky-700">
              {activeBook.title} · Episodio {currentEpNumber} / {activeBook.totalEpisodes}
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900">
              {activeEpisode?.titleDe || 'Episodio'}
            </h2>
            {activeEpisode?.titleEs && (
              <p className="text-xs text-slate-500">{activeEpisode.titleEs}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  aria-pressed={Number(playbackSpeed) === spd}
                  onClick={() => {
                    const next = setSavedPlaybackSpeed(spd);
                    setPlaybackSpeed(next);
                    if (isPlayingAudio) stopAudioPlayback();
                  }}
                  className={`min-h-[44px] px-2.5 rounded-lg text-xs font-black cursor-pointer ${
                    Number(playbackSpeed) === spd
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {spd === 1 ? '1.0x' : `${spd}x`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handlePlayEpisodeAudio}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isPlayingAudio ? <Pause size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
              <span>{isPlayingAudio ? 'Pausar' : 'Escuchar'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSpanish((v) => !v)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showSpanish ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              <span>{showSpanish ? 'Ocultar ES' : 'Mostrar ES'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Palabra seleccionada para SRS */}
      {selectedTokenInfo && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-slate-900" lang="de">
                {selectedTokenInfo.termDe}
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-900">
                {selectedTokenInfo.pos}
              </span>
            </div>
            <p className="text-xs text-slate-700">{selectedTokenInfo.translationEs}</p>
            {savedWordFeedback && (
              <p className="text-xs font-bold text-emerald-700">{savedWordFeedback}</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleSaveTokenToSrs}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <BookmarkPlus size={15} aria-hidden="true" />
            <span>Guardar palabra para repasar</span>
          </button>
        </div>
      )}

      {/* Texto interactivo */}
      {activeEpisode ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <p className="text-xs font-bold text-slate-500">
            Toca cualquier palabra alemana para ver su traducción y guardarla para repasar:
          </p>
          <div className="space-y-4">
            {(activeEpisode.sentences || []).map((sent, sIdx) => (
              <div key={sIdx} className="pb-3 border-b border-slate-100 last:border-b-0 space-y-1">
                <p className="text-base sm:text-lg leading-relaxed text-slate-900 font-semibold" lang="de">
                  {parseTextToTokens(sent.de).map((tok, tIdx) =>
                    tok.isWord ? (
                      <button
                        key={`${sIdx}_${tIdx}`}
                        type="button"
                        onClick={() => handleSelectWordToken(tok.text, sent)}
                        className="inline-block rounded px-1 py-0.5 hover:bg-sky-100 hover:text-sky-900 transition cursor-pointer"
                      >
                        {tok.text}
                      </button>
                    ) : (
                      <span key={`${sIdx}_${tIdx}`}>{tok.text}</span>
                    )
                  )}
                </p>
                {showSpanish && (
                  <p className="text-xs sm:text-sm text-slate-600 italic">{sent.es}</p>
                )}
              </div>
            ))}
          </div>

          {/* Mini-test del episodio */}
          {(activeEpisode.examQuestions || []).length > 0 && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h3 className="text-sm font-black text-slate-900">
                Comprensión del Episodio ({activeEpisode.examQuestions.length} preguntas)
              </h3>
              <div className="space-y-3">
                {activeEpisode.examQuestions.map((q, qIdx) => {
                  const chosen = examAnswers[qIdx];
                  return (
                    <div key={qIdx} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                      <p className="text-xs sm:text-sm font-extrabold text-slate-900">{q.question}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(q.options || []).map((opt, optIdx) => {
                          const isChosen = chosen === optIdx;
                          const isRight = chosen !== undefined && optIdx === q.correctIndex;
                          const isWrong = isChosen && optIdx !== q.correctIndex;
                          return (
                            <button
                              key={optIdx}
                              type="button"
                              disabled={chosen !== undefined}
                              onClick={() =>
                                setExamAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                              }
                              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold text-left cursor-pointer ${
                                isRight
                                  ? 'bg-emerald-600 text-white border-emerald-700'
                                  : isWrong
                                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                                    : 'bg-white text-slate-800 border-slate-200 hover:border-sky-400'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {chosen !== undefined && q.explanationEs && (
                        <p className="text-xs text-slate-600">💡 {q.explanationEs}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Barra de finalización y siguiente episodio */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={isCurrentEpDone || !allEpisodeQuestionsAnswered}
              onClick={handleCompleteCurrentEpisode}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-55 ${
                isCurrentEpDone
                  ? 'bg-emerald-100 text-emerald-900 border border-emerald-300 cursor-default'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>
                {isCurrentEpDone
                  ? 'Episodio completado'
                  : !allEpisodeQuestionsAnswered
                    ? 'Responde las preguntas para completar'
                    : 'Confirmar episodio y guardar progreso'}
              </span>
            </button>

            {canGenerateNext && (
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => generateNextEpisodeForBook(activeBook)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer ml-auto"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>Escribiendo Ep. {(activeBook.episodes?.length || 0) + 1}...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} aria-hidden="true" />
                    <span>
                      Generar Episodio {(activeBook.episodes?.length || 0) + 1} /{' '}
                      {activeBook.totalEpisodes}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>

          {genError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
              {genError}
            </div>
          )}
        </div>
      ) : (
        <div className="p-6 rounded-2xl bg-white border border-slate-200 text-center space-y-3">
          <p className="text-sm font-bold text-slate-700">Este libro aún no tiene episodios descargados.</p>
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => generateNextEpisodeForBook(activeBook)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-black cursor-pointer"
          >
            {isGenerating ? 'Generando Episodio 1...' : 'Generar Episodio 1'}
          </button>
        </div>
      )}
    </div>
  );
}
