import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXACT_CLOCK_CONFIGS,
  SHORT_INLINE_CODE_MAX_CHARS,
  getClockConfig,
  hasExactClockTime,
  protectGrammarHyphens,
  tokenizeInlineCodeWithPunctuation,
} from '../src/utils/uiVisualHelpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('hasExactClockTime and getClockConfig separate the 10 concrete time clocks from the 4 conceptual Uhrzeit cards', () => {
  const exactTimes = [
    'ein Uhr',
    'halb zwei',
    'Viertel vor drei',
    'kurz vor 4',
    'gleich 4',
    'genau 4 Uhr',
    'fünf nach 4',
    'um 3 Uhr',
    'von 2 bis 3 Uhr',
    'ab 3 Uhr',
  ];

  assert.equal(Object.keys(EXACT_CLOCK_CONFIGS).length, exactTimes.length);
  for (const word of exactTimes) {
    assert.equal(hasExactClockTime(word), true, `${word} must resolve to an exact SVG clock`);
    assert.equal(getClockConfig(word).isQuestion, false);
  }

  const conceptualCards = [
    'die Uhrzeit',
    'Wann?',
    'Wie spät ist es?',
    'Wie viel Uhr ist es?',
  ];
  for (const word of conceptualCards) {
    assert.equal(hasExactClockTime(word), false, `${word} must be treated as conceptual`);
    assert.equal(getClockConfig(word).isQuestion, true);
  }
});

test('protectGrammarHyphens turns breakable grammar hyphens into non-breaking U+2011 without corrupting lists', () => {
  const modalSample = '*(¡sin -t!)* En singular no llevan -t.';
  const protectedModal = protectGrammarHyphens(modalSample);
  assert.equal(protectedModal, '*(¡sin \u2011t!)* En singular no llevan \u2011t.');

  const infixSample = '*du arbeit-**e**-st* | *(¡pierde la -b- radical!)* | *be-*';
  const protectedInfix = protectGrammarHyphens(infixSample);
  assert.ok(!protectedInfix.includes('-t'), 'must not retain ASCII -t');
  assert.ok(!protectedInfix.includes('-b-'), 'must not retain ASCII -b-');
  assert.ok(protectedInfix.includes('arbeit\u2011**e**\u2011st'));

  // Preserves markdown list bullets and spaced hyphens untouched
  const markdownList = '- primer punto - con aclaración';
  assert.equal(protectGrammarHyphens(markdownList), markdownList);
});

test('tokenizeInlineCodeWithPunctuation glues trailing punctuation to short chips and handles long formulas cleanly', () => {
  const modalLine = '🚫 **Error Típico:** Nunca digas `❌ er kannt` o `❌ er musst` . En singular no llevan la terminación estándar \u2011t.';
  const tokens = tokenizeInlineCodeWithPunctuation(modalLine);

  const codeTokens = tokens.filter((t) => t.type === 'code');
  assert.equal(codeTokens.length, 2);
  assert.deepEqual(codeTokens[0], {
    type: 'code',
    content: '❌ er kannt',
    trailingPunct: '',
    isShort: true,
  });
  assert.deepEqual(codeTokens[1], {
    type: 'code',
    content: '❌ er musst',
    trailingPunct: '.',
    isShort: true,
  });

  const formula = '[Sujeto Pos 1] + [MODAL CONJUGADO Pos 2] + [Complementos Pos 3] + [VERBO PRINCIPAL]';
  assert.ok(formula.length > SHORT_INLINE_CODE_MAX_CHARS);
  const formulaTokens = tokenizeInlineCodeWithPunctuation(`\`${formula}\``);
  assert.equal(formulaTokens[0].isShort, false);
});

test('SVG clocks, conceptual fallback, and Study Plan slide sources respect visual typography contracts', () => {
  const vocabCardText = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/PresentationVocabCard.jsx'),
    'utf8'
  );
  assert.match(vocabCardText, /dominantBaseline="central"/);
  assert.doesNotMatch(vocabCardText, /<circle cx="100" cy="100" r="8" fill=\{minHandColor\} \/>/);
  assert.match(vocabCardText, /hasExactClockTime\(wordObj\.de\)/);
  assert.match(vocabCardText, /onError=\{\(\) => setImgLoadFailed\(true\)\}/);

  const clockSvgText = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/ClockSVG.jsx'),
    'utf8'
  );
  assert.match(clockSvgText, /dominantBaseline="central"/);
  assert.match(clockSvgText, /isQuestion = false/);

  const viewerText = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/PresentationViewer.jsx'),
    'utf8'
  );
  assert.match(viewerText, /tokenizeInlineCodeWithPunctuation/);
  assert.match(viewerText, /protectGrammarHyphens/);
  assert.match(viewerText, /whitespace-nowrap/);

  const studyPlanText = fs.readFileSync(
    path.join(REPO_ROOT, 'src/data/studyPlanModules.jsx'),
    'utf8'
  );
  assert.doesNotMatch(studyPlanText, /¡sin -t!/);
  assert.doesNotMatch(studyPlanText, /\)\.\./);
  assert.match(studyPlanText, /¡sin \u2011t!/);
});
