import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const FN_SOURCE = fs.readFileSync(path.join(ROOT, 'functions', 'index.js'), 'utf8');

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Missing start marker: ${startMarker}`);
  if (!endMarker) return source.slice(start);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `Missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

test('invokeWithDeepSeekFallback and streamWithDeepSeekFallback forward thinkingConfig guarded by supportsThinkingConfig', () => {
  assert.match(FN_SOURCE, /import\s*\{[\s\S]*?supportsThinkingConfig[\s\S]*?\}\s*from\s*"\.\/services\/geminiClient\.js";/);

  const invokeFn = sliceBetween(
    FN_SOURCE,
    'async function invokeWithDeepSeekFallback(',
    'async function closeAsyncStream('
  );
  assert.match(invokeFn, /supportsThinkingConfig\(preferredModel\)/);
  assert.match(invokeFn, /thinkingConfig:\s*resolvedThinkingConfig/);

  const streamFn = sliceBetween(
    FN_SOURCE,
    'async function streamWithDeepSeekFallback(',
    'export const runRoleplaySimulator = onRequest('
  );
  assert.match(streamFn, /supportsThinkingConfig\(preferredModel\)/);
  assert.match(streamFn, /thinkingConfig:\s*resolvedThinkingConfig/);
});

test('runRoleplaySimulator routes text turns and evaluate_final to gemini-3.5-flash-lite while keeping iOS audio on gemini-3.8-flash', () => {
  const rpBody = sliceBetween(
    FN_SOURCE,
    'export const runRoleplaySimulator = onRequest(',
    'export const evaluateEmail = onCall('
  );

  const evalFinalBody = sliceBetween(
    rpBody,
    'if (responseFormat === "roleplay_v2" && action === "evaluate_final")',
    'if (uid) {'
  );
  assert.match(evalFinalBody, /model:\s*"gemini-3\.5-flash-lite"/);
  assert.match(evalFinalBody, /maxOutputTokens:\s*1536/);

  const v2TurnBody = sliceBetween(
    rpBody,
    'if (responseFormat === "roleplay_v2")',
    'const defaultSystemInstruction ='
  );
  assert.match(v2TurnBody, /const\s+hasInlineAudio\s*=\s*Boolean\(cleanAudioB64/);
  assert.match(
    v2TurnBody,
    /const\s+roleplayTurnModel\s*=\s*hasInlineAudio\s*\?\s*"gemini-3\.8-flash"\s*:\s*"gemini-3\.5-flash-lite";/
  );
  assert.match(v2TurnBody, /model:\s*roleplayTurnModel/);
  assert.match(v2TurnBody, /maxOutputTokens:\s*1536/);
  assert.match(v2TurnBody, /hasInlineAudio\s*\?\s*\{\s*thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}\s*\}\s*:\s*\{\}/);

  const legacyBody = sliceBetween(rpBody, 'const defaultSystemInstruction =');
  assert.match(legacyBody, /model:\s*"gemini-3\.8-flash"/);
  assert.match(legacyBody, /maxOutputTokens:\s*1536/);
  assert.match(legacyBody, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);
});

test('Pedagogical quality modules remain on gemini-3.8-flash with thinkingBudget: 0 and safe maxOutputTokens', () => {
  // 1. evaluateEmail
  const emailBody = sliceBetween(
    FN_SOURCE,
    'export const evaluateEmail = onCall(',
    'export const generateStory = onRequest('
  );
  assert.match(emailBody, /model:\s*"gemini-3\.8-flash"/);
  assert.match(emailBody, /maxOutputTokens:\s*1536/);
  assert.match(emailBody, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  // 2. generateStory
  const storyBody = sliceBetween(
    FN_SOURCE,
    'export const generateStory = onRequest(',
    'const TUTOR_STATIC_SYSTEM_PROMPT ='
  );
  assert.match(storyBody, /model:\s*"gemini-3\.8-flash"/);
  assert.match(storyBody, /maxOutputTokens:\s*2048/);
  assert.match(storyBody, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  // 3. sendTutorChatMessage (evaluate_session, structured_v2, legacy)
  const tutorBody = sliceBetween(
    FN_SOURCE,
    'export const sendTutorChatMessage = onRequest(',
    'async function getVisualDescriptionForConcept('
  );
  const tutorEvalBody = sliceBetween(tutorBody, 'if (isStructuredSessionEval)', 'const history =');
  assert.match(tutorEvalBody, /model:\s*"gemini-3\.8-flash"/);
  assert.match(tutorEvalBody, /maxOutputTokens:\s*1536/);
  assert.match(tutorEvalBody, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  const tutorV2Body = sliceBetween(tutorBody, 'if (responseFormat === "structured_v2")', 'await streamWithDeepSeekFallback(res, TUTOR_STATIC_SYSTEM_PROMPT');
  assert.match(tutorV2Body, /model:\s*"gemini-3\.8-flash"/);
  assert.match(tutorV2Body, /maxOutputTokens:\s*2048/);
  assert.match(tutorV2Body, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  const tutorLegacyBody = sliceBetween(tutorBody, 'await streamWithDeepSeekFallback(res, TUTOR_STATIC_SYSTEM_PROMPT');
  assert.match(tutorLegacyBody, /model:\s*"gemini-3\.8-flash"/);
  assert.match(tutorLegacyBody, /maxOutputTokens:\s*2048/);
  assert.match(tutorLegacyBody, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  // 4. generateReadingTest (immersive_readle + standard A1)
  const readingBody = sliceBetween(
    FN_SOURCE,
    'export const generateReadingTest = onCall(',
    'export const generateDynamicQuiz = onCall('
  );
  const readlePath = sliceBetween(readingBody, 'if (mode === "immersive_readle")', 'const defaultSystemInstruction =');
  assert.match(readlePath, /preferredModel:\s*"gemini-3\.8-flash"/);
  assert.match(readlePath, /maxOutputTokens:\s*4096/);
  assert.match(readlePath, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  const standardReadingPath = sliceBetween(readingBody, 'const defaultSystemInstruction =');
  assert.match(standardReadingPath, /preferredModel:\s*"gemini-3\.8-flash"/);
  assert.match(standardReadingPath, /maxOutputTokens:\s*4096/);
  assert.match(standardReadingPath, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  // 5. generateDynamicQuiz
  const quizBody = sliceBetween(
    FN_SOURCE,
    'export const generateDynamicQuiz = onCall(',
    'function getSafeAudioId('
  );
  assert.match(quizBody, /preferredModel:\s*"gemini-3\.8-flash"/);
  assert.match(quizBody, /maxOutputTokens:\s*2560/);
  assert.match(quizBody, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);

  // 6. analyzePhotoDescription
  const photoBody = sliceBetween(
    FN_SOURCE,
    'export const analyzePhotoDescription = onCall(',
    'export const evaluateCallSession = onCall('
  );
  assert.match(photoBody, /model:\s*"gemini-3\.8-flash"/);
  assert.match(photoBody, /maxOutputTokens:\s*900/);
  assert.match(photoBody, /thinkingConfig:\s*\{\s*thinkingBudget:\s*0\s*\}/);
});

test('All 6 FinOps daily quotas are enforced transactionally in usage/today with human Spanish messages', () => {
  const helperBody = sliceBetween(
    FN_SOURCE,
    'async function consumeDailyUsageQuota(',
    'async function invokeWithDeepSeekFallback('
  );
  assert.match(helperBody, /\.collection\("artifacts"\)\s*\.doc\("deutschmeister-pro"\)\s*\.collection\("users"\)\s*\.doc\(uid\)\s*\.collection\("usage"\)\s*\.doc\("today"\)/);
  assert.match(helperBody, /db\.runTransaction/);
  assert.match(helperBody, /new HttpsError\("resource-exhausted",\s*humanMessage\)/);
  assert.match(helperBody, /res\.status\(429\)\.json\(/);

  const quotaSpecs = [
    { constName: 'DAILY_ROLEPLAY_TURN_LIMIT', limit: 120, field: 'roleplayTurnCount' },
    { constName: 'DAILY_READING_TEST_LIMIT', limit: 15, field: 'readingTestCount' },
    { constName: 'DAILY_QUIZ_LIMIT', limit: 25, field: 'quizCount' },
    { constName: 'DAILY_EMAIL_EVAL_LIMIT', limit: 20, field: 'emailEvalCount' },
    { constName: 'DAILY_TUTOR_EVAL_LIMIT', limit: 25, field: 'tutorEvalCount' },
    { constName: 'DAILY_EPHEMERAL_TTS_LIMIT', limit: 150, field: 'ephemeralTtsCount' }
  ];

  const jargonRegex = /\b(API|JSON|HTTP|token|tokens|cache|caché|backend|LLM|FinOps|TTS|ephemeral|Firebase|Firestore)\b/i;

  for (const spec of quotaSpecs) {
    assert.match(FN_SOURCE, new RegExp(`const\\s+${spec.constName}\\s*=\\s*${spec.limit};`));
    const callMatch = FN_SOURCE.match(
      new RegExp(`"${spec.field}",\\s*${spec.constName},\\s*"([^"]+)"`)
    );
    assert.ok(callMatch, `Quota helper invocation missing for ${spec.field}`);
    const humanMsg = callMatch[1];
    assert.match(humanMsg, /límite diario/i);
    assert.doesNotMatch(humanMsg, jargonRegex, `Quota message for ${spec.field} must avoid technical jargon`);
  }

  // synthesizeGermanSpeech quota must execute strictly AFTER cloud cache hit and ONLY when isEphemeral
  const synthBody = sliceBetween(
    FN_SOURCE,
    'export const synthesizeGermanSpeech = onCall(',
    'function isVerbItem('
  );
  const cacheHitIdx = synthBody.indexOf('if (hitSnap)');
  const ephemeralQuotaIdx = synthBody.indexOf('"ephemeralTtsCount"');
  const inferenceIdx = synthBody.indexOf('synthesizeWithGoogleDirect(');
  assert.ok(
    cacheHitIdx > -1 && ephemeralQuotaIdx > cacheHitIdx && ephemeralQuotaIdx < inferenceIdx,
    'ephemeralTtsCount must be enforced after cache hit check and before Google TTS inference'
  );
  assert.match(
    synthBody.slice(cacheHitIdx, inferenceIdx),
    /if\s*\(isEphemeral\s*&&\s*authUser\?\.uid\)/
  );
});

test('Legacy obsolete Free/Haiku/3-key comments are cleaned and ALL_AI_SECRETS remains intact', () => {
  assert.doesNotMatch(FN_SOURCE, /Clave Gratuita|Free 1 y 2|Claude Haiku|pool de 3 llaves/i);
  assert.match(FN_SOURCE, /const ALL_AI_SECRETS = \[geminiPaidKey, geminiPaidKey2, falKey\];/);
});
