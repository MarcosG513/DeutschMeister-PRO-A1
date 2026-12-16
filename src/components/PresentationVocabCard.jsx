import React, { useState, useEffect, useRef } from 'react';
import { Loader2, Volume2, Bot, Mic, Sparkles, Check, Film } from 'lucide-react';
import { getSafeId, recordCardMastered, recordSkillEvidence, splitGermanTitle, splitParentheticalText } from '../utils/helpers';
import { playGermanAudio, stopCurrentAudio } from '../services/aiAudioService';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import {
  buildFlashcardPronunciationMeta,
  matchesExpectedSpeech,
  selectBestSpeechMatch,
} from '../utils/nativeSpeechController';
import { functions } from '../config/firebase';
import { httpsCallable } from 'firebase/functions';
import localforage from 'localforage';
import { Capacitor } from '@capacitor/core';
import { isMotionVideoEligible } from '../utils/motionVerbs';
import { hasExactClockTime, getClockConfig } from '../utils/uiVisualHelpers';

const SVGClock = ({ deWord }) => {
  const config = getClockConfig(deWord);

  const minAngle = config.min * 6; 
  const hrAngle = ((config.hr % 12) * 30) + (config.min * 0.5); 

  const faceBg = "#f8fafc";
  const markerColor = "#94a3b8";
  const hrHandColor = "#1e293b";
  const minHandColor = "#3b82f6";
  const accentColor = "#ef4444";
  const highlightColor = "rgba(59, 130, 246, 0.15)";

  let highlightArc = null;
  if (config.rangeTo) {
    const startX = 100 + 56 * Math.sin(60 * Math.PI / 180);
    const startY = 100 - 56 * Math.cos(60 * Math.PI / 180);
    const endX = 100 + 56 * Math.sin(90 * Math.PI / 180);
    const endY = 100 - 56 * Math.cos(90 * Math.PI / 180);

    highlightArc = (
      <path
        d={`M 100 100 L ${startX} ${startY} A 56 56 0 0 1 ${endX} ${endY} Z`}
        fill={highlightColor}
        stroke="#3b82f6"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
    );
  } else if (config.startFrom) {
    const startX = 100 + 56 * Math.sin(90 * Math.PI / 180);
    const startY = 100 - 56 * Math.cos(90 * Math.PI / 180);
    const endX = 100 + 56 * Math.sin(180 * Math.PI / 180);
    const endY = 100 - 56 * Math.cos(180 * Math.PI / 180);

    highlightArc = (
      <path
        d={`M 100 100 L ${startX} ${startY} A 56 56 0 0 1 ${endX} ${endY} Z`}
        fill={highlightColor}
        stroke="#10b981"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
    );
  }

  const markers = [];
  for (let i = 0; i < 12; i++) {
    const angle = i * 30 * Math.PI / 180;
    const isMain = i % 3 === 0;
    const r1 = isMain ? 79 : 81;
    const r2 = 87;
    const x1 = 100 + r1 * Math.sin(angle);
    const y1 = 100 - r1 * Math.cos(angle);
    const x2 = 100 + r2 * Math.sin(angle);
    const y2 = 100 - r2 * Math.cos(angle);
    
    markers.push(
      <line 
        key={i}
        x1={x1} 
        y1={y1} 
        x2={x2} 
        y2={y2} 
        stroke={isMain ? "#64748b" : markerColor} 
        strokeWidth={isMain ? "2.5" : "1.5"} 
        strokeLinecap="round"
      />
    );
  }

  return (
    <div className="w-full h-full flex items-center justify-center bg-slate-50 p-2 select-none relative">
      <svg width="100%" height="100%" viewBox="0 0 200 200" role="img" aria-label={`Reloj analógico mostrando ${deWord}`} className="max-w-[120px] drop-shadow-md">
        <circle cx="100" cy="100" r="92" fill="#e2e8f0" />
        <circle cx="100" cy="100" r="90" fill={faceBg} stroke="#cbd5e1" strokeWidth="2" />
        
        {highlightArc}
        {markers}

        <text aria-hidden="true" x="100" y="38" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="bold" fill="#475569" fontFamily="sans-serif">12</text>
        <text aria-hidden="true" x="162" y="100" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="bold" fill="#475569" fontFamily="sans-serif">3</text>
        <text aria-hidden="true" x="100" y="162" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="bold" fill="#475569" fontFamily="sans-serif">6</text>
        <text aria-hidden="true" x="38" y="100" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="bold" fill="#475569" fontFamily="sans-serif">9</text>

        {config.isQuestion ? (
          <g>
            <circle cx="100" cy="100" r="30" fill="#eff6ff" stroke="#bfdbfe" strokeWidth="2" />
            <text x="100" y="101" textAnchor="middle" dominantBaseline="central" fontSize="38" fontWeight="800" fill="#2563eb" fontFamily="sans-serif">?</text>
          </g>
        ) : (
          <g>
            <line
              x1="100"
              y1="100"
              x2="100"
              y2="60"
              stroke={hrHandColor}
              strokeWidth="4.5"
              strokeLinecap="round"
              transform={`rotate(${hrAngle} 100 100)`}
            />
            <line
              x1="100"
              y1="100"
              x2="100"
              y2="46"
              stroke={minHandColor}
              strokeWidth="3"
              strokeLinecap="round"
              transform={`rotate(${minAngle} 100 100)`}
            />
            <circle cx="100" cy="100" r="5" fill={accentColor} />
            <circle cx="100" cy="100" r="2" fill="#ffffff" />
          </g>
        )}
      </svg>
    </div>
  );
};

const PresentationVocabCard = ({ wordObj, cardImages, generateCardImage, isImageLoading, openAiTutor: passedOpenAiTutor, setFullscreenImage, isRevealed, lazyLoadImage }) => {
  const openAiTutor = passedOpenAiTutor || (() => {});

  const [flipped, setFlipped] = useState(Boolean(isRevealed));
  const [prevRevealed, setPrevRevealed] = useState(isRevealed);
  const [prevWordDe, setPrevWordDe] = useState(wordObj?.de);
  const {
    isListening,
    transcript: liveMicTranscript,
    error: liveMicError,
    startListening,
    stopListening,
  } = useSpeechRecognition();
  const [pronunciationStatus, setPronunciationStatus] = useState(null); // 'listening', 'success', 'error'
  const [recognizedText, setRecognizedText] = useState("");
  const [micAttemptCardDe, setMicAttemptCardDe] = useState(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [localMediaUrl, setLocalMediaUrl] = useState(null);
  const [localMediaType, setLocalMediaType] = useState(null);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);
  const [prevMediaUrl, setPrevMediaUrl] = useState(null);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenType, setRegenType] = useState(null); // 'image' | 'video'
  const feedbackTimeoutRef = useRef(null);
  const videoRef = useRef(null);
  const cardRootRef = useRef(null);
  const isPlayingThisCardRef = useRef(false);

  if (prevRevealed !== isRevealed) {
    setPrevRevealed(isRevealed);
    setFlipped(Boolean(isRevealed));
  }
  if (prevWordDe !== wordObj?.de) {
    setPrevWordDe(wordObj?.de);
    setLocalMediaUrl(null);
    setLocalMediaType(null);
    setImgLoadFailed(false);
    setIsRegenerating(false);
    setRegenType(null);
    setPronunciationStatus(null);
    setRecognizedText("");
    setMicAttemptCardDe(null);
  }

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
      }
      if (isPlayingThisCardRef.current) {
        isPlayingThisCardRef.current = false;
        stopCurrentAudio();
      }
    };
  }, []);

  const handleSpeakWord = (e) => {
    if (e) e.stopPropagation();
    const cleanWordDe = wordObj?.audioDe || splitGermanTitle(wordObj?.de).main || wordObj?.de;
    isPlayingThisCardRef.current = true;
    setIsPlayingAudio(true);
    playGermanAudio(cleanWordDe, {
      type: "vocab",
      voice: "Charon",
      onEnd: () => {
        isPlayingThisCardRef.current = false;
        setIsPlayingAudio(false);
      },
      onError: () => {
        isPlayingThisCardRef.current = false;
        setIsPlayingAudio(false);
      }
    });
  };

  const sentenceToPlay = wordObj.exampleSentenceDe?.trim() || 
    (Array.isArray(wordObj.exampleSentenceDeBlocks) 
      ? wordObj.exampleSentenceDeBlocks.map(b => (typeof b === 'object' && b !== null && b.text ? b.text : b)).join(" ").trim() 
      : "");
  const sentenceText = sentenceToPlay;

  const handleSpeakSentence = (e) => {
    if (e) e.stopPropagation();
    if (!sentenceText) return;
    setIsPlayingAudio(true);
    playGermanAudio(sentenceText, {
      type: "sentence",
      voice: "Charon",
      onEnd: () => setIsPlayingAudio(false),
      onError: () => setIsPlayingAudio(false)
    });
  };

  const { main: deMainTitle, code: deTitleCode } = splitGermanTitle(wordObj.de);
  const safeId = getSafeId(wordObj.de).substring(0, 150);
  const isUnlocked = true;
  const imgData = cardImages ? cardImages[safeId] : null;
  const isGenLoading = isImageLoading === safeId;

  const rawImage = localMediaUrl || (typeof imgData === 'string' && (imgData.startsWith('http') || imgData.startsWith('data:') || imgData.startsWith('blob:') || imgData.startsWith('/')) ? imgData : (typeof imgData === 'string' && imgData ? `data:image/png;base64,${imgData}` : null)) || wordObj.imageUrl || wordObj.videoUrl || null;
  const cardImage = rawImage;
  const isVideo = Boolean(
    localMediaType === 'video' ||
    wordObj.videoUrl || 
    (cardImage && (cardImage.endsWith('.mp4') || cardImage.includes('.mp4') || cardImage.startsWith('data:video/')))
  );
  const activeMediaUrl = (isVideo && wordObj.videoUrl) ? wordObj.videoUrl : cardImage;
  if (prevMediaUrl !== activeMediaUrl) {
    setPrevMediaUrl(activeMediaUrl);
    setImgLoadFailed(false);
  }
  const isExactTimeClock = wordObj.category === 'Uhrzeit' && hasExactClockTime(wordObj.de);
  const isConceptualTimeCard = wordObj.category === 'Uhrzeit' && !isExactTimeClock;
  const shouldShowClock = isExactTimeClock || (isConceptualTimeCard && (!activeMediaUrl || imgLoadFailed));

  useEffect(() => {
    const currentVideo = videoRef.current;
    return () => {
      if (currentVideo) {
        currentVideo.pause();
        currentVideo.removeAttribute("src");
        currentVideo.load();
      }
    };
  }, [wordObj.videoUrl, activeMediaUrl]);

  // Detección de Plataforma y Privilegios
  const isNative = Capacitor.isNativePlatform();
  // Exclusividad absoluta para localhost / entorno de desarrollo
  const isDev = Boolean(
    !isNative && (
      import.meta.env.DEV ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1"
    )
  );

  // En la APK nativa (Capacitor) y en producción web esto evalúa SIEMPRE a false
  const canGenerateMedia = isDev;

  // Condición estricta: sólo si el entorno permite generar medios Y el verbo es kinestésico/de movimiento
  const canShowVideoButton = canGenerateMedia && isMotionVideoEligible(wordObj);

  const handleRegenerateMedia = async (targetWord, desiredMediaType, e) => {
    if (e) e.stopPropagation();
    if (isRegenerating || !canGenerateMedia) return;
    if (desiredMediaType === "video" && !isMotionVideoEligible(targetWord)) return;

    try {
      setIsRegenerating(true);
      setRegenType(desiredMediaType);

      const regenerateMediaFn = httpsCallable(functions, "regenerateCardMedia");
      
      const response = await regenerateMediaFn({
        wordObj: targetWord,
        mediaType: desiredMediaType,
        forceRegenerate: isDev,
        isDevEnvironment: isDev,
        isNativePlatform: false,
        clientPlatform: isDev ? 'dev' : 'web'
      });

      if (!response.data || !response.data.success) {
        throw new Error(response.data?.error || "Error al procesar el activo multimedia.");
      }

      const { mediaUrl, mediaType, fromCache } = response.data;
      const targetSafeId = targetWord.de.toLowerCase().replace(/[^a-z0-9]/gi, "_").substring(0, 100);

      // Actualización reactiva instantánea
      setLocalMediaType(mediaType);
      setLocalMediaUrl(mediaUrl);
      if (mediaType === "video") {
        targetWord.videoUrl = mediaUrl;
        targetWord.mediaType = "video";
      } else {
        targetWord.imageUrl = mediaUrl;
        targetWord.mediaType = "image";
      }

      // Persistir en localforage
      await localforage.setItem(`img_${safeId}`, mediaUrl);
      if (targetSafeId !== safeId) {
        await localforage.setItem(`img_${targetSafeId}`, mediaUrl);
      }

      if (fromCache) {
        console.log(`[Sync] Medio sincronizado desde la nube para ${targetWord.de} sin costo de IA.`);
      }
    } catch (err) {
      console.error("[Media Sync Error]:", err);
      alert(`No se pudo procesar el medio: ${err.message}`);
    } finally {
      setIsRegenerating(false);
      setRegenType(null);
    }
  };

  useEffect(() => {
    if (!isUnlocked || !cardImages || cardImages[safeId] !== undefined || !lazyLoadImage) {
      return undefined;
    }
    const el = cardRootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      lazyLoadImage(wordObj);
      return undefined;
    }
    let loaded = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!loaded && entries.some((entry) => entry.isIntersecting)) {
          loaded = true;
          lazyLoadImage(wordObj);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isUnlocked, cardImages, safeId, wordObj, lazyLoadImage]);

  const effectivePronunciationStatus =
    !isListening && pronunciationStatus === 'listening' ? null : pronunciationStatus;

  const pronunciationMeta = buildFlashcardPronunciationMeta(wordObj, deMainTitle);
  const visibleMicError =
    !isListening &&
    liveMicError &&
    micAttemptCardDe === wordObj?.de &&
    !effectivePronunciationStatus
      ? liveMicError
      : null;

  const handlePronunciation = (e) => {
    e.stopPropagation();
    if (effectivePronunciationStatus === 'listening' || isListening) {
      stopListening({ deliverPartial: true });
      return;
    }

    stopCurrentAudio();
    setMicAttemptCardDe(wordObj?.de || null);
    setPronunciationStatus('listening');
    setRecognizedText("");
    if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);

    startListening((transcript, alternatives = []) => {
      const allCandidates = Array.from(
        new Set([transcript, ...(Array.isArray(alternatives) ? alternatives : [])].filter(Boolean))
      );
      const bestCandidate = selectBestSpeechMatch(allCandidates, pronunciationMeta.expectedTargets) || transcript;

      // Normalización de cadenas (minúsculas y sin puntuación)
      let cleanSpoken = bestCandidate.toLowerCase().replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, "").trim();
      const baseGermanTarget = pronunciationMeta.rawBase;
      const cleanSingular = baseGermanTarget.toLowerCase().replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, "").trim();
      const cleanSingularWithoutArticle = cleanSingular.replace(/^(der|die|das|ein|eine)\s+/i, "").trim();
      const cleanPlural = (wordObj.plural && wordObj.plural !== "-") 
        ? wordObj.plural.toLowerCase().replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, "").trim() 
        : "";

      // Mapa para convertir números devueltos por Google a sus palabras en alemán
      const numMap = {
        "0": "null", "1": "eins", "2": "zwei", "3": "drei", "4": "vier", 
        "5": "fünf", "6": "sechs", "7": "sieben", "8": "acht", "9": "neun", 
        "10": "zehn", "11": "elf", "12": "zwölf", "13": "dreizehn", "14": "vierzehn",
        "15": "fünfzehn", "16": "sechzehn", "17": "siebzehn", "18": "achtzehn", "19": "neunzehn",
        "20": "zwanzig", "21": "einundzwanzig", "22": "zweiundzwanzig", "23": "dreiundzwanzig",
        "24": "vierundzwanzig", "25": "fünfundzwanzig", "30": "dreißig", "40": "vierzig",
        "50": "fünfzig", "60": "sechzig", "70": "siebzig", "80": "achtzig", "90": "neunzig",
        "100": "hundert", "1000": "tausend"
      };

      if (numMap[cleanSpoken]) {
        cleanSpoken = numMap[cleanSpoken];
      }

      let isSuccessSingular = (
        matchesExpectedSpeech(allCandidates, pronunciationMeta.singularTargets) ||
        cleanSpoken === cleanSingular ||
        (cleanSingularWithoutArticle.length > 1 && cleanSpoken === cleanSingularWithoutArticle)
      );
      let isSuccessPlural = Boolean(
        cleanPlural &&
          (matchesExpectedSpeech(allCandidates, wordObj.plural) || cleanSpoken === cleanPlural)
      );

      // Lógica especial para letras del alfabeto (longitud 1)
      if (!isSuccessSingular && cleanSingular.length === 1) {
         const letterPhonetics = {
            "a": ["aa", "ah"],
            "b": ["bb", "be"],
            "c": ["cc", "ce"],
            "d": ["dd", "de"],
            "e": ["ee", "eh"],
            "f": ["ff", "ef"],
            "g": ["gg", "ge"],
            "h": ["hh", "ha"],
            "i": ["ii", "ih"],
            "j": ["jj", "jot"],
            "k": ["kk", "ka"],
            "l": ["ll", "el"],
            "m": ["mm", "em"],
            "n": ["nn", "en"],
            "o": ["oo", "oh"],
            "p": ["pp", "pe"],
            "q": ["qq", "ku"],
            "r": ["rr", "er"],
            "s": ["ss", "es"],
            "t": ["tt", "te"],
            "u": ["uu", "uh"],
            "v": ["vv", "fau"],
            "w": ["ww", "we"],
            "x": ["xx", "iks"],
            "y": ["yy", "ypsilon"],
            "z": ["zz", "zett"],
            "ä": ["ää", "äh"],
            "ö": ["öö", "öh"],
            "ü": ["üü", "üh"],
            "ß": ["ss", "esszett", "scharfes s"]
         };
         
         if (cleanSpoken === cleanSingular.repeat(2) || 
             cleanSpoken === cleanSingular.repeat(3) || 
             (letterPhonetics[cleanSingular] && letterPhonetics[cleanSingular].includes(cleanSpoken))) {
            isSuccessSingular = true;
         }
      }

      if (isSuccessSingular || isSuccessPlural) {
        if (wordObj?.de) {
          const sId = getSafeId(wordObj.de).substring(0, 150);
          recordCardMastered(sId, { countDaily: false }).catch(() => {});
        }
        recordSkillEvidence('speaking', { accuracyPct: 90, weight: 1, countDaily: true }).catch(() => {});
      }

      if (isSuccessSingular) {
        setPronunciationStatus('success-singular');
      } else if (isSuccessPlural) {
        setPronunciationStatus('success-plural');
      } else {
        recordSkillEvidence('speaking', { accuracyPct: 35, weight: 1, countDaily: false }).catch(() => {});
        setPronunciationStatus('error');
        setRecognizedText(bestCandidate); // Para mostrar el badge de qué escuchó
      }

      feedbackTimeoutRef.current = setTimeout(() => {
        setPronunciationStatus(null);
      }, 4000);
    }, {
      expectedText: pronunciationMeta.expectedTargets,
      autoStopOnMatch: true,
      shortWordMode: pronunciationMeta.isShortWord,
      maxResults: 5,
      maxAlternatives: 5,
      silenceTimeoutMs: pronunciationMeta.isShortWord ? 900 : 1100,
      maxDurationMs: pronunciationMeta.isShortWord ? 6000 : 11000,
      emptyErrorMessage: pronunciationMeta.emptyFallbackError,
    });
  };

  return (
    <div 
      ref={cardRootRef}
      onClick={() => {
        setFlipped((prev) => !prev);
      }} 
      className="relative h-[310px] md:h-[330px] perspective-1000 cursor-pointer w-full group"
    >
      <div className={`w-full h-full transition-all duration-500 preserve-3d ${flipped ? 'rotate-y-180' : ''}`}>
        
        {/* FRENTE */}
        <div className={`absolute inset-0 backface-hidden bg-white border-2 border-slate-200 rounded-xl shadow-sm flex flex-col justify-between items-center text-center group-hover:border-blue-300 overflow-hidden ${flipped ? 'pointer-events-none' : 'pointer-events-auto'}`}>
          {/* Controles de Generación: Exclusivos de Entorno Local y APK */}
          {canGenerateMedia && (
            <div className="flex items-center gap-1.5 absolute top-3 right-3 z-30">
              {/* Botón Imagen con Nano Banana 2 Lite (gemini-3.1-flash-lite-image) */}
              <button
                type="button"
                onClick={(e) => handleRegenerateMedia(wordObj, "image", e)}
                disabled={isRegenerating}
                aria-label={isDev ? "Regenerar imagen con IA" : "Generar o regenerar imagen con IA"}
                title={isDev ? "Regenerar imagen (Modo Dev)" : "Generar/Regenerar imagen con IA"}
                className="p-1.5 rounded-lg bg-white/90 shadow hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 transition disabled:opacity-50"
              >
                <Sparkles className={isRegenerating && regenType === 'image' ? "animate-spin text-indigo-700" : ""} size={16} aria-hidden="true"/>
              </button>

              {/* Botón Video con Gemini Omni Flash (Exclusivo Verbos de Movimiento/Kinestésicos) */}
              {canShowVideoButton && (
                <button
                  type="button"
                  onClick={(e) => handleRegenerateMedia(wordObj, "video", e)}
                  disabled={isRegenerating}
                  title={isDev ? "Regenerar video cinético (Modo Dev)" : "Generar/Regenerar video cinético"}
                  className="p-1.5 rounded-lg bg-amber-500 text-slate-950 shadow hover:bg-amber-400 transition flex items-center gap-1 text-[11px] font-bold px-2 disabled:opacity-50"
                >
                  <Film className={isRegenerating && regenType === 'video' ? "animate-pulse" : ""} size={14}/>
                  <span>{isRegenerating && regenType === 'video' ? 'Creando...' : 'Video'}</span>
                </button>
              )}
            </div>
          )}

          {shouldShowClock ? (
            <div className="w-full h-[140px] md:h-[150px] shrink-0 border-b border-slate-100 relative">
               <SVGClock deWord={wordObj.de} />
            </div>
          ) : activeMediaUrl ? (
            <div className="w-full flex-1 min-h-0 bg-slate-50 border-b border-slate-100 relative group/regen flex items-center justify-center overflow-hidden">
               {isRegenerating && (
                 <div className="absolute inset-0 bg-white/75 backdrop-blur-xs z-20 flex flex-col items-center justify-center gap-1.5">
                   <Loader2 className="animate-spin text-indigo-600" size={24} />
                   <span className="text-[10px] font-bold text-slate-700 bg-white/90 px-2 py-0.5 rounded shadow-xs">
                     {regenType === 'video' ? 'Generando video de acción...' : 'Generando con Google Imagen...'}
                   </span>
                 </div>
               )}
               {isVideo ? (
                 <video
                   ref={videoRef}
                   key={wordObj.videoUrl || activeMediaUrl}
                   src={wordObj.videoUrl || activeMediaUrl}
                   autoPlay
                   loop
                   muted
                   playsInline
                   controls={false}
                   onLoadedData={(e) => {
                     e.target.play().catch((err) => console.warn("Autoplay bloqueado:", err));
                   }}
                   className="w-44 h-44 max-h-full max-w-full object-contain rounded-2xl drop-shadow-md mx-auto"
                 />
               ) : (
                 <button
                   type="button"
                   onClick={(e) => {
                     e.stopPropagation();
                     const resolvedZoomUrl = activeMediaUrl || cardImage || wordObj.imageUrl;
                     if (typeof setFullscreenImage === 'function' && resolvedZoomUrl) {
                       setFullscreenImage({ url: resolvedZoomUrl, alt: wordObj.de });
                     }
                   }}
                   aria-label={`Ampliar imagen de ${wordObj.de}`}
                   className="w-full h-full flex items-center justify-center cursor-zoom-in focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-xl"
                 >
                   <img
                     src={cardImage || activeMediaUrl || "/placeholder-card.png"}
                     alt={wordObj.de}
                     onError={() => setImgLoadFailed(true)}
                     className="w-44 h-44 max-h-full max-w-full object-contain rounded-2xl drop-shadow-md mx-auto mix-blend-multiply hover:scale-105 transition-transform"
                   />
                 </button>
               )}
            </div>
          ) : (
            <div className="w-full flex-1 min-h-0 bg-slate-50 flex flex-col items-center justify-center relative border-b border-slate-100 group/imgbtn z-10 overflow-hidden">
               {isRegenerating && (
                 <div className="absolute inset-0 bg-white/75 backdrop-blur-xs z-20 flex flex-col items-center justify-center gap-1.5">
                   <Loader2 className="animate-spin text-indigo-600" size={24} />
                   <span className="text-[10px] font-bold text-slate-700 bg-white/90 px-2 py-0.5 rounded shadow-xs">
                     {regenType === 'video' ? 'Generando video de acción...' : 'Generando con Google Imagen...'}
                   </span>
                 </div>
               )}
               <span className="text-4xl opacity-20 absolute pointer-events-none">{wordObj.emoji || "📝"}</span>
               {canGenerateMedia && generateCardImage && (
                 <button 
                   onClick={(e) => { e.stopPropagation(); generateCardImage(wordObj, e); }} 
                   className="relative z-20 bg-white hover:bg-blue-50 text-blue-600 px-3 py-1.5 rounded shadow-sm border border-blue-200 transition-all flex items-center gap-1.5 text-xs font-bold"
                   title="Revelar Imagen"
                 >
                   {isGenLoading ? <Loader2 size={14} className="animate-spin text-blue-500" /> : <Sparkles size={14} className="text-blue-500" />}
                   {isGenLoading ? 'Cargando...' : 'Revelar Imagen'}
                 </button>
               )}
            </div>
          )}
          <div className="w-full shrink-0 flex flex-col items-center justify-center px-2 py-3 pb-8 relative z-20">
              <div className="flex flex-col items-center text-center mt-1.5 mb-2 w-full px-2 shrink-0">
                {/* Grid de 3 columnas: Espacio vacío (izq) - Palabra Centrada - Botón (der) */}
                <div className="grid grid-cols-[28px_1fr_28px] items-center w-full mb-1">
                  <div></div> {/* Pilar invisible izquierdo para equilibrar */}
 
                  <div className="flex items-center justify-center gap-1 min-w-0 w-full overflow-hidden">
                    <h3 lang="de" className={`font-bold leading-tight text-center break-words min-w-0 w-full px-1 shrink-0 overflow-hidden whitespace-pre-line ${
                      (deMainTitle?.length || 0) > 20
                        ? 'text-xs md:text-sm'
                        : (deMainTitle?.length || 0) > 12
                          ? 'text-sm md:text-base'
                          : 'text-base md:text-lg'
                    } ${
                      effectivePronunciationStatus?.startsWith('success') 
                        ? 'text-emerald-700' 
                        : effectivePronunciationStatus === 'error' 
                          ? 'text-rose-700' 
                          : 'text-slate-800'
                    }`}>
                      <span className="block leading-tight">{deMainTitle}</span>
                      {deTitleCode && (
                        <span className="block text-xs md:text-sm font-normal text-slate-600 mt-0.5 tracking-normal">
                          {deTitleCode}
                        </span>
                      )}
                    </h3>
                    {effectivePronunciationStatus === 'success-singular' && <Check size={16} className="text-emerald-700 animate-bounce shrink-0" aria-hidden="true" />}
                  </div>
 
                  <div className="flex justify-center items-center">
                    <button
                      type="button"
                      onClick={handleSpeakWord}
                      aria-label={`Escuchar ${deMainTitle}`}
                      className={`p-1.5 rounded-full transition-all duration-300 flex items-center justify-center cursor-pointer ${
                        isPlayingAudio
                          ? 'bg-indigo-100 text-indigo-700 scale-110 shadow-sm animate-pulse'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-indigo-700 active:scale-95'
                      }`}
                      title="Escuchar pronunciación"
                    >
                      <Volume2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
 
                {/* Banda de escucha en vivo sin popup bloqueante */}
                {effectivePronunciationStatus === 'listening' && (
                  <div
                    aria-live="polite"
                    className="mt-0.5 mb-1.5 bg-rose-50 text-rose-700 text-[10px] md:text-xs px-2.5 py-0.5 rounded-full border border-rose-200 shadow-xs flex items-center gap-1.5 max-w-[94%] font-semibold"
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                    <span className="truncate">
                      {liveMicTranscript ? `„${liveMicTranscript}“` : pronunciationMeta.listeningHint}
                    </span>
                  </div>
                )}

                {/* Badge de Error de Pronunciación */}
                {effectivePronunciationStatus === 'error' && recognizedText && (
                  <div className="mt-0.5 mb-1.5 bg-rose-50 text-rose-700 text-[9px] md:text-xs px-2 py-0.5 rounded border border-rose-100 shadow-sm animate-fade-in max-w-[90%] break-words font-medium">
                    Entendí: "{recognizedText}"
                  </div>
                )}

                {/* Badge de Aviso/Error del Micrófono (sin silencio fantasma) */}
                {visibleMicError && (
                  <div
                    aria-live="polite"
                    className="mt-0.5 mb-1.5 bg-amber-50 text-amber-800 text-[9px] md:text-[11px] leading-snug px-2.5 py-1 rounded-lg border border-amber-200 shadow-xs max-w-[94%] break-words font-medium"
                  >
                    {visibleMicError}
                  </div>
                )}
 
                {/* Fonética matemáticamente centrada */}
                {wordObj.pron && (
                  <p className="text-xs md:text-sm text-slate-500 font-medium leading-tight mb-2 shrink-0 px-2 break-words w-full text-center">[{wordObj.pron}]</p>
                )}
                
                {wordObj.plural && wordObj.plural !== "-" && (
                  <button
                    type="button"
                    lang="de"
                    aria-label={`Escuchar plural ${wordObj.plural}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      isPlayingThisCardRef.current = true;
                      setIsPlayingAudio(true);
                      playGermanAudio(wordObj.plural, {
                        type: "vocab",
                        voice: "Charon",
                        onEnd: () => {
                          isPlayingThisCardRef.current = false;
                          setIsPlayingAudio(false);
                        },
                        onError: () => {
                          isPlayingThisCardRef.current = false;
                          setIsPlayingAudio(false);
                        }
                      });
                    }}
                    className="mt-1 flex flex-col items-center bg-slate-50/80 hover:bg-slate-100/90 active:scale-95 cursor-pointer px-4 py-2 rounded-xl border border-slate-200 w-[95%] max-w-[240px] md:max-w-[280px] shadow-sm shrink-0 transition"
                    title="Escuchar plural en alemán"
                  >
                    <div className="flex items-center justify-center gap-1 min-w-0 w-full">
                      <span className={`text-sm md:text-base font-semibold leading-tight text-center break-words transition-colors truncate ${
                        effectivePronunciationStatus === 'success-plural' ? 'text-emerald-700 font-bold' : 'text-slate-800'
                      }`}>
                        Pl: {wordObj.plural}
                      </span>
                      {effectivePronunciationStatus === 'success-plural' && <Check size={14} className="text-emerald-700 animate-bounce shrink-0" aria-hidden="true" />}
                    </div>
                    {wordObj.pluralPron && (
                      <span className="text-xs md:text-sm text-slate-600 font-medium leading-tight mt-1 text-center break-words w-full">
                        [{wordObj.pluralPron}]
                      </span>
                    )}
                  </button>
                )}
              </div>
              
              <div className="absolute left-2 bottom-2 flex gap-1 z-30">
                 <button type="button" onClick={(e) => { e.stopPropagation(); if(openAiTutor) openAiTutor(wordObj, e); }} className="text-slate-600 hover:text-blue-700 p-1.5 rounded-full transition-colors cursor-pointer" title="Preguntar a IA" aria-label="Preguntar a tutor de Inteligencia Artificial">
                    <Bot size={16} aria-hidden="true" />
                 </button>
              </div>

              <div className="absolute inset-x-0 bottom-2 flex justify-center z-30 pointer-events-none">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setFlipped((prev) => !prev); }}
                  aria-label={`Voltear tarjeta de ${deMainTitle} para ver traducción`}
                  className="pointer-events-auto text-[11px] font-bold text-slate-600 hover:text-indigo-700 hover:bg-slate-100 px-2.5 py-0.5 rounded-full transition cursor-pointer"
                >
                  Ver traducción
                </button>
              </div>
 
              <div className="absolute right-2 bottom-2 flex gap-1 z-30">
                <button
                  type="button"
                  onClick={handlePronunciation} 
                  className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                    effectivePronunciationStatus === 'listening' 
                      ? 'bg-rose-600 text-white animate-pulse ring-2 ring-rose-300 shadow-sm' 
                      : 'text-slate-600 hover:text-emerald-700 hover:bg-slate-100'
                  }`} 
                  title={effectivePronunciationStatus === 'listening' ? 'Escuchando… Toca para evaluar' : 'Practicar pronunciación (usa micrófono)'} 
                  aria-label={effectivePronunciationStatus === 'listening' ? 'Escuchando en alemán, toca para evaluar' : 'Practicar pronunciación por micrófono'}
                >
                  <Mic size={16} aria-hidden="true" />
                </button>
              </div>
             </div>
        </div>

        {/* ATRÁS */}
        <div className={`absolute inset-0 backface-hidden rotate-y-180 bg-[#1e3a8a] border-2 border-[#1e3a8a] text-white rounded-xl shadow-md flex flex-col w-full h-full justify-between items-center p-3 pb-7 text-center overflow-hidden ${flipped ? 'pointer-events-auto' : 'pointer-events-none'}`}>
          
          <div className="flex-1 flex flex-col items-center justify-center w-full h-auto py-1.5 min-h-0">
            <span className="text-[9px] font-semibold text-blue-100 mb-0.5 tracking-wider uppercase">{wordObj.type}</span>
            {(() => {
              const { main: esMain, sub: esSub } = splitParentheticalText(wordObj.es);
              return (
                <div className="font-bold text-sm md:text-base text-yellow-400 leading-tight text-center break-words w-full px-2 shrink-0 whitespace-pre-line">
                  <span className="block">{esMain}</span>
                  {esSub && (
                    <span className="block text-xs font-normal text-blue-100 mt-0.5 tracking-normal">
                      {esSub}
                    </span>
                  )}
                </div>
              );
            })()}
            {/* Renderizado de oraciones reales */}
            {Boolean(sentenceToPlay) && (
              (() => {
                const oracionDe = sentenceToPlay;
                const deLength = oracionDe.length;
                // Invertimos las jerarquías: Alemán protagonista (grande), Español soporte (pequeño/tenue)
                const deTextClass = deLength > 60 
                  ? "text-[11px] md:text-xs leading-tight font-bold text-white" 
                  : deLength > 40 
                    ? "text-xs md:text-sm leading-snug font-bold text-white" 
                    : "text-sm md:text-base leading-snug font-bold text-white";
                
                const esTextClass = deLength > 60 
                  ? "text-[9px] md:text-[10px] leading-tight font-medium text-blue-100" 
                  : deLength > 40 
                    ? "text-[10px] md:text-xs leading-snug font-medium text-blue-100" 
                    : "text-xs md:text-sm leading-snug font-medium text-blue-100";
                
                return (
                  <button
                    type="button"
                    lang="de"
                    aria-label={`Escuchar ejemplo: ${oracionDe}`}
                    className="mt-1.5 w-full px-2.5 py-1.5 bg-white/10 rounded-xl cursor-pointer hover:bg-white/20 transition-all active:scale-95 flex flex-col items-center gap-0.5 shadow-sm border border-white/10 relative z-50 min-h-0"
                    onClick={handleSpeakSentence}
                    onPointerDown={(e) => e.stopPropagation()}
                    title="Escuchar oración en alemán"
                  >
                    <p className={`drop-shadow-sm pointer-events-none ${deTextClass}`}>
                      "{oracionDe}"
                    </p>
                    
                    {wordObj.exampleSentenceEs && (
                      <p lang="es" className={`italic pointer-events-none ${esTextClass}`}>
                        {wordObj.exampleSentenceEs}
                      </p>
                    )}
                  </button>
                );
              })()
            )}
          </div>

          <div className="absolute left-2 bottom-2 flex gap-1 z-50">
            <button type="button" onClick={(e) => { e.stopPropagation(); if (openAiTutor) openAiTutor(wordObj, e); }} className="text-blue-200 hover:text-white p-1.5 rounded-full transition-colors cursor-pointer" title="Preguntar a IA" aria-label="Preguntar a tutor de Inteligencia Artificial">
               <Bot size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="absolute inset-x-0 bottom-2 flex justify-center z-50 pointer-events-none">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setFlipped((prev) => !prev); }}
              aria-label={`Voltear tarjeta de ${deMainTitle} al frente`}
              className="pointer-events-auto text-[11px] font-bold text-blue-100 hover:text-white hover:bg-white/10 px-2.5 py-0.5 rounded-full transition cursor-pointer"
            >
              Ver frente
            </button>
          </div>

          <div className="absolute right-2 bottom-2 flex gap-1 z-50">
             <button type="button" onClick={handleSpeakWord} className="text-blue-200 hover:text-white hover:bg-white/10 p-1.5 rounded-full transition-colors cursor-pointer" title="Escuchar" aria-label="Escuchar palabra en alemán">
               <Volume2 size={16} />
             </button>
          </div>
        </div>

      </div>
    </div>
  );
};

export default React.memo(PresentationVocabCard, (prevProps, nextProps) => {
  const prevDe = prevProps.wordObj?.de;
  const nextDe = nextProps.wordObj?.de;
  if (prevDe !== nextDe) return false;

  const safeId = prevDe ? getSafeId(prevDe).substring(0, 150) : '';

  if (prevProps.isRevealed !== nextProps.isRevealed) return false;
  if (prevProps.isImageLoading !== nextProps.isImageLoading) return false;

  const prevImage = prevProps.cardImages?.[safeId];
  const nextImage = nextProps.cardImages?.[safeId];
  if (prevImage !== nextImage) return false;

  const prevVideo = prevProps.wordObj?.videoUrl;
  const nextVideo = nextProps.wordObj?.videoUrl;
  if (prevVideo !== nextVideo) return false;

  const prevImgUrl = prevProps.wordObj?.imageUrl;
  const nextImgUrl = nextProps.wordObj?.imageUrl;
  if (prevImgUrl !== nextImgUrl) return false;

  return true;
});
