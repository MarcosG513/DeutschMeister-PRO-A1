import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SKILL_TELEMETRY,
  SKILL_VOLUME_TARGETS_BY_LEVEL,
  TELEMETRY_VERSION_CURRENT,
  applySkillEvidence,
  buildEvidenceSkillProgressSummary,
  buildStudyPlanMicroQuiz,
  compareTelemetryGeneration,
  computeSkillEvidenceScore,
  countValidGermanWords,
  getSkillTargetVolume,
  isGoetheScorePassing,
  isStudyPlanModulePassing,
  isValidGermanSpokenInput,
  isValidGermanWritingInput,
  mergeSkillTelemetry,
  normalizeSkillTelemetry,
  resolveActiveCefrLevel,
} from '../src/utils/realTelemetryEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('new user telemetry starts strictly at 0% across all 4 skills and global average', () => {
  const normalized = normalizeSkillTelemetry(null);
  assert.deepEqual(normalized, DEFAULT_SKILL_TELEMETRY);

  const summary = buildEvidenceSkillProgressSummary(normalized, { startingLevel: 'A1' });
  assert.equal(summary.telemetryVersion, TELEMETRY_VERSION_CURRENT);
  assert.equal(summary.activeLevel, 'A1');
  assert.equal(summary.speaking.percent, 0);
  assert.equal(summary.listening.percent, 0);
  assert.equal(summary.writing.percent, 0);
  assert.equal(summary.reading.percent, 0);
  assert.equal(summary.overallA1Percent, 0);
});

test('two perfect evaluations stay below 5% rather than saturating to 100%', () => {
  let tel = normalizeSkillTelemetry({});
  tel = applySkillEvidence(tel, 'writing', 100, 1);
  tel = applySkillEvidence(tel, 'writing', 100, 1);

  assert.equal(getSkillTargetVolume('writing', 'A1'), SKILL_VOLUME_TARGETS_BY_LEVEL.A1);
  assert.equal(getSkillTargetVolume('writing', 'A2'), SKILL_VOLUME_TARGETS_BY_LEVEL.A2);
  assert.equal(getSkillTargetVolume('writing', 'B1'), SKILL_VOLUME_TARGETS_BY_LEVEL.B1);
  assert.equal(getSkillTargetVolume('writing', null), SKILL_VOLUME_TARGETS_BY_LEVEL.DEFAULT);

  const scoreA1 = computeSkillEvidenceScore(tel.writing, getSkillTargetVolume('writing', 'A1'));
  const scoreA2 = computeSkillEvidenceScore(tel.writing, getSkillTargetVolume('writing', 'A2'));
  const scoreB1 = computeSkillEvidenceScore(tel.writing, getSkillTargetVolume('writing', 'B1'));
  const scoreDefault = computeSkillEvidenceScore(tel.writing, getSkillTargetVolume('writing', null));

  assert.equal(scoreA1.score, 4);
  assert.equal(scoreA2.score, 3);
  assert.equal(scoreB1.score, 2);
  assert.equal(scoreDefault.score, 3);
  assert.ok(scoreA1.score < 5 && scoreA2.score < 5 && scoreB1.score < 5 && scoreDefault.score < 5);

  const summaryA1 = buildEvidenceSkillProgressSummary(tel, { startingLevel: 'A1' });
  assert.equal(summaryA1.writing.percent, 4);
  assert.equal(summaryA1.writing.validEvents, 2);
  assert.equal(summaryA1.writing.avgAccuracyPct, 100);
  assert.equal(summaryA1.overallA1Percent, 1);
});

test('partial volume (25/50 @ 80%) and advanced volume (65/50 @ 92%) compute homogeneous average cleanly', () => {
  let tel = normalizeSkillTelemetry({});
  for (let i = 0; i < 25; i += 1) {
    tel = applySkillEvidence(tel, 'reading', 80, 1);
  }
  for (let i = 0; i < 65; i += 1) {
    tel = applySkillEvidence(tel, 'speaking', 92, 1);
  }

  const summary = buildEvidenceSkillProgressSummary(tel, { recommendedLevel: 'A1' });
  assert.equal(resolveActiveCefrLevel({ recommendedLevel: 'A1' }), 'A1');
  assert.equal(summary.hasExplicitLevel, true);
  assert.equal(summary.reading.percent, 40);
  assert.equal(summary.speaking.percent, 92);
  assert.equal(summary.writing.percent, 0);
  assert.equal(summary.listening.percent, 0);
  assert.equal(summary.overallA1Percent, Math.round((92 + 0 + 0 + 40) / 4));
});

test('German input validators reject filler noise, repeated letters, and Spanish-only prompts', () => {
  assert.equal(countValidGermanWords('aaa bbb xx 123'), 0);
  assert.equal(countValidGermanWords('a b c 123 ?!'), 0);
  assert.equal(countValidGermanWords('Ich arbeite heute im Technikraum'), 5);

  assert.equal(isValidGermanWritingInput('Hola amigo como estas', 4), true); // 4 Latin words, checked alongside German exercises
  assert.equal(isValidGermanWritingInput('ok ja', 4), false);
  assert.equal(isValidGermanWritingInput('Ich brauche ein neues Kabel', 4), true);

  assert.equal(isValidGermanSpokenInput('ja', 3), false);
  assert.equal(isValidGermanSpokenInput('Guten Morgen Herr', 3), true);
});

test('Goethe passing gate (>= 60%) and Study Plan closing micro-eval gate (>= 70% slides + >= 3/4 or 2/3)', () => {
  assert.equal(isGoetheScorePassing('g_horen', 8, 15), false);
  assert.equal(isGoetheScorePassing('g_horen', 9, 15), true);
  assert.equal(isGoetheScorePassing('g_schreiben', 59, 100), false);
  assert.equal(isGoetheScorePassing('g_schreiben', 60, 100), true);
  assert.equal(isGoetheScorePassing('g_lesen', 0, 15), false);

  assert.equal(
    isStudyPlanModulePassing({ visitedSlidesCount: 6, totalSlides: 10, correctCount: 4, totalQuestions: 4 }),
    false
  );
  assert.equal(
    isStudyPlanModulePassing({ visitedSlidesCount: 7, totalSlides: 10, correctCount: 2, totalQuestions: 4 }),
    false
  );
  assert.equal(
    isStudyPlanModulePassing({ visitedSlidesCount: 7, totalSlides: 10, correctCount: 3, totalQuestions: 4 }),
    true
  );
  assert.equal(
    isStudyPlanModulePassing({ visitedSlidesCount: 7, totalSlides: 10, correctCount: 2, totalQuestions: 3 }),
    true
  );

  const mockPresentation = {
    id: 'sp_test_1',
    slides: [
      { word: { de: 'der|Wechselrichter', es: 'el inversor' } },
      { words: [{ de: 'die Batterie', es: 'la batería' }, { de: 'das Kabel', es: 'el cable' }] },
      { examples: [{ de: 'Ich messe die Spannung', es: 'Mido la tensión' }] },
    ],
  };
  const quiz = buildStudyPlanMicroQuiz(mockPresentation);
  assert.equal(quiz.length, 4);
  for (const q of quiz) {
    assert.ok(q.prompt.includes('¿Qué significa'));
    assert.equal(q.options.length, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    assert.ok(q.explanation.length > 5);
  }
});

test('compareTelemetryGeneration enforces v2 reset tombstone priority and mergeSkillTelemetry takes max evidence', () => {
  assert.equal(compareTelemetryGeneration(2, 1000, 1, 0), 1);
  assert.equal(compareTelemetryGeneration(1, 0, 2, 1000), -1);
  assert.equal(compareTelemetryGeneration(2, 2000, 2, 1000), 1);
  assert.equal(compareTelemetryGeneration(2, 1000, 2, 1000), 0);

  const merged = mergeSkillTelemetry(
    { speaking: { validEvents: 5, accuracySum: 400 }, reading: { validEvents: 2, accuracySum: 150 } },
    { speaking: { validEvents: 8, accuracySum: 640 }, reading: { validEvents: 1, accuracySum: 90 } }
  );
  assert.equal(merged.speaking.validEvents, 8);
  assert.equal(merged.speaking.accuracySum, 640);
  assert.equal(merged.reading.validEvents, 2);
  assert.equal(merged.reading.accuracySum, 150);
});

test('source contracts: firestore.rules v2 schema, protected cloud writer, spoken fallback guard, and jargon-free UI', () => {
  const rulesSrc = fs.readFileSync(path.join(REPO_ROOT, 'firestore.rules'), 'utf8');
  assert.ok(rulesSrc.includes('isValidSkillTelemetryEntry'));
  assert.ok(rulesSrc.includes('isValidSkillTelemetryMap'));
  assert.ok(rulesSrc.includes("'telemetryVersion'"));
  assert.ok(rulesSrc.includes("'telemetryResetAt'"));
  assert.ok(rulesSrc.includes("'skillTelemetry'"));
  assert.ok(rulesSrc.includes("'masteredCards'"));

  const readleSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/ReadingComprehension.jsx'), 'utf8');
  assert.ok(readleSrc.includes('syncReadleProgressPatch'));
  assert.ok(!/\bsetDoc\s*\(/.test(readleSrc), 'ReadingComprehension must not write raw setDoc directly');

  const sprechenSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/GoetheSprechenExam.jsx'), 'utf8');
  assert.ok(sprechenSrc.includes('isValidGermanSpokenInput'));
  assert.ok(
    sprechenSrc.includes('if (practicedUniqueCards <= 0)'),
    'GoetheSprechenExam must guard against awarding points when practicedUniqueCards <= 0'
  );

  const profileSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Profile.jsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HomeDashboard.jsx'), 'utf8');
  const myRouteSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/MyRouteView.jsx'), 'utf8');
  const sheetSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HomeSubcategorySheet.jsx'), 'utf8');
  const navSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/BottomNavBar.jsx'), 'utf8');
  const searchSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/GlobalSearchView.jsx'), 'utf8');
  const presSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/PresentationViewer.jsx'), 'utf8');

  assert.ok(profileSrc.includes('Vocabulario Dominado'));
  assert.ok(profileSrc.includes('Clases ≥70 % · Simulacros ≥60 %'));
  assert.ok(profileSrc.includes('actividades válidas · Precisión'));
  assert.ok(profileSrc.includes('import.meta.env.DEV'));
  assert.ok(profileSrc.includes('dev-telemetry-isolation-panel'));

  assert.ok(myRouteSrc.includes('Vocabulario dominado'));
  assert.ok(myRouteSrc.includes('válidas · Precisión'));

  const studentJargonRegex = /\b(SRS|WSOLA|IndexedDB|LRU|Firebase|Zero-Trust|JSON|SSE|API|STT|TTS|telemetryVersion)\b/;
  for (const [name, src] of [
    ['Profile.jsx', profileSrc.replace(/\{import\.meta\.env\.DEV[\s\S]*?id="dev-telemetry-isolation-panel"[\s\S]*?\}\)/g, '')],
    ['HomeDashboard.jsx', homeSrc],
    ['MyRouteView.jsx', myRouteSrc],
    ['HomeSubcategorySheet.jsx', sheetSrc],
    ['BottomNavBar.jsx', navSrc],
    ['GlobalSearchView.jsx', searchSrc],
    ['PresentationViewer.jsx', presSrc],
  ]) {
    // Check visible JSX text segments (between > and <) for technical jargon
    const textNodes = [...src.matchAll(/>([^<{}\n]+)</g)].map((m) => m[1].trim()).filter(Boolean);
    for (const node of textNodes) {
      assert.ok(!studentJargonRegex.test(node), `${name} leaked technical jargon in UI copy: "${node}"`);
    }
  }
});
