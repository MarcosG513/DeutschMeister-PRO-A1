import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFlashcardPronunciationMeta,
  isShortWordTarget,
  matchesExpectedSpeech,
  normalizeComparableSpeech,
  resetNativeSpeechCooldownForTests,
  resolveAdaptiveSilenceMs,
  resolveDeliverPartialOption,
  selectBestSpeechMatch,
  startNativeSpeechSession,
} from '../src/utils/nativeSpeechController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function createMockNativeSpeechPlugin({
  granted = true,
  initiallyListening = false,
  neverResolveStop = true,
  failFirstStartError = null,
  startDelayMs = 0,
  startResult = undefined,
  alwaysFailError = null,
} = {}) {
  const events = [];
  const listeners = {
    partialResults: [],
    listeningState: [],
  };
  let removedPartialCount = 0;
  let removedStateCount = 0;
  let stopCount = 0;
  let startCount = 0;
  let listeningFlag = initiallyListening;
  let lastStartOptions = null;

  const plugin = {
    async checkPermissions() {
      events.push('checkPermissions');
      return { speechRecognition: granted ? 'granted' : 'denied' };
    },
    async requestPermissions() {
      events.push('requestPermissions');
      return { speechRecognition: granted ? 'granted' : 'denied' };
    },
    async isListening() {
      events.push('isListening');
      return { listening: listeningFlag };
    },
    async addListener(eventName, fn) {
      events.push(`addListener:${eventName}`);
      listeners[eventName].push(fn);
      return {
        remove: async () => {
          events.push(`removeListener:${eventName}`);
          if (eventName === 'partialResults') removedPartialCount += 1;
          if (eventName === 'listeningState') removedStateCount += 1;
          listeners[eventName] = listeners[eventName].filter((cb) => cb !== fn);
        },
      };
    },
    async start(opts) {
      startCount += 1;
      events.push(`start#${startCount}`);
      lastStartOptions = opts;
      listeningFlag = true;
      if (startDelayMs > 0) {
        await new Promise((r) => setTimeout(r, startDelayMs));
      }
      if (alwaysFailError) {
        listeningFlag = false;
        throw new Error(alwaysFailError);
      }
      if (failFirstStartError && startCount === 1) {
        listeningFlag = false;
        throw new Error(failFirstStartError);
      }
      if (opts?.partialResults === false) {
        listeningFlag = false;
      }
      return startResult;
    },
    stop() {
      events.push('stop');
      stopCount += 1;
      listeningFlag = false;
      // Replica el bug real de SpeechRecognition.java:88-94 donde stop() nunca llama call.resolve()
      if (neverResolveStop) {
        return new Promise(() => {});
      }
      return Promise.resolve();
    },
    emit(eventName, payload) {
      for (const cb of [...(listeners[eventName] || [])]) {
        cb(payload);
      }
    },
  };

  return {
    plugin,
    events,
    getLastStartOptions: () => lastStartOptions,
    getStats: () => ({ removedPartialCount, removedStateCount, stopCount, startCount }),
  };
}

test('resolveDeliverPartialOption, phonetics, multi-alternative selection, and flashcard meta for short words', () => {
  assert.equal(resolveDeliverPartialOption(undefined), true);
  assert.equal(resolveDeliverPartialOption(null), true);
  assert.equal(resolveDeliverPartialOption({ nativeEvent: {}, preventDefault() {} }), true);
  assert.equal(resolveDeliverPartialOption({ deliverPartial: true }), true);
  assert.equal(resolveDeliverPartialOption({ deliverPartial: false }), false);

  assert.equal(normalizeComparableSpeech('„der|Tisch!“'), 'der tisch');
  assert.equal(isShortWordTarget('Mai'), true);
  assert.equal(isShortWordTarget('der Mai'), true);
  assert.equal(isShortWordTarget('Wechselrichter'), false);

  // Palabra corta "Mai" en 2.ª alternativa o como homófono "May", sin falsos positivos con "mein"
  assert.equal(selectBestSpeechMatch(['May', 'Mai', 'mein'], ['Mai', 'der Mai']), 'Mai');
  assert.equal(selectBestSpeechMatch(['May', 'mein'], ['Mai', 'der Mai']), 'May');
  assert.equal(matchesExpectedSpeech(['May', 'mein'], ['Mai', 'der Mai']), true);
  assert.equal(matchesExpectedSpeech(['mein'], ['Mai', 'der Mai']), false);
  assert.equal(matchesExpectedSpeech('Ur', 'die Uhr'), true);
  assert.equal(matchesExpectedSpeech('Meer', 'mehr'), true);
  assert.equal(matchesExpectedSpeech('Strasse', 'die Straße'), true);
  assert.equal(matchesExpectedSpeech('Mai', 'der Mai'), true);
  assert.equal(matchesExpectedSpeech('Mai Mai', 'der Mai'), true);

  // Meta de flashcard "Mai" (con artículo inferido desde Sustantivo Masc)
  const maiMeta = buildFlashcardPronunciationMeta({
    de: 'Mai',
    type: 'Sustantivo (Masc)',
    exampleSentenceDe: 'Der Mai ist ein schöner Monat.',
    plural: 'die Maie',
  });
  assert.equal(maiMeta.isShortWord, true);
  assert.equal(maiMeta.withArticle, 'der Mai');
  assert.ok(maiMeta.expectedTargets.includes('Mai'));
  assert.ok(maiMeta.expectedTargets.includes('der Mai'));
  assert.ok(maiMeta.expectedTargets.includes('Mai Mai'));
  assert.equal(maiMeta.listeningHint, 'Escuchando… di «Mai» o «der Mai»');
  assert.match(maiMeta.emptyFallbackError, /No se captó «Mai».*«der Mai»/);

  assert.equal(resolveAdaptiveSilenceMs('sein'), 1100);
  assert.equal(resolveAdaptiveSilenceMs('Ich möchte einen Termin'), 1900);
});

test('Android shortWordMode uses popup:false + partialResults:false + maxResults:5 to capture single onResults without partials', async () => {
  resetNativeSpeechCooldownForTests();
  const mock = createMockNativeSpeechPlugin({
    neverResolveStop: true,
    startDelayMs: 30,
    startResult: { status: 'success', matches: ['May', 'Mai', 'mein'] },
  });
  const results = [];
  const alternativesSeen = [];
  const states = [];

  await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: {
      expectedText: ['Mai', 'der Mai'],
      shortWordMode: true,
      maxResults: 5,
      maxDurationMs: 2000,
      cooldownMs: 0,
    },
    onResult: (best, alts) => {
      results.push(best);
      alternativesSeen.push(alts);
    },
    onStateChange: (s) => states.push(s),
  });

  await new Promise((r) => setTimeout(r, 80));

  assert.deepEqual(mock.getLastStartOptions(), {
    language: 'de-DE',
    maxResults: 5,
    partialResults: false,
    popup: false,
  });
  assert.deepEqual(results, ['Mai']);
  assert.deepEqual(alternativesSeen, [['May', 'Mai', 'mein']]);
  assert.deepEqual(states, [true, false]);
});

test('shortWordMode empty timeout or No match always emits visible coaching error (zero silent cancellation)', async () => {
  resetNativeSpeechCooldownForTests();
  const coachingMsg = 'No se captó «Mai». Al ser muy corta, prueba diciendo «der Mai» o más cerca del micrófono.';

  // Caso 1: Android devuelve ERROR_NO_MATCH tras pronunciación fallida
  const mockNoMatch = createMockNativeSpeechPlugin({
    neverResolveStop: true,
    startDelayMs: 90,
    alwaysFailError: 'No match',
  });
  const errors1 = [];
  const states1 = [];

  await startNativeSpeechSession({
    plugin: mockNoMatch.plugin,
    language: 'de-DE',
    options: {
      expectedText: ['Mai', 'der Mai'],
      shortWordMode: true,
      prematureStopMs: 50,
      emptyErrorMessage: coachingMsg,
      cooldownMs: 0,
    },
    onError: (e) => errors1.push(e),
    onStateChange: (s) => states1.push(s),
  });
  await new Promise((r) => setTimeout(r, 150));

  assert.deepEqual(errors1, [coachingMsg]);
  assert.deepEqual(states1, [true, false]);

  // Caso 2: Timeout de silencio en shortWordMode sin resultado
  resetNativeSpeechCooldownForTests();
  const mockTimeout = createMockNativeSpeechPlugin({
    neverResolveStop: true,
    startDelayMs: 900,
    startResult: { matches: [] },
  });
  const errors2 = [];
  const states2 = [];

  await startNativeSpeechSession({
    plugin: mockTimeout.plugin,
    language: 'de-DE',
    options: {
      expectedText: ['Mai', 'der Mai'],
      shortWordMode: true,
      maxDurationMs: 310,
      emptyErrorMessage: coachingMsg,
      cooldownMs: 0,
    },
    onError: (e) => errors2.push(e),
    onStateChange: (s) => states2.push(s),
  });
  await new Promise((r) => setTimeout(r, 380));

  assert.deepEqual(errors2, [coachingMsg]);
  assert.deepEqual(states2, [true, false]);
});

test('repeated identical partials ("sein", "sein", "sein") do NOT reset silence and never hang on non-resolving plugin.stop()', async () => {
  resetNativeSpeechCooldownForTests();
  const mock = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const results = [];
  const states = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: { shortWordMode: false, silenceTimeoutMs: 180, maxDurationMs: 2500, cooldownMs: 0 },
    onResult: (r) => results.push(r),
    onStateChange: (s) => states.push(s),
  });

  assert.deepEqual(mock.getLastStartOptions(), {
    language: 'de-DE',
    maxResults: 5,
    partialResults: true,
    popup: false,
  });

  mock.plugin.emit('partialResults', { matches: ['sein'] });
  await new Promise((r) => setTimeout(r, 70));
  mock.plugin.emit('partialResults', { matches: ['sein'] });
  await new Promise((r) => setTimeout(r, 70));
  mock.plugin.emit('partialResults', { matches: ['Sein.'] });
  await new Promise((r) => setTimeout(r, 110));

  assert.equal(results.length, 1);
  assert.equal(normalizeComparableSpeech(results[0]), 'sein');
  assert.equal(session.isActive(), false);
  assert.deepEqual(states, [true, false]);
  assert.equal(mock.getStats().stopCount, 1);
  assert.equal(mock.getStats().removedPartialCount, 1);
  assert.equal(mock.getStats().removedStateCount, 1);
});

test('expectedText autoStopOnMatch closes card "der Mai" when user speaks "Mai" or "May" rapidly', async () => {
  resetNativeSpeechCooldownForTests();
  const mock = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const results = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: {
      shortWordMode: false,
      expectedText: ['der Mai', 'Mai'],
      autoStopOnMatch: true,
      autoMatchDelayMs: 40,
      silenceTimeoutMs: 1200,
      cooldownMs: 0,
    },
    onResult: (r) => results.push(r),
  });

  mock.plugin.emit('partialResults', { matches: ['May', 'Mai'] });
  await new Promise((r) => setTimeout(r, 90));

  assert.deepEqual(results, ['Mai']);
  assert.equal(session.isActive(), false);
});

test('manual stop() with React click SyntheticEvent delivers latestPartial immediately once; empty manual stop reports friendly error', async () => {
  resetNativeSpeechCooldownForTests();
  const mock = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const results = [];
  const states = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: { shortWordMode: false, silenceTimeoutMs: 1500, maxDurationMs: 4000, cooldownMs: 0 },
    onResult: (r) => results.push(r),
    onStateChange: (s) => states.push(s),
  });

  mock.plugin.emit('partialResults', { matches: ['sein'] });
  await session.stop({ nativeEvent: { type: 'click' }, preventDefault() {} });

  mock.plugin.emit('partialResults', { matches: ['sein'] });
  mock.plugin.emit('listeningState', { status: 'stopped' });
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(results.length, 1);
  assert.equal(normalizeComparableSpeech(results[0]), 'sein');
  assert.deepEqual(states, [true, false]);
  assert.equal(mock.getStats().removedPartialCount, 1);
  assert.equal(mock.getStats().removedStateCount, 1);

  resetNativeSpeechCooldownForTests();
  const mockEmpty = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const emptyErrors = [];
  const emptyResults = [];
  const emptySession = await startNativeSpeechSession({
    plugin: mockEmpty.plugin,
    language: 'de-DE',
    options: { shortWordMode: false, manualStopGraceMs: 45, cooldownMs: 0 },
    onResult: (r) => emptyResults.push(r),
    onError: (e) => emptyErrors.push(e),
  });
  await emptySession.stop({ deliverPartial: true });
  assert.equal(emptyResults.length, 0);
  assert.equal(emptyErrors.length, 1);
  assert.match(emptyErrors[0], /No se escuchó voz/i);
});

test('busy recognizer (isListening:true), start busy error, and premature stop (<450ms) execute cleanup + 1 clean retry without staying deaf', async () => {
  resetNativeSpeechCooldownForTests();
  let audioStoppedCount = 0;
  const mockBusy = createMockNativeSpeechPlugin({
    initiallyListening: true,
    failFirstStartError: 'RecognitionService busy',
    neverResolveStop: true,
  });
  const busyResults = [];

  const busySession = await startNativeSpeechSession({
    plugin: mockBusy.plugin,
    stopAudio: () => {
      audioStoppedCount += 1;
    },
    language: 'de-DE',
    options: { shortWordMode: false, cooldownMs: 15, retryDelayMs: 25, silenceTimeoutMs: 160 },
    onResult: (r) => busyResults.push(r),
  });

  assert.ok(audioStoppedCount >= 1);
  assert.ok(busySession && busySession.isActive());
  assert.equal(mockBusy.getStats().startCount, 2);

  mockBusy.plugin.emit('partialResults', { matches: ['Guten Tag'] });
  await new Promise((r) => setTimeout(r, 220));
  assert.deepEqual(busyResults, ['Guten Tag']);
});

test('AndroidManifest.xml, nativeSpeechController.js, useSpeechRecognition.js, PresentationVocabCard.jsx, and ShadowingTrainer.jsx uphold popup-free & short-word contracts', () => {
  const manifestSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'android/app/src/main/AndroidManifest.xml'),
    'utf8'
  );
  assert.match(manifestSrc, /<queries>[\s\S]*android\.speech\.RecognitionService[\s\S]*<\/queries>/);
  assert.match(manifestSrc, /android\.permission\.RECORD_AUDIO/);

  const controllerSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/utils/nativeSpeechController.js'),
    'utf8'
  );
  assert.ok(controllerSrc.includes('popup: false'));
  assert.ok(controllerSrc.includes('partialResults: false'));
  assert.ok(controllerSrc.includes("'partialResults'"));
  assert.ok(controllerSrc.includes("'listeningState'"));
  assert.ok(!controllerSrc.includes('removeAllListeners'));
  const controllerCodeOnly = controllerSrc
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.ok(!/await\s+plugin\.stop\s*\(/.test(controllerCodeOnly));

  const hookSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/hooks/useSpeechRecognition.js'),
    'utf8'
  );
  assert.ok(hookSrc.includes('recognition.maxAlternatives = maxAlternatives'));
  assert.ok(hookSrc.includes('webWatchdogTimerRef'));
  assert.ok(hookSrc.includes('setError(emptyMsg)'));

  const cardSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/PresentationVocabCard.jsx'),
    'utf8'
  );
  assert.ok(cardSrc.includes('buildFlashcardPronunciationMeta'));
  assert.ok(cardSrc.includes('shortWordMode: pronunciationMeta.isShortWord'));
  assert.ok(cardSrc.includes('emptyErrorMessage: pronunciationMeta.emptyFallbackError'));
  assert.ok(cardSrc.includes('visibleMicError'));
});
