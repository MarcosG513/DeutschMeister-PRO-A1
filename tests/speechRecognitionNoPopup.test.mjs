import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startNativeSpeechSession } from '../src/hooks/useSpeechRecognition.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function createMockNativeSpeechPlugin({ granted = true, startResult = undefined } = {}) {
  const events = [];
  const listeners = {
    partialResults: [],
    listeningState: [],
  };
  let removedPartialCount = 0;
  let removedStateCount = 0;
  let stopCount = 0;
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
      events.push('start');
      lastStartOptions = opts;
      return startResult;
    },
    async stop() {
      events.push('stop');
      stopCount += 1;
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
    getRemovedCounts: () => ({ removedPartialCount, removedStateCount, stopCount }),
  };
}

test('startNativeSpeechSession defaults to popup:false and registers partialResults + listeningState BEFORE start()', async () => {
  const mock = createMockNativeSpeechPlugin();
  const transcripts = [];
  const results = [];
  const states = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: { endOfSpeechGraceMs: 40, silenceAfterSpeechMs: 600, maxDurationMs: 2000 },
    onTranscript: (t) => transcripts.push(t),
    onResult: (r) => results.push(r),
    onStateChange: (s) => states.push(s),
  });

  assert.ok(session && session.isActive(), 'Session must remain active after immediate start() resolve');
  assert.deepEqual(mock.getLastStartOptions(), {
    language: 'de-DE',
    maxResults: 1,
    partialResults: true,
    popup: false,
  });

  const idxPartial = mock.events.indexOf('addListener:partialResults');
  const idxState = mock.events.indexOf('addListener:listeningState');
  const idxStart = mock.events.indexOf('start');
  assert.ok(idxPartial >= 0 && idxPartial < idxStart, 'partialResults must register before start()');
  assert.ok(idxState >= 0 && idxState < idxStart, 'listeningState must register before start()');

  // Live partial updates without premature finalization
  mock.plugin.emit('partialResults', { matches: ['Ich möchte'] });
  mock.plugin.emit('partialResults', { matches: ['Ich möchte am Freitag'] });
  assert.deepEqual(transcripts, ['Ich möchte', 'Ich möchte am Freitag']);
  assert.equal(results.length, 0);

  // Android fires onEndOfSpeech (listeningState: stopped) followed by final onResults via partialResults
  mock.plugin.emit('listeningState', { status: 'stopped' });
  mock.plugin.emit('partialResults', { matches: ['Ich möchte am Freitag einen Termin vereinbaren'] });
  // Duplicate stopped event must be ignored
  mock.plugin.emit('listeningState', { status: 'stopped' });

  await new Promise((r) => setTimeout(r, 80));

  assert.deepEqual(results, ['Ich möchte am Freitag einen Termin vereinbaren']);
  assert.equal(session.isActive(), false);
  assert.deepEqual(states, [true, false]);
  assert.deepEqual(mock.getRemovedCounts(), {
    removedPartialCount: 1,
    removedStateCount: 1,
    stopCount: 1,
  });
});

test('manual stop() delivers captured partial transcript once and cancel ({ deliverPartial: false }) discards cleanly', async () => {
  const mock = createMockNativeSpeechPlugin();
  const results = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: { silenceAfterSpeechMs: 1500, maxDurationMs: 4000 },
    onResult: (r) => results.push(r),
  });

  mock.plugin.emit('partialResults', { matches: ['Guten Morgen Herr Schneider'] });
  await session.stop();

  // Late native callbacks after manual stop must not duplicate onResult
  mock.plugin.emit('partialResults', { matches: ['Guten Morgen Herr Schneider'] });
  mock.plugin.emit('listeningState', { status: 'stopped' });
  await new Promise((r) => setTimeout(r, 50));

  assert.deepEqual(results, ['Guten Morgen Herr Schneider']);
  assert.equal(mock.getRemovedCounts().removedPartialCount, 1);
  assert.equal(mock.getRemovedCounts().removedStateCount, 1);

  // Cancel mode (e.g. "Siguiente" or unmount) must not fire onResult
  const mockCancel = createMockNativeSpeechPlugin();
  const cancelResults = [];
  const cancelSession = await startNativeSpeechSession({
    plugin: mockCancel.plugin,
    language: 'de-DE',
    onResult: (r) => cancelResults.push(r),
  });
  mockCancel.plugin.emit('partialResults', { matches: ['Frase descartada'] });
  await cancelSession.stop({ deliverPartial: false });
  assert.equal(cancelResults.length, 0);
});

test('safety timeout prevents stuck red microphone and reports friendly message when user stays silent', async () => {
  const mock = createMockNativeSpeechPlugin();
  const errors = [];
  const results = [];
  const states = [];

  const session = await startNativeSpeechSession({
    plugin: mock.plugin,
    language: 'de-DE',
    options: { maxDurationMs: 310, silenceAfterSpeechMs: 250 },
    onResult: (r) => results.push(r),
    onError: (e) => errors.push(e),
    onStateChange: (s) => states.push(s),
  });

  await new Promise((r) => setTimeout(r, 380));

  assert.equal(session.isActive(), false);
  assert.equal(results.length, 0);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /No se detectó voz/i);
  assert.deepEqual(states, [true, false]);
});

test('AndroidManifest.xml, useSpeechRecognition.js, and ShadowingTrainer.jsx uphold popup-free contracts', () => {
  const manifestSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'android/app/src/main/AndroidManifest.xml'),
    'utf8'
  );
  assert.match(manifestSrc, /<queries>[\s\S]*android\.speech\.RecognitionService[\s\S]*<\/queries>/);
  assert.match(manifestSrc, /android\.permission\.RECORD_AUDIO/);

  const hookSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/hooks/useSpeechRecognition.js'),
    'utf8'
  );
  assert.ok(hookSrc.includes('popup: false'));
  assert.ok(hookSrc.includes("'partialResults'"));
  assert.ok(hookSrc.includes("'listeningState'"));
  assert.ok(
    !hookSrc.includes('removeAllListeners'),
    'useSpeechRecognition must remove only its own listener handles to avoid colliding with CallModeStage'
  );

  const shadowingSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/ShadowingTrainer.jsx'),
    'utf8'
  );
  assert.ok(shadowingSrc.includes('Escuchando… Toca para evaluar'));
  assert.ok(shadowingSrc.includes('Transcripción en vivo:'));
  assert.ok(!shadowingSrc.includes('Voz Alta (STT)'));
});
