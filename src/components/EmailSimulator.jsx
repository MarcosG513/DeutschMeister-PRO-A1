import { useState, useEffect, useId, useMemo } from 'react';
import { httpsCallable } from 'firebase/functions';
import { ArrowLeft, BookmarkPlus, Loader2, CheckCircle, Edit as Edit3, Volume2, Square } from 'lucide-react';
import MarkdownMessage from './MarkdownMessage';
import { functions } from '../config/firebase';
import { playGermanAudio, stopCurrentAudio } from '../services/aiAudioService';
import { captureGrammarErrorToSrs } from '../services/srsBridgeService';
import { recordSkillEvidence, scrollInputIntoView } from '../utils/helpers';
import { countValidGermanWords } from '../utils/realTelemetryEngine';
import { getTechnicalSpecialtyById } from '../utils/skillPyramidEngine';
import { extractEmailCorrectionsForSrs } from '../utils/pyramidToolsEngine';

const CONSIGNAS_BY_LEVEL = {
  A1: [
    { de: "Ihre Freundin Anna hat Geburtstag. Schreiben Sie eine E-Mail: Gratulation? Wann besuchen? Geschenk? (Schreiben Sie ca. 30 Wörter)", es: "Tu amiga Anna cumple años. Escribe un correo: ¿Felicitación? ¿Cuándo la visitas? ¿Regalo? (Escribe aprox. 30 palabras)" },
    { de: "Sie machen am Wochenende einen Ausflug. Schreiben Sie eine E-Mail an Ihren Freund: Wohin? Wann treffen? Was mitbringen? (Schreiben Sie ca. 30 Wörter)", es: "Harás una excursión el fin de semana. Escribe un correo a tu amigo: ¿A dónde? ¿Cuándo encontrarse? ¿Qué llevar? (Escribe aprox. 30 palabras)" },
    { de: "Sie möchten am Samstag eine Party machen. Schreiben Sie eine E-Mail an Ihre Freunde: Einladung? Wann und wo? Essen und Getränke? (Schreiben Sie ca. 30 Wörter)", es: "Quieres hacer una fiesta el sábado. Escribe a tus amigos: ¿Invitación? ¿Cuándo y dónde? ¿Comida y bebida? (Escribe aprox. 30 palabras)" }
  ],
  A2: [
    { de: "Puente A2/DTZ (Formal): Sie können am Dienstag nicht zum Termin im Bürgeramt kommen. Schreiben Sie eine formelle E-Mail an Frau Weber: Warum schreiben Sie? Entschuldigung? Neuer Termin am Donnerstag? (ca. 45 Wörter)", es: "No puedes asistir el martes a tu cita en el registro ciudadano. Escribe un correo formal a Frau Weber: Motivo, disculpa y nueva propuesta el jueves (~45 palabras)." },
    { de: "Puente A2/DTZ (Vivienda): Die Heizung in Ihrer Wohnung funktioniert nicht. Schreiben Sie an die Hausverwaltung: Seit wann ist das Problem? Wann sind Sie zu Hause? Bitte um schnelle Reparatur (ca. 45 Wörter)", es: "La calefacción de tu piso no funciona. Escribe a la administración: ¿Desde cuándo falla? ¿Cuándo estás en casa? Solicita reparación (~45 palabras)." },
    { de: "Puente A2/DTZ (Semiformal): Sie arbeiten im Lager/Technik-Team und haben am Freitag eine Einladung zum Team-Essen bekommen. Schreiben Sie an Ihre Kollegin Laura: Zusage? Was bringen Sie mit? Wann kommen Sie? (ca. 45 Wörter)", es: "Recibiste una invitación para una comida de equipo el viernes. Escribe a tu compañera Laura confirmando asistencia, hora y qué llevas (~45 palabras)." }
  ],
  B1: [
    {
      de: "B1+ Ensayo Largo (120–200 Wörter): Schreiben Sie einen ausführlichen Bericht oder eine Stellungnahme zum Thema „Arbeitsalltag und Weiterbildung in Deutschland“: 1) Welche Erfahrungen haben Sie bisher gesammelt? 2) Was fällt Ihnen sprachlich oder organisatorisch leicht bzw. schwer? 3) Welche konkreten Pläne haben Sie für die nächsten sechs Monate? Verwenden Sie Nebensätze (weil, obwohl, damit). Umfang: 120–200 Wörter.",
      es: "Redacción larga B1 (120–200 palabras): Experiencia laboral/formativa en Alemania, retos reales y plan para los próximos 6 meses usando conectores (weil, obwohl, damit)."
    },
    {
      de: "B1+ Beschwerde / Sachverhalt (120–200 Wörter): In Ihrer Mietwohnung gibt es seit zwei Wochen Probleme mit der Warmwasserversorgung und einer fehlerhaften Nebenkostenabrechnung. Schreiben Sie einen strukturierten formellen Brief an die Hausverwaltung: Schilderung der Situation, Fristsetzung (zwei Wochen), Terminvorschlag für den Techniker im Keller/Technikraum. Umfang: 120–200 Wörter.",
      es: "Carta formal extensa B1 (120–200 palabras): Reclamación estructurada a la administración por agua caliente y gastos comunitarios, fijando plazo y cita técnica interior."
    }
  ]
};

const SPECIALTY_ESSAY_PROMPTS = {
  elektro_solar: {
    de: "B1+ Fachtext Indoor (120–200 Wörter): Beschreiben Sie für einen Kunden oder die Bauleitung einen kompletten Arbeitstag im Technikraum: Vorbereitung am Zählerschrank, die fünf VDE-Sicherheitsregeln (Stromkreis freischalten), Anschluss von Wechselrichter, Batteriespeicher und Wallbox im Innenbereich sowie die Messung mit dem Multimeter und das Übergabegespräch. Umfang: 120–200 Wörter.",
    es: "Informe técnico B1+ Indoor Solar (120–200 palabras): Describe una jornada completa en cuarto técnico interior (Zählerschrank, VDE, Wechselrichter, Speicher, Wallbox y medición)."
  },
  auto_stvo: {
    de: "B1+ Fachtext Auto/StVO (120–200 Wörter): Schreiben Sie einen ausführlichen Werkstattbericht oder eine Stellungnahme zur Verkehrssicherheit auf deutschen Straßen: Fahrzeugcheck, Winterreifen, Abstand, Geschwindigkeitsbegrenzung und Kommunikation mit der Werkstatt. Umfang: 120–200 Wörter.",
    es: "Informe extenso B1+ Auto/StVO (120–200 palabras): Revisión vehicular, normativa StVO, seguridad vial y trato con taller."
  },
  post_bank: {
    de: "B1+ Fachtext Post/Bank (120–200 Wörter): Verfassen Sie ein ausführliches Schreiben an Ihre Bank über eine Kontoumstellung, einen Dauerauftrag und unklare Gebühren. Erklären Sie Ihr Anliegen sachlich und bitten Sie um schriftliche Bestätigung. Umfang: 120–200 Wörter.",
    es: "Carta extensa B1+ Post/Bank (120–200 palabras): Solicitud detallada sobre cambio de cuenta, orden permanente y comisiones bancarias."
  },
  gesundheit: {
    de: "B1+ Fachtext Gesundheit (120–200 Wörter): Schreiben Sie einen ausführlichen Bericht über einen Arzt- und Apothekenbesuch oder ein Gespräch mit der Krankenkasse: Symptome, Diagnose, Therapieplan und Rückfragen zur Kostenübernahme. Umfang: 120–200 Wörter.",
    es: "Relato/solicitud extensa B1+ Salud (120–200 palabras): Consulta médica, indicaciones de farmacia y reembolso con la Krankenkasse."
  },
  schule_beruf: {
    de: "B1+ Fachtext Beruf & Amt (120–200 Wörter): Schreiben Sie ein Motivations- und Rückmeldeschreiben für ein Vorstellungsgespräch oder einen Termin beim Amt: Qualifikation, bisherige Praxis, familiäre Organisation (Kita/Schule) und nächste Schritte. Umfang: 120–200 Wörter.",
    es: "Texto extenso B1+ Trabajo & Burocracia (120–200 palabras): Presentación profesional, experiencia, conciliación familiar y siguientes pasos."
  },
  it_digital: {
    de: "B1+ Fachtext IT & Digital (120–200 Wörter): Verfassen Sie eine ausführliche Ticket-Dokumentation über eine Netzwerkstörung im Büro, die Fehlersuche (Router, Zugang, Neustart) und Präventionsmaßnahmen für das Team. Umfang: 120–200 Wörter.",
    es: "Documentación extensa B1+ IT (120–200 palabras): Reporte de incidencia de red, diagnóstico paso a paso y medidas preventivas."
  }
};

const EVALUATION_STEPS = [
  { icon: "📋", text: "Auditando el cumplimiento de los 3 Leitpunkte..." },
  { icon: "🎩", text: "Verificando registro y formalidad (du vs. Sie, Anrede y Gruß)..." },
  { icon: "📐", text: "Revisando gramática (V2, Nebensätze, mayúsculas, casos)..." },
  { icon: "📊", text: "Comprobando extensión orientativa del nivel seleccionado..." }
];

const extractModelEmail = (evalText) => {
  if (!evalText || typeof evalText !== "string") return null;
  const match = evalText.match(/###\s*[^\n]*(?:Correo Modelo|Muster-E-Mail)[^\n]*\n+([\s\S]*?)(?:\n###|$)/i);
  if (!match || !match[1]) return null;

  const rawContent = match[1].trim();
  const cleanedLines = rawContent
    .split("\n")
    .map(line => line.replace(/^\s*>\s?/, "").trim())
    .filter(line => line.length > 0 && !line.startsWith("[") && !line.startsWith("(") && !line.toLowerCase().includes("escribe aquí"));

  const modelText = cleanedLines.join("\n").trim();
  return modelText.length > 10 ? modelText : null;
};

const EmailSimulator = ({
  initialText,
  initialLevel = 'A1',
  technicalSpecialty = 'elektro_solar',
  onEssayEvaluated,
  onExit,
}) => {
  const textareaId = useId();
  const resolvedInitialLevel = ['A1', 'A2', 'B1'].includes(initialLevel) ? initialLevel : 'A1';
  const [cefrLevel, setCefrLevel] = useState(resolvedInitialLevel);
  const [text, setText] = useState(initialText || "");
  const [evaluation, setEvaluation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isPlayingModelAudio, setIsPlayingModelAudio] = useState(false);
  const [consignaIdx, setConsignaIdx] = useState(0);
  const [srsSavedMsg, setSrsSavedMsg] = useState(null);

  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);

  const currentList = useMemo(() => {
    if (cefrLevel !== 'B1') return CONSIGNAS_BY_LEVEL[cefrLevel] || CONSIGNAS_BY_LEVEL.A1;
    const specPrompt =
      SPECIALTY_ESSAY_PROMPTS[technicalSpecialty] || SPECIALTY_ESSAY_PROMPTS.elektro_solar;
    return [specPrompt, ...CONSIGNAS_BY_LEVEL.B1];
  }, [cefrLevel, technicalSpecialty]);
  const consigna = currentList[consignaIdx % currentList.length];

  useEffect(() => {
    return () => {
      stopCurrentAudio();
    };
  }, []);

  useEffect(() => {
    let stepInterval;
    let progressInterval;

    if (loading) {
      stepInterval = setInterval(() => {
        setCurrentStep((prev) => (prev < EVALUATION_STEPS.length - 1 ? prev + 1 : prev));
      }, 2500);

      progressInterval = setInterval(() => {
        setProgress((prev) => (prev < 95 ? prev + 5 : prev));
      }, 400);
    }

    return () => {
      clearInterval(stepInterval);
      clearInterval(progressInterval);
    };
  }, [loading]);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  const getWordCountStatus = (count) => {
    const isB1 = cefrLevel === 'B1';
    const isA2 = cefrLevel === 'A2';
    const minOpt = isB1 ? 120 : isA2 ? 35 : 20;
    const maxOpt = isB1 ? 220 : isA2 ? 65 : 38;
    const targetWordLabel = isB1 ? '120–200' : isA2 ? '~45' : '~30';

    if (count === 0) {
      return {
        dotClass: "bg-slate-400",
        badgeClass: "bg-slate-100 text-slate-600 border-slate-300",
        label: `0 / ${targetWordLabel} palabras`,
        hint: `Meta ${isB1 ? 'Pirámide B1+ Ensayo' : isA2 ? 'Puente A2/DTZ' : 'Goethe A1'}: ${targetWordLabel} palabras (${minOpt}-${maxOpt})`
      };
    }
    if (count < minOpt) {
      return {
        dotClass: "bg-rose-500",
        badgeClass: "bg-amber-50 text-rose-700 border-rose-300",
        label: `${count} palabras`,
        hint: `Faltan palabras — Mínimo recomendado (${cefrLevel}): ${minOpt}-${maxOpt} palabras`
      };
    }
    if (count <= maxOpt) {
      return {
        dotClass: "bg-emerald-500",
        badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
        label: `${count} palabras`,
        hint: `Longitud óptima ${isB1 ? 'B1+ Ensayo' : isA2 ? 'A2/DTZ' : 'Goethe A1'} (${targetWordLabel} palabras)`
      };
    }
    return {
      dotClass: "bg-amber-500",
      badgeClass: "bg-blue-50 text-amber-800 border-amber-300",
      label: `${count} palabras`,
      hint: "Texto extenso — Revisa no cometer errores extra"
    };
  };

  const handleSwitchLevel = (nextLevel) => {
    if (nextLevel === cefrLevel) return;
    stopCurrentAudio();
    setIsPlayingModelAudio(false);
    setCefrLevel(nextLevel);
    setConsignaIdx(0);
    setEvaluation(null);
    setSrsSavedMsg(null);
  };

  const cambiarTema = () => {
    stopCurrentAudio();
    setIsPlayingModelAudio(false);
    setConsignaIdx((prev) => (prev + 1) % currentList.length);
    setEvaluation(null);
    setSrsSavedMsg(null);
  };

  const handlePlayModelAudio = (modelText) => {
    if (isPlayingModelAudio) {
      stopCurrentAudio();
      setIsPlayingModelAudio(false);
      return;
    }
    setIsPlayingModelAudio(true);
    playGermanAudio(modelText, {
      type: "sentence",
      voice: "Charon",
      onEnd: () => setIsPlayingModelAudio(false),
      onError: () => setIsPlayingModelAudio(false)
    });
  };

  const evaluateEmail = async () => {
    if (!text.trim()) return;
    if (countValidGermanWords(text) < 12) {
      setEvaluation('⚠️ Escribe al menos **12 palabras válidas en alemán** para evaluar tu redacción.');
      return;
    }
    stopCurrentAudio();
    setIsPlayingModelAudio(false);
    setCurrentStep(0);
    setProgress(0);
    setLoading(true);
    setEvaluation(null);
    setSrsSavedMsg(null);
    try {
      if (!functions) throw new Error("Firebase functions not initialized");
      const evaluateEmailFn = httpsCallable(functions, 'evaluateEmail');
      const result = await evaluateEmailFn({
        textoCorreo: text,
        consignaExamen: consigna.de,
        cefrLevel
      }).catch(err => {
        console.warn("Petición abortada/fallida al cambiar de vista:", err);
        throw err;
      });
      const outputText = result.data?.output || result.data;
      if (outputText) {
        setEvaluation(outputText);
        const pctMatch = String(outputText).match(/(\d{1,3})\s*%/);
        const ptsMatch = String(outputText).match(/(\d{1,2})\s*\/\s*15/);
        const rawScore = Number(result.data?.score);
        const derivedAcc = Number.isFinite(rawScore) && rawScore > 0
          ? (rawScore <= 15 ? Math.round((rawScore / 15) * 100) : Math.round(rawScore))
          : ptsMatch
            ? Math.round((Number(ptsMatch[1]) / 15) * 100)
            : pctMatch
              ? Number(pctMatch[1])
              : 78;
        const clampedAcc = Math.max(0, Math.min(100, derivedAcc));
        recordSkillEvidence('writing', {
          accuracyPct: clampedAcc,
          weight: cefrLevel === 'B1' ? 2 : 1,
          countDaily: true,
        }).catch(() => {});
        if (cefrLevel === 'B1') {
          onEssayEvaluated?.({ wordCount, level: 'B1', accuracyPct: clampedAcc });
        }
      } else {
        throw new Error("No feedback received");
      }
    } catch (e) {
      console.error("Function Evaluation failed, falling back to local:", e);
      const words = text.trim().split(/\s+/);
      const currentCount = words.length;
      const hasSalutation = /hallo|liebe|lieber|sehr geehrte|guten/i.test(text);
      const hasClosing = /grüße|gruß|tschüss|bis bald/i.test(text);
      let feedback = "> ℹ️ *Modo sin conexión: revisión estructural básica en tu dispositivo (sin conexión con el tutor de IA).*\n\n### 1. 📋 Revisión de los 3 Leitpunkte (Puntos de Contenido)\n";
      if (hasSalutation && hasClosing) {
        feedback += "- **Punto 1:** Cumplido ✅ (Saludo y apertura comunicativa claros).\n";
        feedback += "- **Punto 2:** Parcialmente cumplido ⚠️ (Revisa responder detalladamente a los temas pedidos).\n";
        feedback += "- **Punto 3:** Cumplido ✅ (Cierre y despedida incluidos).\n";
      } else {
        feedback += "- **Punto 1:** Parcialmente cumplido ⚠️ (Falta saludo inicial adecuado al destinatario).\n";
        feedback += "- **Punto 2:** Parcialmente cumplido ⚠️ (Asegúrate de cubrir los 3 temas requeridos).\n";
        feedback += "- **Punto 3:** No cumplido ❌ (Falta fórmula de despedida).\n";
      }
      feedback += "\n### 2. 🎩 Registro y Formalidad (du vs. Sie)\n";
      if (hasSalutation && hasClosing) {
        feedback += "- ✅ Registro coherente con el destinatario del ejercicio.\n";
      } else {
        feedback += "- ❌ **Atención:** Falta un saludo adecuado (ej. *Liebe/Lieber...* o *Sehr geehrte/r...*) o una despedida.\n";
      }
      feedback += "- **Regla ortográfica:** En alemán las fórmulas de despedida (*Viele Grüße*) **NUNCA llevan coma** al final.\n";
      feedback += "\n### 3. 📐 Gramática y Vocabulario A1\n";
      feedback += "- **Posición del Verbo (V2):** Comprueba que el verbo conjugado esté en la segunda posición en oraciones enunciativas.\n";
      feedback += "- **Sustantivos con Mayúscula (Großschreibung):** Escribe siempre todos los sustantivos con mayúscula inicial.\n";
      feedback += "\n### 4. 📊 Conteo de Palabras y Extensión Orientativa\n";
      if (currentCount >= 20 && currentCount <= 38) {
        feedback += `✅ Excelente extensión. Has escrito **${currentCount} palabras** (longitud óptima Goethe A1: ~30 palabras, rango ideal 20-38).\n`;
      } else if (currentCount < 20) {
        feedback += `⚠️ Tu texto es un poco corto (**${currentCount} palabras**). Faltan palabras — el mínimo recomendado es 25-30 palabras (faltan ${20 - currentCount} para alcanzar el rango óptimo).\n`;
      } else {
        feedback += `⚠️ Tu texto es extenso (**${currentCount} palabras**). Revisa no cometer errores extra; en A1 la longitud óptima ronda las ~30 palabras.\n`;
      }
      feedback += "\n### 🌟 Correo Modelo Ideal (Muster-E-Mail A1)\n";
      feedback += "> Hallo Anna,\n";
      feedback += "> herzlichen Glückwunsch zum Geburtstag! Ich besuche dich am Samstag um 15 Uhr. Ich bringe einen Kuchen mit.\n";
      feedback += "> Viele Grüße\n";
      feedback += "> Markus\n";
      setEvaluation(feedback);
    } finally {
      setLoading(false);
    }
  };

  const wordStatus = getWordCountStatus(wordCount);
  const activeSpecialtyLabel = getTechnicalSpecialtyById(technicalSpecialty).shortLabel;
  const extractedSrsCorrections = useMemo(
    () => (evaluation ? extractEmailCorrectionsForSrs(evaluation, text) : []),
    [evaluation, text]
  );

  const handleSaveEmailErrorsToSrs = async () => {
    if (extractedSrsCorrections.length === 0) return;
    let savedCount = 0;
    for (const item of extractedSrsCorrections) {
      const card = await captureGrammarErrorToSrs({
        userUtteranceDe: item.userUtteranceDe,
        correctedDe: item.correctedDe,
        errorCategory: item.errorCategory,
        explanationEs: item.explanationEs,
        axis: cefrLevel === 'B1' ? 'work' : 'general',
        source: 'pyramid_lab',
        sourceRef: `email_${cefrLevel.toLowerCase()}`,
      });
      if (card) savedCount += 1;
    }
    setSrsSavedMsg(`${savedCount} correcciones guardadas para repasar.`);
  };

  return (
    <div className="bg-white border-2 border-slate-200 rounded-xl overflow-hidden shadow-sm flex flex-col mb-4 text-left">
      <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-700 text-sm">
          <div className="flex items-center gap-2 flex-wrap">
            {typeof onExit === 'function' && (
              <button
                type="button"
                onClick={() => {
                  stopCurrentAudio();
                  onExit();
                }}
                className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Volver</span>
              </button>
            )}
            <Edit3 size={16} className="text-blue-600" />
            <span>
              Simulador de Redacción (
              {cefrLevel === 'B1'
                ? `B1+ Ensayo · ${activeSpecialtyLabel}`
                : cefrLevel === 'A2'
                  ? 'Puente A2 / DTZ'
                  : 'Goethe A1 Schreiben'}
              )
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div role="tablist" aria-label="Nivel de redacción" className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200">
              {[
                { id: 'A1', label: 'A1' },
                { id: 'A2', label: 'Puente A2/DTZ' },
                { id: 'B1', label: 'B1+ Ensayo (120–200w)' },
              ].map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  role="tab"
                  aria-selected={cefrLevel === lvl.id}
                  onClick={() => handleSwitchLevel(lvl.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors border-b-2 cursor-pointer ${
                    cefrLevel === lvl.id
                      ? 'bg-blue-50 text-blue-700 border-blue-600'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
            <button 
              type="button"
              onClick={cambiarTema}
              className="text-xs bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-800 px-2.5 py-1 rounded font-bold shadow-sm transition-all cursor-pointer"
            >
              Cambiar tema
            </button>
          </div>
        </div>
        <div className="text-sm bg-white p-3 rounded border border-slate-200 flex flex-col gap-1.5 text-left">
          <p className="font-bold text-slate-800 leading-relaxed" lang="de">
            {consigna.de}
          </p>
          <p className="text-xs text-slate-500 italic font-medium leading-relaxed border-t border-slate-100 pt-1.5">
            {consigna.es}
          </p>
        </div>
      </div>
      <label htmlFor={textareaId} className="sr-only">
        Escribe tu correo en alemán
      </label>
      <textarea 
        id={textareaId}
        className="w-full p-4 h-40 focus:outline-none focus:bg-yellow-50/30 text-slate-700 font-medium resize-none transition-colors" 
        placeholder="Escribe tu correo aquí en alemán..." 
        value={text} 
        onChange={e => setText(e.target.value)}
        onFocus={scrollInputIntoView}
      ></textarea>
      <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="text-slate-500">Wortanzahl (Longitud):</span>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono font-bold transition-all border ${wordStatus.badgeClass}`}>
            <span className={`inline-block w-2 h-2 rounded-full ${wordStatus.dotClass}`} aria-hidden="true" />
            {wordStatus.label}
          </span>
          <span className="text-[11px] text-slate-500 italic">
            {wordStatus.hint}
          </span>
        </div>

        <button 
          onClick={evaluateEmail} 
          disabled={loading || !text.trim()} 
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-bold text-sm shadow flex items-center justify-center gap-2 transition-all disabled:opacity-50 shrink-0"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>Examinando...</span>
            </>
          ) : (
            <>
              <CheckCircle size={16} />
              <span>Evaluar Correo</span>
            </>
          )}
        </button>
      </div>

      {/* 🚀 OVERLAY DE CARGA ANIMADA (Scanner Goethe) */}
      {loading && (
        <div className="p-5 sm:p-6 bg-slate-900 text-white rounded-2xl border border-amber-500/40 shadow-xl space-y-5 animate-in fade-in zoom-in-95 duration-300 mx-3 my-4">
          
          {/* Cabecera del Escáner */}
          <div className="flex justify-between items-center border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
              </span>
              <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-400 font-mono">
                Evaluando redacción con IA...
              </span>
            </div>
            <span className="text-xs text-slate-400 font-mono">{progress}%</span>
          </div>

          {/* Mensaje Dinámico de Análisis */}
          <div className="flex items-center gap-3 p-3 bg-slate-800/80 rounded-xl border border-slate-700">
            <span className="text-xl animate-bounce">{EVALUATION_STEPS[currentStep].icon}</span>
            <span className="text-xs sm:text-sm font-semibold text-slate-200">
              {EVALUATION_STEPS[currentStep].text}
            </span>
          </div>

          {/* Barra de Progreso Neón */}
          <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
            <div 
              className="bg-gradient-to-r from-amber-500 to-emerald-400 h-full transition-all duration-300 rounded-full"
              style={{ width: `${progress}%` }}
            ></div>
          </div>

          {/* Micro-Tip Goethe durante la espera */}
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-300/90 italic leading-snug">
            💡 <strong>Goethe Tip:</strong> ¿Sabías que en el saludo formal 'Sehr geehrte Frau...' siempre va coma al final y la siguiente línea empieza en minúscula?
          </div>
        </div>
      )}

      {evaluation && (
        <div className="p-4 bg-blue-50/70 border-t-2 border-blue-200 animate-in slide-in-from-top-2 space-y-4">
          <p className="text-[11px] font-medium text-slate-700 bg-white border border-blue-200 rounded-lg px-3 py-2">
            Corrección orientativa asistida por IA (no constituye una calificación oficial).
          </p>
          {(() => {
            const modelEmail = extractModelEmail(evaluation);
            if (!modelEmail) return null;
            return (
              <div className="p-4 bg-white border-2 border-purple-200 rounded-xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 bg-purple-600 text-white rounded-lg shadow-sm shrink-0 mt-0.5">
                    <Volume2 size={20} className={isPlayingModelAudio ? "animate-pulse" : ""} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 text-sm">🌟 Correo Modelo Ideal</span>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full uppercase tracking-wider">
                        Voz sintética A1
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 italic line-clamp-2 leading-relaxed">
                      "{modelEmail.replace(/\n+/g, ' ')}"
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => handlePlayModelAudio(modelEmail)}
                  className={`px-4 py-2.5 rounded-lg font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition-all shrink-0 ${
                    isPlayingModelAudio
                      ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                      : 'bg-purple-600 hover:bg-purple-700 text-white'
                  }`}
                  title={isPlayingModelAudio ? "Detener pronunciación" : "Escuchar Correo Modelo en alemán"}
                >
                  {isPlayingModelAudio ? (
                    <>
                      <Square size={14} fill="currentColor" /> Detener Audio
                    </>
                  ) : (
                    <>
                      <Volume2 size={14} /> Escuchar Correo Modelo
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          <MarkdownMessage text={evaluation} />

          {extractedSrsCorrections.length > 0 && (
            <div className="pt-2 border-t border-blue-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSaveEmailErrorsToSrs}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BookmarkPlus size={15} aria-hidden="true" />
                <span>Guardar errores de corrección para repasar ({extractedSrsCorrections.length})</span>
              </button>
              {srsSavedMsg && (
                <span className="text-xs font-bold text-emerald-700" aria-live="polite">
                  {srsSavedMsg}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default EmailSimulator;
