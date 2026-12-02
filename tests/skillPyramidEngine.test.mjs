import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import parser from '@babel/parser';
import traverseModule from '@babel/traverse';
import {
  DEFAULT_LEARNING_METHOD,
  DEFAULT_SKILL_PYRAMID_STATE,
  PYRAMID_DIAGNOSTIC_STEPS,
  SKILL_IDS,
  SKILL_MAX_LEVELS,
  SKILL_PYRAMID_CATALOG,
  TECHNICAL_SPECIALTIES,
  classifyWordVocabularyTier,
  computeGrammarBridgeRecommendations,
  computePyramidMetrics,
  computeVocabularyTierStats,
  evaluatePyramidDiagnostic,
  normalizeLearningMethod,
  normalizeSkillPyramidState,
  parseSkillPyramidState,
  serializeSkillPyramidState,
  validateAndAdvanceSkillStep,
} from '../src/utils/skillPyramidEngine.js';

const traverse = traverseModule.default || traverseModule;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function extractChaptersViaAst(relPath, exportVarName) {
  const source = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
  const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const extracted = [];

  const getProp = (obj, name) =>
    obj?.properties?.find(
      (p) =>
        p.type === 'ObjectProperty' &&
        ((p.key.type === 'Identifier' && p.key.name === name) ||
          (p.key.type === 'StringLiteral' && p.key.value === name))
    )?.value || null;

  const getStr = (node) => (node?.type === 'StringLiteral' ? node.value : undefined);

  traverse(ast, {
    VariableDeclarator(p) {
      if (p.node.id.type === 'Identifier' && p.node.id.name === exportVarName && p.node.init) {
        const nodes =
          p.node.init.type === 'ArrayExpression' ? p.node.init.elements : [p.node.init];
        for (const chapNode of nodes) {
          const idVal = getProp(chapNode, 'id')?.value;
          const wordsArr = getProp(chapNode, 'words');
          const words = [];
          if (wordsArr?.type === 'ArrayExpression') {
            for (const wNode of wordsArr.elements) {
              if (!wNode) continue;
              const de = getStr(getProp(wNode, 'de'));
              const level = getStr(getProp(wNode, 'level'));
              if (de) words.push(level ? { de, level } : { de });
            }
          }
          if (idVal !== undefined) {
            extracted.push({ id: idVal, words });
          }
        }
      }
    },
  });

  return extracted;
}

test('normalizeLearningMethod and normalizeSkillPyramidState enforce exact defaults and schema bounds', () => {
  assert.equal(normalizeLearningMethod(undefined), DEFAULT_LEARNING_METHOD);
  assert.equal(normalizeLearningMethod('invalid'), 'official_cefr');
  assert.equal(normalizeLearningMethod('skill_pyramid'), 'skill_pyramid');

  const defaults = normalizeSkillPyramidState(null);
  assert.equal(Object.keys(defaults).length, 12);
  assert.deepEqual(Object.keys(defaults.levels), SKILL_IDS);
  assert.equal(defaults.technicalSpecialty, 'elektro_solar');

  const corrupted = normalizeSkillPyramidState({
    levels: {
      vocabulary: 99,
      reading: -5,
      listening: 4.8,
      writing: 'bad',
      speaking: 10,
      extraSkill: 3,
    },
    technicalSpecialty: 'unknown_branch',
    diagnosticCompleted: 'yes',
    manualValidations: Array.from({ length: 40 }, (_, i) => `reading:${i}`),
    completedMissions: Array.from({ length: 80 }, (_, i) => `mission_${i}`),
    transcriptionMinutes: -20,
    shadowingSessions: 9999999,
    serializedEpisodesRead: 12.345,
    longEssaysCompleted: 3,
    readAloudSessions: 4,
    updatedAt: -10,
    injectedExtraKey: 'evil',
  });

  assert.equal(Object.keys(corrupted).length, 12);
  assert.equal('injectedExtraKey' in corrupted, false);
  assert.equal(corrupted.levels.vocabulary, SKILL_MAX_LEVELS.vocabulary);
  assert.equal(corrupted.levels.reading, 1);
  assert.equal(corrupted.levels.listening, 4);
  assert.equal(corrupted.levels.writing, 1);
  assert.equal(corrupted.levels.speaking, SKILL_MAX_LEVELS.speaking);
  assert.equal(corrupted.technicalSpecialty, 'elektro_solar');
  assert.equal(corrupted.manualValidations.length, 25);
  assert.equal(corrupted.completedMissions.length, 50);
  assert.equal(corrupted.transcriptionMinutes, 0);
  assert.equal(corrupted.shadowingSessions, 100000);
  assert.equal(corrupted.serializedEpisodesRead, 12.35);
  assert.equal(corrupted.updatedAt, 0);

  assert.equal(parseSkillPyramidState('not-json{'), null);
  assert.equal(parseSkillPyramidState('[]'), null);
  const serialized = serializeSkillPyramidState(corrupted);
  assert.deepEqual(parseSkillPyramidState(serialized), corrupted);
});

test('SKILL_PYRAMID_CATALOG and TECHNICAL_SPECIALTIES match exact 3/5/4/5/4 steps and 6 branches', () => {
  assert.equal(TECHNICAL_SPECIALTIES.length, 6);
  for (const skillId of SKILL_IDS) {
    const entry = SKILL_PYRAMID_CATALOG[skillId];
    assert.ok(entry, `Missing catalog for ${skillId}`);
    assert.equal(entry.steps.length, SKILL_MAX_LEVELS[skillId]);
    assert.equal(entry.maxLevel, SKILL_MAX_LEVELS[skillId]);
  }
  assert.equal(PYRAMID_DIAGNOSTIC_STEPS.length, 5);
});

test('classifyWordVocabularyTier and computeVocabularyTierStats match real corpus without mutating w.de', () => {
  const realChapters = [
    ...extractChaptersViaAst('src/data/chaptersCore.jsx', 'coreChapters'),
    ...extractChaptersViaAst('src/data/chaptersExtended.jsx', 'extendedChapters'),
    ...extractChaptersViaAst('src/data/redemittelBegegnungen.js', 'redemittelChapter'),
  ];

  const tier1Check = classifyWordVocabularyTier({ de: 'Hallo' }, 1, 'elektro_solar');
  assert.equal(tier1Check.tier, 1);

  const tier2Check = classifyWordVocabularyTier({ de: 'obwohl', level: 'B1' }, 10, 'elektro_solar');
  assert.equal(tier2Check.tier, 2);

  const tier3SolarMatch = classifyWordVocabularyTier({ de: 'der Wechselrichter' }, 18, 'elektro_solar');
  assert.equal(tier3SolarMatch.tier, 3);
  assert.equal(tier3SolarMatch.isSpecialtyMatch, true);

  const tier3SolarMismatch = classifyWordVocabularyTier({ de: 'der Wechselrichter' }, 18, 'auto_stvo');
  assert.equal(tier3SolarMismatch.tier, 3);
  assert.equal(tier3SolarMismatch.isSpecialtyMatch, false);

  const solarStats = computeVocabularyTierStats(realChapters, [], 'elektro_solar');
  assert.ok(solarStats.tier1Total >= 900, `Expected >= 900 Tier 1 cards, got ${solarStats.tier1Total}`);
  assert.ok(solarStats.tier2Total >= 500, `Expected >= 500 Tier 2 cards, got ${solarStats.tier2Total}`);
  assert.ok(solarStats.tier3SpecialtyTotal >= 150, `Expected >= 150 Elektro/Solar Indoor cards, got ${solarStats.tier3SpecialtyTotal}`);
});

test('computePyramidMetrics advances levels objectively and supports validateAndAdvanceSkillStep', () => {
  const tier1Words = Array.from({ length: 410 }, (_, i) => ({ de: `Wort_${i}` }));
  const mockChapters = [{ id: 1, words: tier1Words }];
  const studiedIds = tier1Words.map((w) =>
    btoa(encodeURIComponent(w.de)).replace(/[/+=]/g, '_').substring(0, 150)
  );

  const metrics = computePyramidMetrics({
    pyramidState: {
      ...DEFAULT_SKILL_PYRAMID_STATE,
      transcriptionMinutes: 20,
      readAloudSessions: 4,
      shadowingSessions: 3,
      serializedEpisodesRead: 5,
    },
    studiedCardIds: studiedIds,
    chapters: mockChapters,
    srsStats: { dueNow: 7 },
    skillPoints: { reading: 30, listening: 40, writing: 20, speaking: 30 },
    completedModuleIds: [],
  });

  assert.equal(metrics.effectiveLevels.vocabulary, 2);
  assert.equal(metrics.effectiveLevels.listening, 3); // 40 pts passes E1(15) & E2(35)
  assert.equal(metrics.effectiveLevels.writing, 3); // 20 min transcription passes E1(15), 20 pts passes E2(15)
  assert.equal(metrics.effectiveLevels.speaking, 4); // 4 readAloud + 3 shadowing + 3 speakingSessions passes E1..E3
  assert.equal(metrics.srsDueCount, 7);

  const manuallyAdvanced = validateAndAdvanceSkillStep(DEFAULT_SKILL_PYRAMID_STATE, 'reading', 1);
  assert.equal(manuallyAdvanced.levels.reading, 2);
  assert.ok(manuallyAdvanced.manualValidations.includes('reading:1'));

  const advancedAgain = validateAndAdvanceSkillStep(manuallyAdvanced, 'reading', 2);
  assert.equal(advancedAgain.levels.reading, 3);
});

test('evaluatePyramidDiagnostic maps answers cleanly to clamped skill levels and specialty', () => {
  const result = evaluatePyramidDiagnostic({
    vocabulary: 'voc_2',
    reading: 'read_4',
    listening: 'list_3',
    writing: 'writ_2',
    speaking: 'spk_4',
    technicalSpecialty: 'auto_stvo',
  });

  assert.equal(result.levels.vocabulary, 2);
  assert.equal(result.levels.reading, 4);
  assert.equal(result.levels.listening, 3);
  assert.equal(result.levels.writing, 2);
  assert.equal(result.levels.speaking, 4);
  assert.equal(result.technicalSpecialty, 'auto_stvo');
  assert.equal(result.diagnosticCompleted, true);
  assert.equal(result.diagnosticSkipped, false);
});

test('computeGrammarBridgeRecommendations sorts highest SRS error counts first and handles clean state', () => {
  const emptyBridge = computeGrammarBridgeRecommendations({ totalErrors: 0, countsByCategory: {} });
  assert.equal(emptyBridge.hasActiveAlerts, false);
  assert.equal(emptyBridge.recommendations.length, 0);

  const bridge = computeGrammarBridgeRecommendations({
    totalErrors: 12,
    countsByCategory: {
      article: 2,
      word_order: 6,
      preposition: 4,
      case_error: 1,
    },
  });

  assert.equal(bridge.hasActiveAlerts, true);
  assert.equal(bridge.recommendations.length, 3);
  assert.equal(bridge.recommendations[0].category, 'word_order');
  assert.equal(bridge.recommendations[0].targetId, 'syntax_lab');
  assert.equal(bridge.recommendations[1].category, 'preposition');
  assert.equal(bridge.recommendations[1].targetId, 'verb_prep_lab');
  assert.equal(bridge.recommendations[2].category, 'article');
  assert.equal(bridge.recommendations[2].targetId, 'sp_2');
});
