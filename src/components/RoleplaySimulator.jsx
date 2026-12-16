import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Sparkles, X } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import ConversationThread from './chat/ConversationThread';
import ComposerBar from './chat/ComposerBar';
import SessionDiagnosticCard from './chat/SessionDiagnosticCard';
import CallModeStage from './chat/CallModeStage';
import { playGermanAudio, stopCurrentAudio } from '../services/aiAudioService';
import { API_ENDPOINTS } from '../config/apiEndpoints';
import { functions } from '../config/firebase';
import { ROLEPLAY_AXES, roleplayScenariosCatalog } from '../data/roleplayScenarios';
import {
  CALL_IMMERSION_RELOCATION_SCENARIOS,
  RELOCATION_AXIS_META,
} from '../data/callImmersionMissions';
import { recordSkillEvidence, scrollInputIntoView } from '../utils/helpers';
import { countValidGermanWords, isValidGermanWritingInput } from '../utils/realTelemetryEngine';
import { captureConversationBundle } from '../services/srsBridgeService';
import { readSseJsonStream } from '../utils/sseStreamReader';

const PostCallMicroDrillModal = lazy(() => import('./chat/PostCallMicroDrillModal'));

const DEFAULT_MISSIONS = [
  { id: 'm1', titleEs: 'Saludar y abrir la conversación en alemán' },
  { id: 'm2', titleEs: 'Responder con una estructura A1 completa' },
  { id: 'm3', titleEs: 'Confirmar el cierre o despedirte con cortesía' },
];

const DEFAULT_SUGGESTIONS = [
  { de: 'Guten Tag! Wie geht es Ihnen?', es: '¡Buenos días! ¿Cómo está usted?', grammarTag: 'Sie' },
  { de: 'Können Sie das bitte wiederholen?', es: '¿Puede repetir eso, por favor?', grammarTag: 'A1' },
  { de: 'Vielen Dank und auf Wiedersehen!', es: '¡Muchas gracias y hasta la vista!', grammarTag: 'Cierre' },
];

const ALL_ROLEPLAY_SCENARIOS = [
  ...CALL_IMMERSION_RELOCATION_SCENARIOS,
  ...roleplayScenariosCatalog,
];

const RoleplaySimulator = ({
  onExit,
  initialMode = 'roleplay',
  initialScenarioId = null,
  onOpenRecommendedLab = null,
  onRegisterBackHandler = null,
}) => {
  const initialMatchedScenario = useMemo(
    () =>
      initialScenarioId
        ? ALL_ROLEPLAY_SCENARIOS.find((s) => s.id === initialScenarioId) || null
        : null,
    [initialScenarioId]
  );

  const [selectedAxis, setSelectedAxis] = useState(() =>
    initialMode === 'call' && !initialMatchedScenario ? 'relocation' : 'all'
  );
  const [scenario, setScenario] = useState(() => initialMatchedScenario);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isBlurting, setIsBlurting] = useState(
    () => Boolean(initialMatchedScenario && initialMode !== 'call' && initialMode !== 'phrase')
  );
  const [blurtInput, setBlurtInput] = useState('');
  const [playingMsgIndex, setPlayingMsgIndex] = useState(null);
  const [playingSuggestionText, setPlayingSuggestionText] = useState(null);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [suggestions, setSuggestions] = useState(
    () => initialMatchedScenario?.starterSuggestions || []
  );
  const [missionsStatus, setMissionsStatus] = useState(() =>
    initialMatchedScenario
      ? (initialMatchedScenario.missions || DEFAULT_MISSIONS).map((m) => ({
          id: m.id,
          titleEs: m.titleEs,
          completed: false,
          evidenceDe: '',
        }))
      : []
  );
  const [isDiagnosticOpen, setIsDiagnosticOpen] = useState(false);
  const [isAnalyzingDiagnostic, setIsAnalyzingDiagnostic] = useState(false);
  const [diagnosticData, setDiagnosticData] = useState(null);
  const [isMicroDrillOpen, setIsMicroDrillOpen] = useState(false);
  const [savedDiagnosticToSrs, setSavedDiagnosticToSrs] = useState(false);
  const chatEndRef = useRef(null);
  const streamAbortRef = useRef(null);

  const combinedAxes = useMemo(
    () => [ROLEPLAY_AXES[0], RELOCATION_AXIS_META, ...ROLEPLAY_AXES.slice(1)],
    []
  );

  const handleHardwareBack = useCallback(() => {
    if (isMicroDrillOpen) {
      setIsMicroDrillOpen(false);
      return true;
    }
    if (isDiagnosticOpen) {
      setIsDiagnosticOpen(false);
      return true;
    }
    return false;
  }, [isMicroDrillOpen, isDiagnosticOpen]);

  useEffect(() => {
    if (!onRegisterBackHandler) return undefined;
    return onRegisterBackHandler(handleHardwareBack);
  }, [onRegisterBackHandler, handleHardwareBack]);

  useEffect(() => {
    return () => {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }
      stopCurrentAudio();
    };
  }, []);

  const handlePlayAudio = (text, idx) => {
    if (playingMsgIndex === idx) {
      stopCurrentAudio();
      setPlayingMsgIndex(null);
      return;
    }
    if (!text) return;
    setPlayingMsgIndex(idx);
    setPlayingSuggestionText(null);
    playGermanAudio(text, {
      type: 'dialogue',
      voice: 'Charon',
      onEnd: () => setPlayingMsgIndex(null),
      onError: () => setPlayingMsgIndex(null),
    });
  };

  const handlePlaySuggestionAudio = (textDe) => {
    if (!textDe) return;
    if (playingSuggestionText === textDe) {
      stopCurrentAudio();
      setPlayingSuggestionText(null);
      return;
    }
    setPlayingMsgIndex(null);
    setPlayingSuggestionText(textDe);
    playGermanAudio(textDe, {
      type: 'dialogue',
      voice: 'Charon',
      onEnd: () => setPlayingSuggestionText(null),
      onError: () => setPlayingSuggestionText(null),
    });
  };

  const filteredScenarios = useMemo(() => {
    if (selectedAxis === 'all') return ALL_ROLEPLAY_SCENARIOS;
    return ALL_ROLEPLAY_SCENARIOS.filter((s) => s.axis === selectedAxis);
  }, [selectedAxis]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const streamRoleplayTurn = async (conversationHistory, scen, prevMissions, turnOptions = {}) => {
    const {
      audioPayload = null,
      signal = null,
      onReplyDeReady = null,
      onTranscriptResolved = null,
    } = turnOptions;
    let activeController = null;
    let activeSignal = signal;
    if (!activeSignal) {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
      }
      activeController = new AbortController();
      streamAbortRef.current = activeController;
      activeSignal = activeController.signal;
    }

    const currentUser = getAuth().currentUser;
    const idToken = currentUser ? await currentUser.getIdToken().catch(() => '') : '';
    const response = await fetch(API_ENDPOINTS.ROLEPLAY, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      signal: activeSignal,
      body: JSON.stringify({
        historialConversacion: conversationHistory,
        escenario: scen.prompt,
        responseFormat: 'roleplay_v2',
        action: 'turn',
        missions: scen.missions || DEFAULT_MISSIONS,
        previousMissionsStatus: prevMissions,
        ...(audioPayload?.audioBase64
          ? {
              audioBase64: audioPayload.audioBase64,
              audioMimeType: audioPayload.audioMimeType || 'audio/mp4',
            }
          : {}),
      }),
    });
    if (!response.ok) throw new Error('Failed to connect to Roleplay');

    let legacyText = '';
    let emittedReplyDeOnce = false;

    setMessages((prev) => [
      ...prev,
      { role: 'model', parts: [{ text: '' }], structuredMeta: null },
    ]);
    setLoading(false);

    try {
      await readSseJsonStream(response, {
        signal: activeSignal,
        onEvent: (data) => {
          if (data.type === 'reply_de_ready' && data.replyDe) {
            if (!emittedReplyDeOnce) {
              emittedReplyDeOnce = true;
              onReplyDeReady?.(data.replyDe);
            }
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0) {
                updated[lastIdx] = {
                  role: 'model',
                  parts: [{ text: data.replyDe }],
                  structuredMeta: { ...(updated[lastIdx].structuredMeta || {}), replyDe: data.replyDe },
                };
              }
              return updated;
            });
          } else if (data.type === 'roleplay_turn_v2' && data.payload) {
            const p = data.payload;
            const replyText = (p.replyDe || '').replace(/\*\*/g, '');
            if (p.userTranscriptDe) {
              onTranscriptResolved?.(p.userTranscriptDe);
            }
            if (replyText && !emittedReplyDeOnce) {
              emittedReplyDeOnce = true;
              onReplyDeReady?.(replyText);
            }
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0) {
                updated[lastIdx] = {
                  role: 'model',
                  parts: [{ text: replyText }],
                  structuredMeta: {
                    replyDe: replyText,
                    translationEs: p.translationEs || '',
                    grammarCorrections: Array.isArray(p.grammarCorrections) ? p.grammarCorrections : [],
                    suggestedReplies: Array.isArray(p.suggestedReplies) ? p.suggestedReplies : [],
                  },
                };
              }
              return updated;
            });
            if (Array.isArray(p.suggestedReplies) && p.suggestedReplies.length > 0) {
              setSuggestions(p.suggestedReplies);
            }
            if (Array.isArray(p.missionsStatus) && p.missionsStatus.length > 0) {
              setMissionsStatus((prev) =>
                (scen.missions || DEFAULT_MISSIONS).map((m, i) => {
                  const found = p.missionsStatus.find((ms) => ms.id === m.id) || p.missionsStatus[i];
                  const old = prev.find((om) => om.id === m.id);
                  return {
                    id: m.id,
                    titleEs: m.titleEs,
                    completed: Boolean(old?.completed) || Boolean(found?.completed),
                    evidenceDe: found?.evidenceDe || old?.evidenceDe || '',
                  };
                })
              );
            }
          } else if (data.text) {
            legacyText += data.text;
            const cleanedText = legacyText.replace(/\*\*/g, '');
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0) {
                updated[lastIdx] = {
                  role: 'model',
                  parts: [{ text: cleanedText }],
                };
              }
              return updated;
            });
          }
        },
      });
    } finally {
      if (activeController && streamAbortRef.current === activeController) {
        streamAbortRef.current = null;
      }
    }
  };

  const startScenario = async (scen) => {
    stopCurrentAudio();
    setPlayingMsgIndex(null);
    setScenario(scen);
    setMessages([]);
    setLoading(true);
    const initialMsgs = [
      {
        role: 'user',
        parts: [{ text: 'Hola, inicia la simulación según las instrucciones.' }],
      },
    ];
    try {
      await streamRoleplayTurn(initialMsgs, scen, []);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setMessages([
        {
          role: 'model',
          parts: [{ text: 'Entschuldigung, es gibt ein Verbindungsproblem. (Error de conexión).' }],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectScenario = (scen) => {
    stopCurrentAudio();
    setPlayingMsgIndex(null);
    setPlayingSuggestionText(null);
    setScenario(scen);
    setMissionsStatus(
      (scen.missions || DEFAULT_MISSIONS).map((m) => ({
        id: m.id,
        titleEs: m.titleEs,
        completed: false,
        evidenceDe: '',
      }))
    );
    setSuggestions(scen.starterSuggestions || DEFAULT_SUGGESTIONS);
    setShowSuggestions(true);
    setIsDiagnosticOpen(false);
    setDiagnosticData(null);

    if (initialMode === 'call' || initialMode === 'phrase') {
      setIsBlurting(false);
      if (initialMode === 'phrase') {
        startScenario(scen);
      }
    } else {
      setIsBlurting(true);
      setBlurtInput('');
    }
  };

  const submitBlurting = () => {
    if (countValidGermanWords(blurtInput) < 3) return;
    setIsBlurting(false);
    recordSkillEvidence('writing', { accuracyPct: 80, weight: 1, countDaily: true }).catch(() => {});
    startScenario(scenario);
  };

  const sendMessage = async () => {
    if (!input.trim() || !scenario || loading) return;
    stopCurrentAudio();
    setPlayingMsgIndex(null);
    setPlayingSuggestionText(null);

    const trimmed = input.trim();
    const newMsgs = [
      ...messages,
      { role: 'user', parts: [{ text: trimmed }] },
    ];
    setMessages(newMsgs);
    setInput('');
    if (isValidGermanWritingInput(trimmed, 4)) {
      recordSkillEvidence('writing', { accuracyPct: 75, weight: 1, countDaily: true }).catch(() => {});
    }
    setLoading(true);
    try {
      await streamRoleplayTurn(newMsgs, scenario, missionsStatus);
    } catch (e) {
      if (e?.name === 'AbortError') return;
      console.error(e);
      setMessages([
        ...newMsgs,
        {
          role: 'model',
          parts: [{ text: 'Entschuldigung, es gibt ein Verbindungsproblem. (Error de conexión).' }],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSimplifyAiReply = async (lastAiReplyDe, scen) => {
    if (!lastAiReplyDe) return null;
    const currentUser = getAuth().currentUser;
    const idToken = currentUser ? await currentUser.getIdToken().catch(() => '') : '';
    const response = await fetch(API_ENDPOINTS.ROLEPLAY, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        action: 'simplify_german',
        lastAiReplyDe,
        escenario: scen?.prompt || scenario?.prompt || '',
      }),
    });
    if (!response.ok) {
      throw new Error('No se pudo simplificar la frase en alemán.');
    }
    return response.json();
  };

  const buildLocalRoleplayDiagnostic = (localSessionMetrics = null) => {
    const collectedErrors = [];
    messages.forEach((m, idx) => {
      const corrs = m?.structuredMeta?.grammarCorrections || [];
      corrs.forEach((c, cIdx) => {
        collectedErrors.push({
          id: `rp_loc_${idx}_${cIdx}`,
          userAttempt: c.original || '',
          correctedDe: c.corrected || '',
          explanationEs: c.explanationEs || '',
          category: c.category || 'vocabulario',
          userSaidDe: c.original || '',
          naturalDe: c.corrected || '',
          ruleEs: c.explanationEs || '',
        });
      });
    });
    const limitedErrors = collectedErrors.slice(0, 3);
    const completed = missionsStatus.filter((m) => m.completed).length;
    const localFluency =
      localSessionMetrics?.completedTurns > 0
        ? localSessionMetrics.fluencyScore
        : Math.round(55 + (completed / Math.max(1, missionsStatus.length)) * 40);
    const derivedMicroDrills =
      limitedErrors.length > 0
        ? limitedErrors.map((err) => ({
            promptEs: err.explanationEs || 'Repite esta frase natural en alemán',
            targetDe: err.correctedDe || err.userAttempt,
            focusHintEs: err.userAttempt
              ? `En lugar de: "${err.userAttempt}"`
              : 'Pronuncia con ritmo constante',
          }))
        : (scenario?.starterSuggestions || []).slice(0, 3).map((s) => ({
            promptEs: s.es || 'Practica esta expresión clave',
            targetDe: s.de || '',
            focusHintEs: 'Úsala de memoria en tu próxima llamada.',
          }));

    return {
      sessionId: `rp_${scenario?.id || 'scen'}_${Date.now()}`,
      isCallDiagnostic: initialMode === 'call',
      mode: initialMode === 'call' ? 'call' : initialMode === 'phrase' ? 'phrase' : 'roleplay',
      title: scenario?.title || 'Roleplay A1',
      grammarScore: initialMode === 'call' ? Math.max(55, 82 - limitedErrors.length * 10) : undefined,
      fluencyScore: localFluency,
      clarityScore:
        initialMode === 'call'
          ? Math.round(64 + (completed / Math.max(1, missionsStatus.length)) * 30)
          : undefined,
      germanThinkingIndex: localSessionMetrics?.germanThinkingIndex ?? null,
      localMetrics: localSessionMetrics || null,
      strengthEs:
        initialMode === 'call'
          ? 'Te mantuviste respondiendo en alemán con iniciativa durante la llamada.'
          : undefined,
      summaryEs: `Completaste ${completed} de ${missionsStatus.length} misiones en "${scenario?.title}".`,
      missions: missionsStatus,
      errors: collectedErrors,
      microDrills: derivedMicroDrills.filter((d) => d.targetDe),
      recommendedLabId: 'none',
      vocabulary:
        initialMode === 'call'
          ? []
          : (scenario?.targetVocabulary || []).map((v) => ({
              termDe: v.termDe,
              translationEs: v.translationEs,
              exampleDe: v.exampleDe,
            })),
    };
  };

  const handleSaveDiagnosticBundle = async ({ errors = [], vocabulary = [] } = {}) => {
    const res = await captureConversationBundle({
      vocabItems: vocabulary,
      grammarErrors: errors,
      axis: scenario?.axis || 'general',
      source: initialMode === 'call' ? 'voice_call' : initialMode === 'phrase' ? 'dialogue' : 'roleplay',
      sourceRef: scenario?.id || (initialMode === 'call' ? 'call_mode' : 'roleplay'),
    });
    setSavedDiagnosticToSrs(true);
    return res;
  };

  const handleSaveDrillErrors = async () => {
    const errorsForSrs = (diagnosticData?.errors || []).slice(0, 3).map((e) => ({
      userAttempt: e.userAttempt || e.userSaidDe || '',
      correctedDe: e.correctedDe || e.naturalDe || '',
      explanationEs: e.explanationEs || e.ruleEs || '',
      category: e.category || 'vocabulario',
    }));
    if (errorsForSrs.length === 0) return { savedCount: 0 };
    return handleSaveDiagnosticBundle({ errors: errorsForSrs, vocabulary: [] });
  };

  const handleEvaluateAndFinish = async (localSessionMetrics = null) => {
    if (!scenario) return;
    stopCurrentAudio();
    setPlayingMsgIndex(null);
    setSavedDiagnosticToSrs(false);
    setIsMicroDrillOpen(false);
    setIsDiagnosticOpen(true);
    setIsAnalyzingDiagnostic(true);

    try {
      if (initialMode === 'call') {
        const callEvalFn = httpsCallable(functions, 'evaluateCallSession');
        const compactHistory = messages
          .slice(-16)
          .map((m) => ({
            role: m.role === 'user' ? 'user' : 'model',
            text: String(m?.parts?.[0]?.text || '').trim(),
          }))
          .filter((t) => t.text && t.text !== 'Hola, inicia la simulación según las instrucciones.');

        const missionDefs = (scenario.missions || DEFAULT_MISSIONS).slice(0, 3);
        const callRes = await callEvalFn({
          scenarioTitle: scenario.title,
          scenarioLevel: scenario.level || 'A1',
          history: compactHistory,
          missions: missionDefs.map((m) => m.titleEs || m.label || ''),
          previousMissionsStatus: [0, 1, 2].map((i) => Boolean(missionsStatus[i]?.completed)),
          localMetrics: localSessionMetrics || {},
        });

        const data = callRes?.data || {};
        const mergedMissions = missionDefs.map((m, idx) => ({
          id: m.id || `m_${idx}`,
          titleEs: m.titleEs || m.label || '',
          completed: Boolean(missionsStatus[idx]?.completed) || Boolean(data.missionsCompleted?.[idx]),
          evidenceDe: missionsStatus[idx]?.evidenceDe || '',
        }));
        const mappedErrors = (Array.isArray(data.topErrors) ? data.topErrors : []).slice(0, 3).map((err, i) => ({
          id: `call_err_${i}`,
          userAttempt: err.userSaidDe || '',
          correctedDe: err.naturalDe || '',
          explanationEs: err.ruleEs || '',
          category: err.category || 'vocabulario',
          userSaidDe: err.userSaidDe || '',
          naturalDe: err.naturalDe || '',
          ruleEs: err.ruleEs || '',
        }));

        setDiagnosticData({
          sessionId: `call_${scenario.id}_${Date.now()}`,
          isCallDiagnostic: true,
          mode: 'call',
          title: scenario.title,
          grammarScore: data.grammarScore ?? 70,
          fluencyScore:
            localSessionMetrics?.completedTurns > 0 ? localSessionMetrics.fluencyScore : 72,
          clarityScore: data.clarityScore ?? 72,
          germanThinkingIndex: localSessionMetrics?.germanThinkingIndex ?? null,
          localMetrics: localSessionMetrics || null,
          summaryEs: data.summaryEs,
          strengthEs: data.strengthEs,
          missions: mergedMissions,
          errors: mappedErrors,
          microDrills: Array.isArray(data.microDrills) ? data.microDrills.slice(0, 3) : [],
          recommendedLabId: data.recommendedLabId || 'none',
          vocabulary: [],
        });
        if (userTurnsCount >= 1) {
          const avgSpeakScore = Math.round(
            ((Number(data.grammarScore) || 70) + (Number(data.clarityScore) || 72)) / 2
          );
          recordSkillEvidence('speaking', { accuracyPct: avgSpeakScore, weight: 2, countDaily: true }).catch(() => {});
        }
        return;
      }

      const currentUser = getAuth().currentUser;
      const idToken = currentUser ? await currentUser.getIdToken().catch(() => '') : '';
      const response = await fetch(API_ENDPOINTS.ROLEPLAY, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          historialConversacion: messages,
          escenario: scenario.prompt,
          responseFormat: 'roleplay_v2',
          action: 'evaluate_final',
          missions: scenario.missions || DEFAULT_MISSIONS,
          previousMissionsStatus: missionsStatus,
        }),
      });
      if (!response.ok) throw new Error('Roleplay eval error');
      const data = await response.json();
      setDiagnosticData({
        sessionId: `rp_${scenario.id}_${Date.now()}`,
        mode: initialMode === 'phrase' ? 'phrase' : 'roleplay',
        title: scenario.title,
        fluencyScore:
          localSessionMetrics?.completedTurns > 0
            ? localSessionMetrics.fluencyScore
            : data.fluencyScore ?? 75,
        germanThinkingIndex: localSessionMetrics?.germanThinkingIndex ?? null,
        localMetrics: localSessionMetrics || null,
        summaryEs: data.summaryEs,
        nextStepTipEs: data.nextStepTipEs,
        missions: data.missionsStatus || missionsStatus,
        errors: (data.errorsSummary || []).map((err, i) => ({
          id: err.id || `rp_err_${i}`,
          userAttempt: err.userSaid || '',
          correctedDe: err.correctedDe || '',
          translationEs: err.translationEs || '',
          explanationEs: err.explanationEs || '',
          category: err.category || 'vocab',
        })),
        vocabulary: data.vocabularyExtracted || [],
      });
      if (userTurnsCount >= 1) {
        const textWriteAcc = Math.max(0, Math.min(100, Math.round(Number(data.fluencyScore) || 75)));
        recordSkillEvidence('writing', { accuracyPct: textWriteAcc, weight: 2, countDaily: true }).catch(() => {});
      }
    } catch {
      setDiagnosticData(buildLocalRoleplayDiagnostic(localSessionMetrics));
    } finally {
      setIsAnalyzingDiagnostic(false);
    }
  };

  const userTurnsCount = messages.filter(
    (m) => m.role === 'user' && m?.parts?.[0]?.text !== 'Hola, inicia la simulación según las instrucciones.'
  ).length;

  const completedMissionsCount = missionsStatus.filter((m) => m.completed).length;

  if (!scenario) {
    return (
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8 max-w-3xl mx-auto mt-4 sm:mt-8 animate-in fade-in zoom-in duration-300 relative">
        <button
          type="button"
          onClick={() => {
            stopCurrentAudio();
            onExit();
          }}
          className="absolute top-4 right-4 flex items-center gap-2 text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-lg transition font-bold shadow-sm cursor-pointer"
        >
          <X size={18} /> Salir
        </button>
        <div className="text-center mb-6 mt-6 sm:mt-4">
          <div className="inline-flex bg-purple-100 text-purple-600 p-3 rounded-full mb-4 shadow-sm">
            <Sparkles size={32} aria-hidden="true" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-800">
            {initialMode === 'call' ? 'Llamada simulada con IA (A1–B1)' : 'Simulador de Rol con IA (A1–B1)'}
          </h2>
          <p className="text-slate-600 text-sm sm:text-base mt-2">
            {initialMode === 'call'
              ? 'Elige una situación real para practicar con voz sintética e inteligencia artificial y recibir diagnóstico orientativo.'
              : 'Practica situaciones reales en Alemania con interlocutor IA, objetivos claros y diagnóstico orientativo.'}
          </p>
        </div>

        {/* Filtro de Eje (tabs horizontales en una sola fila sin wrapping) */}
        <div
          role="tablist"
          aria-label="Filtrar escenarios de roleplay por eje"
          className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 mb-5"
        >
          {combinedAxes.map((ax) => {
            const active = selectedAxis === ax.id;
            return (
              <button
                key={ax.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedAxis(ax.id)}
                className={`relative min-h-[44px] px-3 sm:px-4 py-2 text-xs sm:text-sm whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition ${
                  active
                    ? 'text-purple-700 font-bold after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-purple-600'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                <span aria-hidden="true">{ax.emoji}</span>
                <span>{ax.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {filteredScenarios.map((scen) => (
            <button
              key={scen.id}
              type="button"
              onClick={() => handleSelectScenario(scen)}
              className="flex flex-col items-center p-5 bg-slate-50 border-2 border-slate-200 hover:border-purple-400 hover:bg-purple-50 rounded-xl transition-all text-center group cursor-pointer shadow-sm min-h-[44px]"
            >
              <span className="text-4xl sm:text-5xl mb-3 group-hover:scale-110 transition-transform" aria-hidden="true">
                {scen.icon}
              </span>
              <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
                {scen.badge && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700 border border-purple-200">
                    {scen.badge}
                  </span>
                )}
                {scen.level && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-200 text-slate-700">
                    {scen.level}
                  </span>
                )}
              </div>
              <h3 className="font-bold text-slate-800 text-base sm:text-lg">{scen.title}</h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5">{scen.desc}</p>
              {Array.isArray(scen.missions) && scen.missions.length > 0 && (
                <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>{scen.missions.length} objetivos verificables</span>
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (scenario && isBlurting) {
    return (
      <div className="relative bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8 max-w-xl mx-auto mt-6 sm:mt-10 animate-in fade-in zoom-in duration-300 text-center">
        <button
          type="button"
          onClick={() => {
            stopCurrentAudio();
            setScenario(null);
            setIsBlurting(false);
          }}
          className="absolute top-4 right-4 flex items-center gap-2 text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-lg transition font-bold shadow-sm cursor-pointer"
        >
          <X size={18} /> Salir
        </button>
        <div className="inline-flex bg-amber-100 text-amber-600 p-4 rounded-full mb-5 shadow-sm mt-4 sm:mt-0">
          <span className="text-4xl">🧠</span>
        </div>
        <h2 className="text-2xl font-black text-slate-800 mb-2">Calentamiento Cognitivo</h2>
        <p className="text-slate-500 mb-6 leading-relaxed text-sm sm:text-base">
          Antes de entrar al escenario <span className="font-bold text-purple-600">{scenario.title}</span>, escribe rápido{' '}
          <span className="font-bold">3 palabras en alemán</span> que recuerdes sobre este tema.
        </p>
        <div className="relative mb-5">
          <input
            type="text"
            autoFocus
            className="w-full bg-slate-100 border-2 border-slate-200 focus:border-purple-400 focus:bg-white rounded-xl py-3.5 px-5 text-sm text-slate-800 outline-none transition shadow-inner placeholder:text-slate-400"
            placeholder={`Ej: ${scenario.blurtHint || 'Hallo, Name, kommen'}...`}
            value={blurtInput}
            onChange={(e) => setBlurtInput(e.target.value)}
            onFocus={scrollInputIntoView}
            onKeyDown={(e) => e.key === 'Enter' && submitBlurting()}
          />
        </div>
        <button
          type="button"
          onClick={submitBlurting}
          disabled={blurtInput.trim().length < 3}
          className="w-full min-h-[44px] py-3.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-xl transition shadow-md text-base cursor-pointer"
        >
          Comenzar Rol ✨
        </button>
        <p className="text-xs text-slate-400 mt-4">Pulsa Enter o haz clic para continuar</p>
      </div>
    );
  }

  if (scenario && initialMode === 'call') {
    return (
      <>
        <CallModeStage
          scenario={scenario}
          messages={messages}
          setMessages={setMessages}
          missionsStatus={missionsStatus}
          onRunTurn={streamRoleplayTurn}
          onSimplifyAiReply={handleSimplifyAiReply}
          onHangupAndEvaluate={handleEvaluateAndFinish}
          onExitScenario={() => {
            stopCurrentAudio();
            setPlayingMsgIndex(null);
            setScenario(null);
          }}
        />

        {isDiagnosticOpen && (
          <SessionDiagnosticCard
            key={diagnosticData?.sessionId || 'call_eval'}
            isOpen={isDiagnosticOpen}
            isAnalyzing={isAnalyzingDiagnostic}
            diagnostic={diagnosticData}
            onPlayCorrectionAudio={(textDe) => playGermanAudio(textDe, { type: 'dialogue', voice: 'Charon' })}
            onSaveToSrs={handleSaveDiagnosticBundle}
            onStartMicroDrill={() => setIsMicroDrillOpen(true)}
            onOpenRecommendedLab={
              onOpenRecommendedLab
                ? (labId) => {
                    setIsDiagnosticOpen(false);
                    setIsMicroDrillOpen(false);
                    setScenario(null);
                    onOpenRecommendedLab(labId);
                  }
                : null
            }
            onContinue={() => setIsDiagnosticOpen(false)}
            onExit={() => {
              setIsDiagnosticOpen(false);
              setIsMicroDrillOpen(false);
              setScenario(null);
              onExit?.();
            }}
          />
        )}

        {isMicroDrillOpen && (
          <Suspense fallback={null}>
            <PostCallMicroDrillModal
              key={`${diagnosticData?.sessionId || 'call_drill'}_modal`}
              isOpen={isMicroDrillOpen}
              drills={diagnosticData?.microDrills || []}
              topErrors={diagnosticData?.errors || []}
              recommendedLabId={diagnosticData?.recommendedLabId || 'none'}
              alreadySavedToSrs={savedDiagnosticToSrs}
              onSaveErrorsToSrs={handleSaveDrillErrors}
              onOpenRecommendedLab={
                onOpenRecommendedLab
                  ? (labId) => {
                      setIsMicroDrillOpen(false);
                      setIsDiagnosticOpen(false);
                      setScenario(null);
                      onOpenRecommendedLab(labId);
                    }
                  : null
              }
              onClose={() => setIsMicroDrillOpen(false)}
            />
          </Suspense>
        )}
      </>
    );
  }

  return (
    <>
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 flex flex-col min-h-0 sm:min-h-[460px] h-[calc(100dvh-9.5rem)] sm:h-[720px] sm:max-h-[85vh] max-w-3xl mx-auto sm:mt-4 overflow-hidden animate-in slide-in-from-bottom-4">
        {/* Cabecera + tracker de 3 misiones */}
        <div className="bg-purple-700 text-white px-4 py-3 shadow-md z-10 flex-shrink-0 space-y-2.5">
          <div className="flex justify-between items-center gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-2xl shrink-0">{scenario.icon}</span>
              <div className="min-w-0">
                <h3 className="font-bold text-base sm:text-lg leading-tight truncate">{scenario.title}</h3>
                <p className="text-purple-200 text-xs">
                  Misiones: {completedMissionsCount}/{missionsStatus.length || 3}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {userTurnsCount >= 1 && (
                <button
                  type="button"
                  onClick={() => handleEvaluateAndFinish(null)}
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold px-3 py-1.5 rounded-lg transition text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <ClipboardCheck size={15} />
                  <span>Finalizar y Evaluar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopCurrentAudio();
                  setPlayingMsgIndex(null);
                  setScenario(null);
                }}
                className="text-purple-100 hover:text-white hover:bg-purple-800 px-2.5 py-1.5 rounded-lg transition text-xs sm:text-sm font-bold flex items-center gap-1 cursor-pointer"
              >
                <X size={16} />
                <span className="hidden sm:inline">Cambiar</span>
              </button>
            </div>
          </div>

          {/* Tira compacta de 3 misiones */}
          <div className="flex flex-nowrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {missionsStatus.map((m, idx) => (
              <div
                key={m.id || idx}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                  m.completed
                    ? 'bg-emerald-400/25 border-emerald-300/60 text-white'
                    : 'bg-purple-900/50 border-purple-400/30 text-purple-100'
                }`}
              >
                <CheckCircle2
                  size={12}
                  className={m.completed ? 'text-emerald-300' : 'text-purple-300/50'}
                />
                <span>{m.titleEs}</span>
              </div>
            ))}
          </div>
        </div>

        <ConversationThread
          messages={messages}
          theme="purple"
          botLabel="Interlocutor IA"
          isLoading={loading}
          loadingLabel="El personaje está respondiendo..."
          playingMsgIndex={playingMsgIndex}
          onPlayAudio={handlePlayAudio}
          skipInitialSeed={true}
          chatEndRef={chatEndRef}
        />

        <ComposerBar
          value={input}
          onChange={setInput}
          onSend={sendMessage}
          placeholder="Responde en alemán o usa el micrófono..."
          disabled={loading}
          accent="purple"
          suggestions={suggestions}
          showSuggestions={showSuggestions}
          onToggleSuggestions={() => setShowSuggestions((v) => !v)}
          onSelectSuggestion={(item) => item?.de && setInput(item.de)}
          onPlaySuggestionAudio={handlePlaySuggestionAudio}
          playingSuggestionText={playingSuggestionText}
        />
      </div>

      {isDiagnosticOpen && (
        <SessionDiagnosticCard
          key={diagnosticData?.sessionId || 'roleplay_eval'}
          isOpen={isDiagnosticOpen}
          isAnalyzing={isAnalyzingDiagnostic}
          diagnostic={diagnosticData}
          onPlayCorrectionAudio={(textDe) => playGermanAudio(textDe, { type: 'dialogue', voice: 'Charon' })}
          onSaveToSrs={handleSaveDiagnosticBundle}
          onContinue={() => setIsDiagnosticOpen(false)}
          onExit={() => {
            setIsDiagnosticOpen(false);
            setScenario(null);
            onExit?.();
          }}
        />
      )}
    </>
  );
};

export default RoleplaySimulator;
