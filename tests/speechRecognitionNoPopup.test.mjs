import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  matchesExpectedSpeech,
  normalizeComparableSpeech,
  resetNativeSpeechCooldownForTests,
  resolveAdaptiveSilenceMs,
  resolveDeliverPartialOption,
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
      if (failFirstStartError && startCount === 1) {
        throw new Error(failFirstStartError);
      }
      listeningFlag = true;
      return undefined;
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

test('resolveDeliverPartialOption, normalizeComparableSpeech, matchesExpectedSpeech, and adaptive silence helpers', () => {
  assert.equal(resolveDeliverPartialOption(undefined), true);
  assert.equal(resolveDeliverPartialOption(null), true);
  assert.equal(resolveDeliverPartialOption({ nativeEvent: {}, preventDefault() {} }), true);
  assert.equal(resolveDeliverPartialOption({ deliverPartial: true }), true);
  assert.equal(resolveDeliverPartialOption({ deliverPartial: false }), false);

  assert.equal(normalizeComparableSpeech('„der|Tisch!“'), 'der tisch');
  assert.equal(matchesExpectedSpeech('sein', 'sein'), true);
  assert.equal(matchesExpectedSpeech('Haus', 'das Haus'), true);
  assert.equal(matchesExpectedSpeech('Brot', 'das Haus'), false);

  assert.equal(resolveAdaptiveSilenceMs('sein'), 1100);
  assert.equal(resolveAdaptiveSilenceMs('der Tisch'), 1100);
  assert.equal(resolveAdaptiveSilenceMs('Ich möchte einen Termin'), 1900);
  assert.equal(resolveAdaptiveSilenceMs('sein', 800), 800);
});

test('repeated identical partials ("sein", "sein", "sein") do NOT reset silence and never hang on non-resolving plugin.stop()', async () => {
  resetNativeSpeechCooldownForTests();
  const mock = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const results = [];
  const states = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: { silenceTimeoutMs: 180, maxDurationMs: 2500, cooldownMs: 0 },
    onResult: (r) => results.push(r),
    onStateChange: (s) => states.push(s),
  });

  assert.deepEqual(mock.getLastStartOptions(), {
    language: 'de-DE',
    maxResults: 1,
    partialResults: true,
    popup: false,
  });

  // Emite "sein" repetido cada 70 ms; si reiniciara el timer nunca cerraría en 240 ms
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

test('expectedText autoStopOnMatch closes flashcard pronunciation rapidly without waiting full silence', async () => {
  resetNativeSpeechCooldownForTests();
  const mock = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const results = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: {
      expectedText: ['das Haus', 'die Häuser'],
      autoStopOnMatch: true,
      autoMatchDelayMs: 40,
      silenceTimeoutMs: 1200,
      cooldownMs: 0,
    },
    onResult: (r) => results.push(r),
  });

  mock.plugin.emit('partialResults', { matches: ['Haus'] });
  await new Promise((r) => setTimeout(r, 90));

  assert.deepEqual(results, ['Haus']);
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
    options: { silenceTimeoutMs: 1500, maxDurationMs: 4000, cooldownMs: 0 },
    onResult: (r) => results.push(r),
    onStateChange: (s) => states.push(s),
  });

  mock.plugin.emit('partialResults', { matches: ['sein'] });
  // Simula onClick={stopListening} enviando un objeto SyntheticEvent
  await session.stop({ nativeEvent: { type: 'click' }, preventDefault() {} });

  // Eventos tardíos después del cierre manual no deben duplicar
  mock.plugin.emit('partialResults', { matches: ['sein'] });
  mock.plugin.emit('listeningState', { status: 'stopped' });
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(results.length, 1);
  assert.equal(normalizeComparableSpeech(results[0]), 'sein');
  assert.deepEqual(states, [true, false]);
  assert.equal(mock.getStats().removedPartialCount, 1);
  assert.equal(mock.getStats().removedStateCount, 1);

  // Stop manual sin voz capturada espera manualStopGraceMs y muestra aviso claro
  resetNativeSpeechCooldownForTests();
  const mockEmpty = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const emptyErrors = [];
  const emptyResults = [];
  const emptySession = await startNativeSpeechSession({
    plugin: mockEmpty.plugin,
    language: 'de-DE',
    options: { manualStopGraceMs: 45, cooldownMs: 0 },
    onResult: (r) => emptyResults.push(r),
    onError: (e) => emptyErrors.push(e),
  });
  await emptySession.stop({ deliverPartial: true });
  assert.equal(emptyResults.length, 0);
  assert.equal(emptyErrors.length, 1);
  assert.match(emptyErrors[0], /No se escuchó voz/i);

  // Cancel explícito ({ deliverPartial: false }) descarta sin callback ni error
  resetNativeSpeechCooldownForTests();
  const mockCancel = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const cancelResults = [];
  const cancelErrors = [];
  const cancelSession = await startNativeSpeechSession({
    plugin: mockCancel.plugin,
    language: 'de-DE',
    options: { cooldownMs: 0 },
    onResult: (r) => cancelResults.push(r),
    onError: (e) => cancelErrors.push(e),
  });
  mockCancel.plugin.emit('partialResults', { matches: ['descartado'] });
  await cancelSession.stop({ deliverPartial: false });
  assert.equal(cancelResults.length, 0);
  assert.equal(cancelErrors.length, 0);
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
    options: { cooldownMs: 15, retryDelayMs: 25, silenceTimeoutMs: 160 },
    onResult: (r) => busyResults.push(r),
  });

  assert.ok(audioStoppedCount >= 1, 'stopAudio must run before native start to release AudioFocus');
  assert.ok(busySession && busySession.isActive(), 'Session must recover cleanly on automatic retry');
  assert.equal(mockBusy.getStats().startCount, 2, 'Should retry start() once after busy error');

  mockBusy.plugin.emit('partialResults', { matches: ['Guten Tag'] });
  await new Promise((r) => setTimeout(r, 220));
  assert.deepEqual(busyResults, ['Guten Tag']);

  // Corte prematuro (< 450 ms) con 0 audio dispara 1 reintento automático limpio
  resetNativeSpeechCooldownForTests();
  const mockPremature = createMockNativeSpeechPlugin({ neverResolveStop: true });
  const prematureResults = [];
  const prematureSession = await startNativeSpeechSession({
    plugin: mockPremature.plugin,
    language: 'de-DE',
    options: { cooldownMs: 10, retryDelayMs: 25, prematureStopMs: 450, silenceTimeoutMs: 160 },
    onResult: (r) => prematureResults.push(r),
  });

  // Android corta inmediatamente sin audio
  mockPremature.plugin.emit('listeningState', { status: 'stopped' });
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(mockPremature.getStats().startCount, 2, 'Premature empty stop must trigger 1 clean retry');
  assert.equal(prematureSession.isActive(), true);

  mockPremature.plugin.emit('partialResults', { matches: ['sein'] });
  await new Promise((r) => setTimeout(r, 220));
  assert.deepEqual(prematureResults, ['sein']);
});

test('AndroidManifest.xml, nativeSpeechController.js, useSpeechRecognition.js, PresentationVocabCard.jsx, and ShadowingTrainer.jsx uphold popup-free contracts', () => {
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
  assert.ok(controllerSrc.includes("'partialResults'"));
  assert.ok(controllerSrc.includes("'listeningState'"));
  assert.ok(!controllerSrc.includes('removeAllListeners'));
  const controllerCodeOnly = controllerSrc
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.ok(
    !/await\s+plugin\.stop\s*\(/.test(controllerCodeOnly),
    'Must never await plugin.stop() due to Capacitor Java bug'
  );

  const cardSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/PresentationVocabCard.jsx'),
    'utf8'
  );
  assert.ok(cardSrc.includes('stopListening({ deliverPartial: true })'));
  assert.ok(cardSrc.includes('autoStopOnMatch: true'));
  assert.ok(cardSrc.includes('liveMicError'));

  const shadowingSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/ShadowingTrainer.jsx'),
    'utf8'
  );
  assert.ok(shadowingSrc.includes('Escuchando… Toca para evaluar'));
  assert.ok(shadowingSrc.includes('Transcripción en vivo:'));
  assert.ok(!shadowingSrc.includes('Voz Alta (STT)'));
});
