// src/components/VoiceExaminer.jsx
import { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, CheckCircle2, AlertCircle, Bot, Sparkles, Hand, ArrowRight, Volume2 } from 'lucide-react';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { playGermanAudio, stopCurrentAudio } from '../services/aiAudioService';
import { recordSkillEvidence, recordSpeakingSeconds } from '../utils/helpers';
import { isValidGermanSpokenInput } from '../utils/realTelemetryEngine';

const STOPWORDS = new Set(['ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'der', 'die', 'das', 'den', 'dem', 'ein', 'eine', 'einen', 'und', 'ist', 'sind', 'bin', 'bitte']);

const VoiceExaminer = ({
  question = "Repite o responde con una expresión formal: 'Sprechen Sie bitte langsam!'",
  expectedKeywords = ["sprechen", "kommen", "nehmen", "langsam", "herein", "platz", "sei", "seid", "seien"],
  note = "Tip Práctica Goethe / DTZ: El imperativo formal invierte el orden: 'Kommen Sie bitte!'",
  examBadge = "Práctica oral guiada (A1–B1)",
  scenarios,
  onComplete
}) => {
  const [result, setResult] = useState(null);
  const [selectedOption, setSelectedOption] = useState('');
  const listenStartRef = useRef(null);

  const {
    isListening,
    transcript,
    error,
    startListening,
    stopListening
  } = useSpeechRecognition('de-DE');

  useEffect(() => {
    return () => {
      stopCurrentAudio();
    };
  }, []);

  const defaultOptions = [
    { text: "Sprechen Sie bitte langsam!", raw: "Sprechen Sie bitte langsam!", translation: "¡Hable despacio, por favor!" },
    { text: "Kommen Sie bitte herein!", raw: "Kommen Sie bitte herein!", translation: "¡Pase adelante, por favor!" },
    { text: "Nehmen Sie bitte Platz!", raw: "Nehmen Sie bitte Platz!", translation: "¡Tome asiento, por favor!" }
  ];

  const activeOptions = (scenarios && scenarios.length > 0)
    ? scenarios.map(s => ({
        raw: (s.german || s.text || "").trim(),
        translation: s.translation || "",
        context: s.context || "",
        instruction: s.instruction || "",
        tip: s.tip || ""
      }))
    : defaultOptions;

  const handleStart = () => {
    stopCurrentAudio();
    setResult(null);
    setSelectedOption('');
    listenStartRef.current = Date.now();
    startListening((speechResult) => {
      const startedAt = listenStartRef.current;
      listenStartRef.current = null;
      const cleanSpeech = String(speechResult || '').trim();
      const normalizedWords = cleanSpeech
        .toLowerCase()
        .replace(/[.,!?]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
      const meaningfulTargets = (expectedKeywords || [])
        .map((k) => k.toLowerCase().trim())
        .filter((k) => k.length >= 3 && !STOPWORDS.has(k));
      const poolToCheck = meaningfulTargets.length > 0 ? meaningfulTargets : expectedKeywords.map((k) => k.toLowerCase());
      const speechLower = cleanSpeech.toLowerCase();
      const match =
        normalizedWords.some((w) => poolToCheck.includes(w)) ||
        poolToCheck.some((kw) => speechLower.includes(kw));
      if (startedAt && isValidGermanSpokenInput(cleanSpeech, 2)) {
        const elapsedSec = Math.max(1, Math.min(60, Math.round((Date.now() - startedAt) / 1000)));
        recordSpeakingSeconds(elapsedSec, { scenarioId: 'voice_examiner', countSession: true }).catch(() => {});
        recordSkillEvidence('speaking', { accuracyPct: match ? 90 : 45, weight: 1, countDaily: false }).catch(() => {});
      }
      setResult(match ? 'success' : 'fail');
      if (match) onComplete?.();
    });
  };

  const handleOptionSelect = (option) => {
    const pureGermanText = option.raw || option.text;
    setSelectedOption(pureGermanText);
    playGermanAudio(pureGermanText, { type: "dialogue", voice: "Charon" });
  };

  return (
    <div className="bg-indigo-900 border border-indigo-700/40 text-white rounded-2xl p-6 shadow-2xl relative overflow-hidden transition-all duration-300 mb-6 max-w-4xl mx-auto">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-indigo-950/70 p-5 rounded-xl border border-indigo-700/30 flex flex-col justify-between space-y-4">
          <div className="flex items-start gap-3">
            <Bot className="text-indigo-400 bg-indigo-950 p-2.5 rounded-full ring-2 ring-indigo-500/30 shrink-0" size={42} />
            <div>
              <p className="text-xs text-indigo-400 font-bold uppercase tracking-wider flex items-center gap-1">
                <Sparkles size={12} /> {examBadge}
              </p>
              <h4 className="text-lg font-bold text-white mt-1 leading-snug">{question}</h4>
            </div>
          </div>
          {note && (
            <div className="bg-indigo-900/60 p-3 rounded-lg border border-indigo-700/20 text-xs text-indigo-300">
              💡 {note}
            </div>
          )}
        </div>

        <div className="flex flex-col items-center justify-center space-y-4 bg-indigo-950/40 p-4 rounded-xl border border-indigo-700/20">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => (isListening ? stopListening({ deliverPartial: true }) : handleStart())}
              className={`w-16 h-16 rounded-full flex items-center justify-center transition-all duration-300 cursor-pointer ${
                isListening
                  ? 'bg-red-600 animate-pulse ring-4 ring-red-500/30 text-white scale-105'
                  : 'bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white shadow-lg shadow-indigo-600/40'
              }`}
            >
              {isListening ? <MicOff size={28} /> : <Mic size={28} />}
            </button>
            <p className="text-xs text-indigo-300 font-medium text-center">
              {isListening ? 'Escuchando… Toca para evaluar' : 'Toca el micrófono para hablar'}
            </p>
            <p className="text-[11px] text-indigo-200/90 text-center leading-snug max-w-xs">
              Tu voz se procesa solo durante el ejercicio mediante el reconocimiento de voz de tu dispositivo o navegador.
            </p>
          </div>

          <div className="w-full pt-2">
            <p className="text-[11px] text-indigo-400 font-bold uppercase tracking-wider mb-2 text-center flex items-center justify-center gap-1">
              <Hand size={12} aria-hidden="true" /> O escucha una frase modelo (voz sintética):
            </p>
            <div className="flex flex-col gap-1.5">
              {activeOptions.map((opt, idx) => {
                const isSelected = selectedOption === opt.raw;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleOptionSelect(opt)}
                    className={`text-xs p-2.5 rounded-lg font-semibold transition text-left border flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                        : 'bg-indigo-900/80 hover:bg-indigo-800 text-indigo-200 border-indigo-700/50 hover:text-white'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span>{opt.context ? `${opt.context}: ` : '🗣️ '}<strong>{opt.raw}</strong></span>
                      {opt.instruction && (
                        <span className="text-[11px] text-indigo-100/90 font-medium mt-0.5">{opt.instruction}</span>
                      )}
                      {opt.translation && (
                        <span className="text-[11px] opacity-80 italic font-normal mt-0.5">{opt.translation}</span>
                      )}
                      {opt.tip && (
                        <span className="text-[10px] text-amber-300/95 font-medium mt-0.5">💡 {opt.tip}</span>
                      )}
                    </div>
                    <Volume2 className="shrink-0 opacity-80" size={15} />
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-center text-xs text-red-300 max-w-[95%]">
              <AlertCircle className="mx-auto mb-1 inline" size={16} /> {error}
            </div>
          )}

          {(isListening || transcript || selectedOption) && (
            <div aria-live="polite" className="w-full text-center bg-indigo-900/90 p-2.5 rounded-lg border border-indigo-700/40">
              <p className="text-[11px] text-indigo-400 uppercase font-bold">
                {selectedOption
                  ? 'Modelo reproducido:'
                  : isListening
                    ? 'Transcripción en vivo:'
                    : 'Respuesta capturada por micrófono:'}
              </p>
              <p className="text-sm font-semibold text-amber-300 italic">
                "{selectedOption || transcript || 'Habla en alemán ahora…'}"
              </p>
            </div>
          )}

          {result === 'fail' && (
            <div aria-live="polite" className="w-full bg-rose-500/20 border border-rose-400/40 text-rose-200 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-center">
              ⚠️ No detectamos la palabra clave principal en alemán. Escucha el modelo arriba y vuelve a intentarlo con el micrófono.
            </div>
          )}

          {result === 'success' && (
            <div className="w-full flex flex-col items-center gap-2 pt-1">
              <div className="flex items-center gap-1.5 text-emerald-400 bg-emerald-500/20 border border-emerald-500/40 px-4 py-1.5 rounded-full text-xs font-bold">
                <CheckCircle2 size={16} /> ¡Excelente! Comando correcto.
              </div>
              {typeof onComplete === 'function' && (
                <button
                  type="button"
                  onClick={() => {
                    stopCurrentAudio();
                    onComplete();
                  }}
                  className="mt-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow transition cursor-pointer"
                >
                  <span>Continuar</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          )}

          {result === 'fail' && (
            <div className="flex items-center gap-1.5 text-red-400 bg-red-500/20 border border-red-500/40 px-4 py-1.5 rounded-full text-xs font-bold">
              <AlertCircle size={16} /> Intenta de nuevo o selecciona una opción.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default VoiceExaminer;
