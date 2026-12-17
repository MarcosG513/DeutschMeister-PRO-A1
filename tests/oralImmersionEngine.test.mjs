import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DAILY_SPEAKING_GOAL_MINUTES,
  DAILY_SPEAKING_GOAL_SECONDS,
  DEFAULT_ORAL_IMMERSION_STATE,
  MAX_DAILY_HISTORY_DAYS,
  addDailySpeakingSeconds,
  computeDailySpeakingProgress,
  computeGermanThinkingIndex,
  computeLocalFluencyMetrics,
  mergeOralImmersionStates,
  normalizeOralImmersionState,
  parseOralImmersionState,
  serializeOralImmersionState,
} from '../src/utils/oralImmersionEngine.js';
import {
  CALL_IMMERSION_RELOCATION_SCENARIOS,
  REAL_TO_CALL_SCENARIO_MAP,
  RELOCATION_AXIS_META,
  resolveCallScenarioIdForRealMission,
} from '../src/data/callImmersionMissions.js';
import { REAL_WORLD_MISSIONS } from '../src/data/pyramidMissionsCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('oralImmersionEngine accumulates daily speaking seconds and computes 10-min daily goal & streak', () => {
  assert.equal(DAILY_SPEAKING_GOAL_MINUTES, 10);
  assert.equal(DAILY_SPEAKING_GOAL_SECONDS, 600);
  assert.ok(MAX_DAILY_HISTORY_DAYS <= 40);

  let state = addDailySpeakingSeconds(DEFAULT_ORAL_IMMERSION_STATE, 45, {
    dateStr: '2026-12-06',
    scenarioId: 'reloc_buergeramt_anmeldung',
    nowMs: 1000,
  });
  state = addDailySpeakingSeconds(state, 180, {
    dateStr: '2026-12-07',
    scenarioId: 'reloc_erster_arbeitstag_indoor',
    countSession: true,
    nowMs: 2000,
  });
  state = addDailySpeakingSeconds(state, 420, {
    dateStr: '2026-12-07',
    scenarioId: 'reloc_erster_arbeitstag_indoor',
    countSession: true,
    nowMs: 3000,
  });

  const progress = computeDailySpeakingProgress(state, '2026-12-07');
  assert.equal(progress.todaySeconds, 600);
  assert.equal(progress.displayMinutes, 10);
  assert.equal(progress.percent, 100);
  assert.equal(progress.goalReached, true);
  assert.equal(progress.remainingSeconds, 0);
  assert.equal(progress.sessionsCompleted, 2);
  assert.equal(progress.oralStreakDays, 1);

  // Sumar 15s más al día anterior en tests para validar racha de 2 días cuando >=60s
  const withQualifiedPrevDay = addDailySpeakingSeconds(state, 30, {
    dateStr: '2026-12-06',
    nowMs: 4000,
  });
  const streakProg = computeDailySpeakingProgress(withQualifiedPrevDay, '2026-12-07');
  assert.equal(streakProg.oralStreakDays, 2);

  // Sub-minuto (< 60s) muestra formato mm:ss claro
  const subMinState = addDailySpeakingSeconds(DEFAULT_ORAL_IMMERSION_STATE, 35, {
    dateStr: '2026-12-07',
    nowMs: 5000,
  });
  const subMinProg = computeDailySpeakingProgress(subMinState, '2026-12-07');
  assert.equal(subMinProg.displayMinutes, 0);
  assert.equal(subMinProg.displayMinutesLabel, '0:35 min');
});

test('oralImmersionEngine bounds dailyHistory to MAX_DAILY_HISTORY_DAYS and merges cloud/local cleanly', () => {
  const history = {};
  for (let i = 1; i <= 50; i++) {
    const day = String(i).padStart(2, '0');
    const month = i <= 30 ? '11' : '12';
    const d = i <= 30 ? day : String(i - 30).padStart(2, '0');
    history[`2026-${month}-${d}`] = 120;
  }
  const normalized = normalizeOralImmersionState({
    dailyHistory: history,
    todayDate: '2026-12-20',
    todaySeconds: 120,
    updatedAt: 100,
  });
  assert.equal(Object.keys(normalized.dailyHistory).length, MAX_DAILY_HISTORY_DAYS);
  assert.ok(Object.keys(normalized.dailyHistory).length <= 40);

  const serialized = serializeOralImmersionState(normalized);
  const parsed = parseOralImmersionState(serialized);
  assert.deepEqual(parsed.dailyHistory, normalized.dailyHistory);

  const cloud = normalizeOralImmersionState({
    todayDate: '2026-12-07',
    todaySeconds: 300,
    dailyHistory: { '2026-12-06': 200, '2026-12-07': 300 },
    sessionsCompleted: 3,
    lastScenarioId: 'reloc_bank_behoerden',
    updatedAt: 9000,
  });
  const local = normalizeOralImmersionState({
    todayDate: '2026-12-07',
    todaySeconds: 180,
    dailyHistory: { '2026-12-05': 90, '2026-12-07': 180 },
    sessionsCompleted: 1,
    lastScenarioId: 'reloc_wohnungssuche_call',
    updatedAt: 5000,
  });
  const merged = mergeOralImmersionStates(local, cloud);
  assert.equal(merged.dailyHistory['2026-12-05'], 90);
  assert.equal(merged.dailyHistory['2026-12-06'], 200);
  assert.equal(merged.dailyHistory['2026-12-07'], 300);
  assert.equal(merged.todaySeconds, 300);
  assert.equal(merged.sessionsCompleted, 3);
  assert.equal(merged.lastScenarioId, 'reloc_bank_behoerden');
});

test('oralImmersionEngine computes German Thinking Index and zero-cost local fluency metrics', () => {
  assert.equal(computeGermanThinkingIndex({ userTurns: 4, spanishHintsUsed: 0 }), 100);
  const oneHint = computeGermanThinkingIndex({ userTurns: 4, spanishHintsUsed: 1 });
  const twoHints = computeGermanThinkingIndex({ userTurns: 4, spanishHintsUsed: 2 });
  assert.ok(oneHint < 100 && oneHint >= 50);
  assert.ok(twoHints < oneHint && twoHints >= 15);

  const idleFluency = computeLocalFluencyMetrics({ userTurns: 0, totalUserWords: 0, speakingSeconds: 0 });
  assert.equal(idleFluency.fluencyScore, 0);

  const activeFluency = computeLocalFluencyMetrics({
    userTurns: 4,
    totalUserWords: 28,
    speakingSeconds: 120,
    responseLatenciesMs: [1800, 2100, 1900, 2200],
  });
  assert.ok(activeFluency.fluencyScore >= 85 && activeFluency.fluencyScore <= 100);
  assert.equal(activeFluency.wordsPerMinute, 14);
  assert.equal(activeFluency.avgLatencyMs, 2000);
  assert.equal(activeFluency.completedTurns, 4);
});

test('callImmersionMissions defines 6 relocation scenarios with 3 objectives each, 0 outdoor Enpal terms, and maps all real-world missions', () => {
  assert.equal(RELOCATION_AXIS_META.id, 'relocation');
  assert.equal(CALL_IMMERSION_RELOCATION_SCENARIOS.length, 6);

  const expectedIds = [
    'reloc_buergeramt_anmeldung',
    'reloc_wohnungssuche_call',
    'reloc_erster_arbeitstag_indoor',
    'reloc_arzttermin_krankenkasse',
    'reloc_bank_behoerden',
    'reloc_schule_kita_nachbarschaft',
  ];
  assert.deepEqual(
    CALL_IMMERSION_RELOCATION_SCENARIOS.map((s) => s.id),
    expectedIds
  );

  for (const scen of CALL_IMMERSION_RELOCATION_SCENARIOS) {
    assert.equal(scen.axis, 'relocation');
    assert.ok(scen.title && scen.desc && scen.openingLine && scen.prompt);
    assert.equal(scen.missions.length, 3, `${scen.id} must define exactly 3 missions`);
    assert.ok(Array.isArray(scen.starterSuggestions) && scen.starterSuggestions.length >= 3);
    assert.ok(Array.isArray(scen.targetVocabulary) && scen.targetVocabulary.length >= 3);
  }

  // Salvaguarda Enpal indoor estricto (0 términos de tejado / exterior)
  const enpalReloc = CALL_IMMERSION_RELOCATION_SCENARIOS.find(
    (s) => s.id === 'reloc_erster_arbeitstag_indoor'
  );
  const enpalBlob = JSON.stringify(enpalReloc);
  assert.doesNotMatch(
    enpalBlob,
    /\b(dachmontage|dachziegel|dachfenster|satteldach|flachdach|gerüst|tejado|azotea|outdoor)\b|montaje en alturas/i
  );
  assert.match(enpalBlob, /Zählerschrank|Wechselrichter|Batteriespeicher|cuadro eléctrico|inversor|batería/i);

  // Cobertura completa del puente RealWorldMissionsPanel -> escenario específico
  for (const realMission of REAL_WORLD_MISSIONS) {
    const mapped = resolveCallScenarioIdForRealMission(realMission.id);
    assert.ok(mapped, `REAL_TO_CALL_SCENARIO_MAP must map ${realMission.id}`);
    assert.equal(REAL_TO_CALL_SCENARIO_MAP[realMission.id], mapped);
  }
});

test('Phase 1 UI copy respects 100% plain human Spanish (zero technical jargon) across new/updated modules', () => {
  const forbiddenVisibleJargon =
    /\b(SRS|WSOLA|DSP|Charon|IndexedDB|localforage|LRU|Firebase|Zero-Trust|PWA|Input|Output|JSON|SSE|API|STT|TTS|Barge-in|Hands-Free)\b/i;

  const visibleMissionCopy = JSON.stringify(
    CALL_IMMERSION_RELOCATION_SCENARIOS.map(({ title, desc, aiPersona, missions, targetVocabulary }) => ({
      title,
      desc,
      aiPersona,
      missions,
      targetVocabulary,
    }))
  );
  assert.doesNotMatch(visibleMissionCopy, forbiddenVisibleJargon);

  const homeText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HomeDashboard.jsx'), 'utf8');
  const catalogText = fs.readFileSync(path.join(REPO_ROOT, 'src/data/homeDesktopCatalog.js'), 'utf8');
  assert.match(homeText, /Hablar hoy:/);
  assert.match(catalogText, /Llamada en vivo \(10 min\)/);
  assert.doesNotMatch(homeText, /Hands-Free|Barge-in/i);
  assert.doesNotMatch(catalogText, /Hands-Free|Barge-in/i);

  const roleplayText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/RoleplaySimulator.jsx'), 'utf8');
  assert.match(roleplayText, /RELOCATION_AXIS_META/);
  assert.doesNotMatch(roleplayText, /Hands-Free/i);
});

test('Phase 2 edge cases: German Thinking Index and local fluency metrics handle bounds cleanly', () => {
  assert.equal(computeGermanThinkingIndex({ userTurns: 0, spanishHintsUsed: 0 }), 100);
  assert.equal(computeGermanThinkingIndex({ userTurns: -2, spanishHintsUsed: -1 }), 100);
  assert.equal(computeGermanThinkingIndex({ userTurns: 1, spanishHintsUsed: 99 }), 15);
  assert.equal(computeGermanThinkingIndex({ userTurns: 5, spanishHintsUsed: 0 }), 100);

  const highDensity = computeLocalFluencyMetrics({
    userTurns: 10,
    totalUserWords: 180,
    speakingSeconds: 180,
    responseLatenciesMs: [900, 1200, 999999, -50],
  });
  assert.equal(highDensity.fluencyScore, 100);
  assert.equal(highDensity.avgLatencyMs, 1050);

  const slowTurns = computeLocalFluencyMetrics({
    userTurns: 2,
    totalUserWords: 4,
    speakingSeconds: 60,
    responseLatenciesMs: [9500, 10500],
  });
  assert.ok(slowTurns.fluencyScore >= 10 && slowTurns.fluencyScore < 60);
  assert.equal(slowTurns.avgLatencyMs, 10000);
});

test('Phase 2 contracts: RAM ephemeral audio cache, simplify_german backend, 3-level Think-in-German UI & zero visible jargon', () => {
  const audioSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/services/aiAudioService.js'), 'utf8');
  assert.match(audioSrc, /const MAX_EPHEMERAL_RAM_BLOBS = 6;/);
  assert.match(audioSrc, /const ephemeralCallAudioRamCache = new Map\(\);/);
  assert.match(audioSrc, /export function clearEphemeralCallAudioRamCache\(/);
  assert.match(audioSrc, /export async function playEphemeralGermanAudio\(/);
  assert.match(audioSrc, /ephemeral:\s*true/);

  const fnSrc = fs.readFileSync(path.join(REPO_ROOT, 'functions/index.js'), 'utf8');
  const rpStart = fnSrc.indexOf('export const runRoleplaySimulator = onRequest(');
  const rpEnd = fnSrc.indexOf('export const evaluateEmail = onCall(', rpStart);
  assert.ok(rpStart > -1 && rpEnd > rpStart);
  const rpBody = fnSrc.slice(rpStart, rpEnd);
  assert.match(rpBody, /await assertApprovedUser\(req\);/);
  assert.match(rpBody, /if \(action === "simplify_german"\)/);
  assert.match(rpBody, /model:\s*"gemini-3\.5-flash-lite"/);
  assert.match(rpBody, /action === "evaluate_final"/);
  assert.match(fnSrc, /const ALL_AI_SECRETS = \[geminiPaidKey, geminiPaidKey2, falKey\];/);

  const callSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/chat/CallModeStage.jsx'), 'utf8');
  assert.match(callSrc, /useState\(false\)/);
  assert.match(callSrc, /showEsSubtitle, setShowEsSubtitle] = useState\(false\)/);
  assert.match(callSrc, /Más lento \(0\.75x\)/);
  assert.match(callSrc, /Más simple \(DE\)/);
  assert.match(callSrc, /Pista en español/);
  assert.match(callSrc, /clearEphemeralCallAudioRamCache\(\)/);
  assert.match(callSrc, /computeGermanThinkingIndex/);
  assert.match(callSrc, /computeLocalFluencyMetrics/);
  assert.match(callSrc, /Interrumpir y hablar/);
  assert.doesNotMatch(
    callSrc,
    /\b(Hands-Free|Barge-in|WSOLA|Charon|SSE|API|STT|TTS|JSON|SRS|IndexedDB|localforage|Firebase|Zero-Trust)\b/i
  );

  const roleplaySrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/RoleplaySimulator.jsx'), 'utf8');
  assert.match(roleplaySrc, /action:\s*'simplify_german'/);
  assert.match(roleplaySrc, /onSimplifyAiReply=\{handleSimplifyAiReply\}/);
  assert.doesNotMatch(roleplaySrc, /\b(Hands-Free|Barge-in|WSOLA|SSE|STT|TTS)\b/i);
});

test('Phase 3 Contract: evaluateCallSession enforces FinOps quota, schema & 0 storage writes', () => {
  const fnSrc = fs.readFileSync(path.join(REPO_ROOT, 'functions/index.js'), 'utf8');
  const evalStart = fnSrc.indexOf('export const evaluateCallSession = onCall(');
  assert.notEqual(evalStart, -1, 'evaluateCallSession must be exported in functions/index.js');

  const evalBody = fnSrc.slice(evalStart);
  assert.match(evalBody, /const authUser = await assertApprovedUser\(request\);/);
  assert.match(evalBody, /DAILY_CALL_EVAL_LIMIT = 25/);
  assert.match(evalBody, /callEvalCount/);
  assert.match(evalBody, /CALL_EVALUATION_V3_SCHEMA/);
  assert.match(evalBody, /model:\s*"gemini-3\.5-flash-lite"/);
  assert.match(evalBody, /maxOutputTokens:\s*1024/);
  assert.ok(!evalBody.includes('bucket.file('), 'evaluateCallSession must never write to Cloud Storage');
  assert.match(fnSrc, /action === "evaluate_final"/, 'Legacy roleplay evaluate_final must stay intact');
});

test('Phase 3 Contract: srsBridgeService maps Spanish error categories & lazy micro-drill modal has zero jargon', () => {
  const srsSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/services/srsBridgeService.js'), 'utf8');
  assert.match(srsSrc, /articulo/);
  assert.match(srsSrc, /orden_verbal/);
  assert.match(srsSrc, /rawCat === 'caso'/);

  const drillSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/chat/PostCallMicroDrillModal.jsx'),
    'utf8'
  );
  assert.match(drillSrc, /playEphemeralGermanAudio/);
  assert.match(drillSrc, /useSpeechRecognition\('de-DE'\)/);
  assert.match(drillSrc, /evaluateReadAloudAttempt/);
  assert.match(drillSrc, /recordSpeakingSeconds/);
  assert.match(drillSrc, /min-h-\[44px\]/);
  assert.doesNotMatch(
    drillSrc,
    /\b(SRS|WSOLA|DSP|Charon|IndexedDB|localforage|LRU|Firebase|Zero-Trust|PWA|JSON|SSE|API|STT|TTS|Barge-in|Hands-Free)\b/i
  );

  const diagSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/chat/SessionDiagnosticCard.jsx'),
    'utf8'
  );
  assert.match(diagSrc, /Gramática/);
  assert.match(diagSrc, /Fluidez/);
  assert.match(diagSrc, /Claridad/);
  assert.match(diagSrc, /Pensar en alemán/);
  assert.match(diagSrc, /Entrenar mis/);
  assert.doesNotMatch(
    diagSrc,
    /\b(SRS|WSOLA|DSP|Charon|IndexedDB|localforage|LRU|Firebase|Zero-Trust|PWA|JSON|SSE|API|STT|TTS|Barge-in|Hands-Free)\b/i
  );

  const rpSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/RoleplaySimulator.jsx'), 'utf8');
  assert.match(rpSrc, /lazy\(\(\) => import\('\.\/chat\/PostCallMicroDrillModal'\)\)/);
  assert.match(rpSrc, /httpsCallable\(functions,\s*'evaluateCallSession'\)/);

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appSrc, /activeSubmodalBackHandlerRef/);
  assert.match(appSrc, /accusative_shield/);
  assert.match(appSrc, /pincer_switch/);
});

