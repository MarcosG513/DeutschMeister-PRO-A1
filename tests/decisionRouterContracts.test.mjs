import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DECISIONS_API_URL,
  DECISION_MODEL,
  callGeminiDecisions,
  getRotatedPaidKeys,
  isDecisionRouterEnabled
} from '../functions/services/decisionClient.js';

const ROOT = process.cwd();
const FN_SOURCE = fs.readFileSync(path.join(ROOT, 'functions', 'index.js'), 'utf8');
const CLIENT_SOURCE = fs.readFileSync(
  path.join(ROOT, 'functions', 'services', 'decisionClient.js'),
  'utf8'
);

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Missing start marker: ${startMarker}`);
  if (!endMarker) return source.slice(start);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `Missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

const PAID_KEY_1 = { id: 'PAID_1', key: 'AIzaSyTestPaidKeyOne1234567890', isPaid: true };
const PAID_KEY_2 = { id: 'PAID_2', key: 'AIzaSyTestPaidKeyTwo1234567890', isPaid: true };
const SAMPLE_QUESTIONS = {
  route: {
    type: 'choice',
    instructions: 'Classify complexity',
    criteria: { simple_a1_vocab: 'Simple A1', complex_grammar_or_emotional: 'Complex B1' }
  }
};

function createSpyLogger() {
  const entries = [];
  const capture = (...args) => entries.push(args.map((a) => String(a)).join(' '));
  return {
    entries,
    logger: { log: capture, warn: capture, error: capture }
  };
}

test('decisionClient unit: HTTP 200 sends gemini-decision-1 + x-goog-api-key and logs 0 PII', async () => {
  const piiText = 'Mein Name ist Max Mustermann, Am Dornbusch 4';
  const spy = createSpyLogger();
  let capturedUrl = '';
  let capturedInit = null;

  const result = await callGeminiDecisions({
    input: piiText,
    questions: SAMPLE_QUESTIONS,
    module: 'tutor_triage',
    paidKeys: [PAID_KEY_1],
    logger: spy.logger,
    filterKeysImpl: (pool) => pool,
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return {
        status: 200,
        json: async () => ({
          answers: {
            route: { type: 'choice', choice: 'simple_a1_vocab', confidence: 0.99 }
          }
        })
      };
    }
  });

  assert.equal(capturedUrl, DECISIONS_API_URL);
  assert.equal(capturedInit.headers['x-goog-api-key'], PAID_KEY_1.key);
  const sentBody = JSON.parse(capturedInit.body);
  assert.equal(sentBody.model, DECISION_MODEL);
  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.decisions.route.choice, 'simple_a1_vocab');

  const logText = spy.entries.join('\n');
  assert.match(logText, /"module":"tutor_triage"/);
  assert.ok(!logText.includes('Max Mustermann'), 'Logs must never contain student PII');
  assert.ok(!logText.includes('Dornbusch'), 'Logs must never contain user input text');
  assert.ok(!logText.includes(PAID_KEY_1.key), 'Logs must never expose API key');
});

test('decisionClient unit: HTTP 400 safety block fails open with ZERO Circuit Breaker calls and 0 PII in logs', async () => {
  const piiText = 'Sensitive learner text Max Mustermann';
  const spy = createSpyLogger();
  let failureCalls = 0;

  const result = await callGeminiDecisions({
    input: piiText,
    questions: SAMPLE_QUESTIONS,
    module: 'email_prerubric',
    paidKeys: [PAID_KEY_1, PAID_KEY_2],
    logger: spy.logger,
    filterKeysImpl: (pool) => pool,
    recordFailureImpl: () => {
      failureCalls++;
    },
    fetchImpl: async () => ({ status: 400 })
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'safety_400');
  assert.equal(result.decisions, null);
  assert.equal(result.status, 400);
  assert.equal(failureCalls, 0, 'HTTP 400 must NEVER trip Circuit Breaker');

  const logText = spy.entries.join('\n');
  assert.match(logText, /"reason":"safety_400"/);
  assert.ok(!logText.includes('Max Mustermann'));
});

test('decisionClient unit: AbortController enforces timeout and fails open with 0 PII', async () => {
  const piiText = 'Learner draft secret phrase';
  const spy = createSpyLogger();

  const result = await callGeminiDecisions({
    input: piiText,
    questions: SAMPLE_QUESTIONS,
    module: 'roleplay_missions',
    paidKeys: [PAID_KEY_1],
    timeoutMs: 25,
    logger: spy.logger,
    filterKeysImpl: (pool) => pool,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      })
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'timeout_or_network');
  assert.equal(result.decisions, null);
  assert.ok(!spy.entries.join('\n').includes('Learner draft secret phrase'));
});

test('decisionClient unit: HTTP 429 records cooldown for PAID_1 and rotates to PAID_2', async () => {
  const recorded = [];
  const calledKeys = [];

  const result = await callGeminiDecisions({
    input: 'Hallo, wie geht es?',
    questions: SAMPLE_QUESTIONS,
    module: 'tutor_triage',
    paidKeys: [PAID_KEY_1, PAID_KEY_2],
    logger: createSpyLogger().logger,
    filterKeysImpl: (pool) => pool,
    recordFailureImpl: (keyId, err) => {
      recorded.push({ keyId, status: err?.status });
    },
    fetchImpl: async (_url, init) => {
      const usedKey = init.headers['x-goog-api-key'];
      calledKeys.push(usedKey);
      if (calledKeys.length === 1) {
        return { status: 429 };
      }
      return {
        status: 200,
        json: async () => ({
          answers: { route: { type: 'choice', choice: 'simple_a1_vocab', confidence: 0.9 } }
        })
      };
    }
  });

  assert.equal(calledKeys.length, 2);
  assert.notEqual(calledKeys[0], calledKeys[1]);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].status, 429);
  assert.equal(result.ok, true);
});

test('decisionClient unit: ENABLE_DECISION_ROUTER=false skips fetch completely and Free keys are excluded', async () => {
  assert.equal(isDecisionRouterEnabled({}), true);
  assert.equal(isDecisionRouterEnabled({ ENABLE_DECISION_ROUTER: 'true' }), true);
  assert.equal(isDecisionRouterEnabled({ ENABLE_DECISION_ROUTER: 'false' }), false);

  let fetchCalls = 0;
  const disabledRes = await callGeminiDecisions({
    input: 'Was bedeutet der Hund?',
    questions: SAMPLE_QUESTIONS,
    env: { ENABLE_DECISION_ROUTER: 'false' },
    paidKeys: [PAID_KEY_1],
    fetchImpl: async () => {
      fetchCalls++;
      return { status: 200 };
    }
  });
  assert.equal(disabledRes.ok, false);
  assert.equal(disabledRes.reason, 'disabled');
  assert.equal(fetchCalls, 0);

  const filtered = getRotatedPaidKeys({}, [
    { id: 'FREE_1', key: 'AIzaSyTestFreeKeyShouldNotPass123', isPaid: false },
    PAID_KEY_1
  ]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'PAID_1');
  assert.ok(!CLIENT_SOURCE.includes('FREE_'), 'decisionClient must strictly use Paid Tier pool only');
});

test('functions/index.js integrates decisionClient across Tutor, Email & Roleplay with fail-open, quotas and auth intact', () => {
  assert.match(
    FN_SOURCE,
    /import\s*\{\s*callGeminiDecisions\s*\}\s*from\s*"\.\/services\/decisionClient\.js";/
  );
  assert.match(FN_SOURCE, /const\s+ALL_AI_SECRETS\s*=\s*\[geminiPaidKey,\s*geminiPaidKey2,\s*falKey\];/);

  // 1. sendTutorChatMessage structured_v2
  const tutorBody = sliceBetween(
    FN_SOURCE,
    'export const sendTutorChatMessage = onRequest(',
    'async function getVisualDescriptionForConcept('
  );
  assert.match(tutorBody, /authUser\s*=\s*await\s+assertApprovedUser\(req\);/);
  assert.match(tutorBody, /"messageCount"/);
  assert.match(tutorBody, /DAILY_FAIR_LIMIT\s*=\s*80/);
  assert.match(tutorBody, /module:\s*"tutor_triage"/);
  assert.match(tutorBody, /TUTOR_LITE_CONFIDENCE_THRESHOLD/);
  assert.match(tutorBody, /model:\s*"gemini-3\.5-flash-lite"/);
  assert.match(tutorBody, /model:\s*"gemini-3\.8-flash",\s*thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  // 2. evaluateEmail
  const emailBody = sliceBetween(
    FN_SOURCE,
    'export const evaluateEmail = onCall(',
    'export const generateStory = onRequest('
  );
  assert.match(emailBody, /assertApprovedUser\(request\)/);
  assert.match(emailBody, /"emailEvalCount"/);
  assert.match(emailBody, /module:\s*"email_prerubric"/);
  assert.match(emailBody, /preRubric\.ok\s*&&\s*preRubric\.decisions/);
  assert.match(emailBody, /model:\s*"gemini-3\.5-flash-lite"/);
  assert.match(emailBody, /model:\s*"gemini-3\.8-flash",\s*temperature:\s*0\.3,\s*maxOutputTokens:\s*1536,\s*thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  // 3. runRoleplaySimulator parallel missions check
  const rpBody = sliceBetween(
    FN_SOURCE,
    'export const runRoleplaySimulator = onRequest(',
    'export const evaluateEmail = onCall('
  );
  assert.match(rpBody, /assertApprovedUser\(req\)/);
  assert.match(rpBody, /"roleplayTurnCount"/);
  assert.match(rpBody, /Promise\.allSettled\(\[/);
  assert.match(rpBody, /module:\s*"roleplay_missions"/);
  assert.match(rpBody, /ROLEPLAY_MISSION_THRESHOLD/);
  assert.match(rpBody, /Boolean\(prev\?\.completed\)\s*\|\|\s*completedByDecision/);
});
