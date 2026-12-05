// scripts/pregenerate_missing_catalog_images_batch.mjs
// Pre-generación de ilustraciones Soft Matte Clay con Gemini Batch API (50 % OFF, $0.0168/imagen)
// Modelo imagen: gemini-3.1-flash-lite-image | Puente sin `en`: gemini-3.1-flash-lite (FREE_1/FREE_2) | Bucket: deutschmeister-audio-vault

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import admin from 'firebase-admin';
import { parse } from '@babel/parser';
import traverseModule from '@babel/traverse';
import { hasExactClockTime } from '../src/utils/uiVisualHelpers.js';

const traverse = traverseModule.default || traverseModule;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function resolveMainRepoRoot() {
  const dotGitPath = path.join(ROOT, '.git');
  try {
    if (fs.existsSync(dotGitPath) && fs.statSync(dotGitPath).isFile()) {
      const content = fs.readFileSync(dotGitPath, 'utf8');
      const match = content.match(/gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/i);
      if (match && match[1]) {
        return path.resolve(ROOT, match[1].trim());
      }
    }
  } catch {
    // fallback a ROOT
  }
  return ROOT;
}

const MAIN_REPO_ROOT = resolveMainRepoRoot();

for (const envPath of [
  path.join(ROOT, '.env'),
  path.join(ROOT, 'functions', '.env'),
  path.join(MAIN_REPO_ROOT, '.env'),
  path.join(MAIN_REPO_ROOT, 'functions', '.env'),
]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
  }
}

function loadSharp() {
  const require = createRequire(import.meta.url);
  const candidates = [
    'sharp',
    path.join(ROOT, 'functions', 'node_modules', 'sharp'),
    path.join(MAIN_REPO_ROOT, 'functions', 'node_modules', 'sharp'),
  ];
  for (const modPath of candidates) {
    try {
      return require(modPath);
    } catch {
      // probar siguiente ruta
    }
  }
  throw new Error('No se pudo cargar `sharp`. Verifica `functions/node_modules/sharp`.');
}

const sharp = loadSharp();

const IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
const ART_DIRECTOR_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
];
const STORAGE_BUCKET = process.env.STORAGE_BUCKET || 'deutschmeister-audio-vault';
const CATALOG_FILES = [
  'src/data/chaptersCore.jsx',
  'src/data/chaptersExtended.jsx',
];
const BATCH_UNIT_PRICE_USD = 0.0168;

const CACHE_PATH = path.join(__dirname, '.tmp_batch_prompts_cache.json');
const REQUESTS_PATH = path.join(__dirname, '.tmp_batch_requests.jsonl');
const JOB_PATH = path.join(__dirname, '.tmp_batch_job.json');
const OUTPUT_PATH = path.join(__dirname, '.tmp_batch_output.jsonl');

/**
 * Hash URL-safe idéntico al frontend (`src/utils/helpers.js` y `src/App.jsx`).
 */
export const getSafeId = (str) =>
  btoa(encodeURIComponent(String(str ?? '').trim())).replace(/[/+=]/g, '_');

export function getWordSafeId(wordDe) {
  return getSafeId(wordDe).substring(0, 150);
}

export function getWordSlugId(wordDe) {
  return String(wordDe ?? '')
    .replace(/[\s/?!\\,.]+/g, '_')
    .toLowerCase();
}

export function sanitizeGermanLemma(de) {
  return String(de || '')
    .replace(/\|/g, '')
    .replace(/\((?:A|CH|D|A\/CH|D\/A|A,\s*CH)\)/gi, '')
    .replace(/\s*(?:≠|\+\s*(?:Akk|Dat|Gen|Nom)\b).*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeSpanishConcept(es) {
  return String(es || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[≠+].*$/g, '')
    .split('/')[0]
    .replace(/\s+/g, ' ')
    .trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function redactSecret(text, secret) {
  const str = String(text || '');
  if (!secret || secret.length < 6) return str;
  return str.split(secret).join('***REDACTED***');
}

function parseCliArgs(argv) {
  const isDryRun = argv.includes('--dry-run');
  const isPrepare = argv.includes('--prepare');
  const isSubmit = argv.includes('--submit');
  const isStatus = argv.includes('--status');
  const isCollect = argv.includes('--collect');
  const isRun = argv.includes('--run');
  let chapters = null;
  let limit = null;
  let artDelayMs = 2500;
  let pollIntervalMs = 30000;

  const parseChapterList = (raw) => {
    const ids = String(raw || '')
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 21);
    return ids.length > 0 ? new Set(ids) : null;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--chapters=')) {
      chapters = parseChapterList(arg.split('=')[1]);
    } else if (arg === '--chapters' && argv[i + 1]) {
      chapters = parseChapterList(argv[++i]);
    } else if (arg.startsWith('--limit=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isFinite(val) && val > 0) limit = val;
    } else if (arg === '--limit' && argv[i + 1]) {
      const val = parseInt(argv[++i], 10);
      if (Number.isFinite(val) && val > 0) limit = val;
    } else if (arg.startsWith('--art-delay=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isFinite(val) && val >= 0) artDelayMs = val;
    } else if (arg === '--art-delay' && argv[i + 1]) {
      const val = parseInt(argv[++i], 10);
      if (Number.isFinite(val) && val >= 0) artDelayMs = val;
    } else if (arg.startsWith('--poll-interval=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isFinite(val) && val >= 1000) pollIntervalMs = val;
    } else if (arg === '--poll-interval' && argv[i + 1]) {
      const val = parseInt(argv[++i], 10);
      if (Number.isFinite(val) && val >= 1000) pollIntervalMs = val;
    }
  }

  return {
    isDryRun,
    isPrepare,
    isSubmit,
    isStatus,
    isCollect,
    isRun,
    chapters,
    limit,
    artDelayMs,
    pollIntervalMs,
  };
}

function getAstProp(objNode, keyName) {
  for (const prop of objNode.properties || []) {
    if (prop.type !== 'ObjectProperty') continue;
    const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.value;
    if (key !== keyName) continue;
    if (prop.value.type === 'StringLiteral') return prop.value.value;
    if (prop.value.type === 'TemplateLiteral' && prop.value.expressions.length === 0) {
      return prop.value.quasis.map((q) => q.value.cooked).join('');
    }
    if (prop.value.type === 'NumericLiteral') return prop.value.value;
  }
  return null;
}

function extractChaptersFromAst(relPath) {
  const absPath = path.join(ROOT, relPath);
  const code = fs.readFileSync(absPath, 'utf8');
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx'] });
  const chapters = [];

  traverse(ast, {
    ObjectExpression(nodePath) {
      const wordsProp = nodePath.node.properties.find(
        (pr) =>
          pr.type === 'ObjectProperty' &&
          (pr.key.name || pr.key.value) === 'words' &&
          pr.value.type === 'ArrayExpression'
      );
      if (!wordsProp) return;

      const chapId = getAstProp(nodePath.node, 'id');
      const chapTitle = getAstProp(nodePath.node, 'title');
      if (chapId === null || !chapTitle) return;

      const words = [];
      for (const el of wordsProp.value.elements) {
        if (!el || el.type !== 'ObjectExpression') continue;
        const de = getAstProp(el, 'de');
        if (!de) continue;
        words.push({
          de,
          es: getAstProp(el, 'es') || '',
          en: getAstProp(el, 'en') || '',
          category: getAstProp(el, 'category') || '',
          type: getAstProp(el, 'type') || '',
          regimen: getAstProp(el, 'regimen') || '',
          inlineImageUrl: getAstProp(el, 'imageUrl') || null,
          inlineVideoUrl: getAstProp(el, 'videoUrl') || null,
        });
      }
      chapters.push({ id: Number(chapId), title: chapTitle, words });
    },
  });

  return chapters;
}

function loadCatalogCandidates(chapterFilter) {
  const allChapters = CATALOG_FILES.flatMap(extractChaptersFromAst).sort((a, b) => a.id - b.id);
  const uniqueBySafeId = new Map();
  let totalRaw = 0;
  let exactClocksExcluded = 0;

  for (const chap of allChapters) {
    for (const wordObj of chap.words) {
      totalRaw++;
      if (!wordObj.de) continue;
      const safeId = getWordSafeId(wordObj.de);
      if (uniqueBySafeId.has(safeId)) continue;

      const isExactClock = wordObj.category === 'Uhrzeit' && hasExactClockTime(wordObj.de);
      if (isExactClock) {
        exactClocksExcluded++;
        uniqueBySafeId.set(safeId, { isExactClock: true, chapterId: chap.id });
        continue;
      }

      uniqueBySafeId.set(safeId, {
        isExactClock: false,
        safeId,
        slugId: getWordSlugId(wordObj.de),
        chapterId: chap.id,
        chapterTitle: chap.title,
        wordObj,
      });
    }
  }

  let scoped = Array.from(uniqueBySafeId.values()).filter((item) => !item.isExactClock);
  if (chapterFilter) {
    scoped = scoped.filter((item) => chapterFilter.has(item.chapterId));
  }

  return {
    totalRaw,
    totalUnique: uniqueBySafeId.size,
    exactClocksExcluded,
    candidates: scoped,
  };
}

function isVerbEntry(wordObj) {
  const type = String(wordObj?.type || '').toLowerCase();
  const category = String(wordObj?.category || '').toLowerCase();
  const regimen = String(wordObj?.regimen || '').toLowerCase();
  const de = String(wordObj?.de || '');

  return (
    /\b(?:verbo|verbs?|acción|accion)\b/i.test(type) ||
    category === 'aktionen' ||
    regimen.includes('separable') ||
    de.includes('|')
  );
}

function buildImagePrompt(wordObj, visualConcept) {
  const cleanGerman = sanitizeGermanLemma(wordObj.de);
  const cleanConcept = String(visualConcept || '')
    .replace(/[≠+].*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (isVerbEntry(wordObj)) {
    return [
      `A cute stylized 3D clay figurine with friendly proportions, sculpted from smooth soft matte clay.`,
      `The character is centered and dynamically depicting "${cleanConcept}" (${cleanGerman}).`,
      `Front isometric three-quarters angle, cohesive clay volume, warm pastel shading, bright studio lighting.`,
      `Subtle soft ambient contact shadow beneath feet on a pure seamless solid white background hex #FFFFFF.`,
      `Strictly purely visual: absolutely NO TEXT, NO LETTERS, NO WORDS.`,
    ].join(' ');
  }

  return [
    `A 3D isometric minimalist UI illustration depicting "${cleanConcept}" (German concept: ${cleanGerman}).`,
    `Made of smooth matte soft clay, clean geometry, pastel smooth shading, bright studio lighting.`,
    `Subtle soft drop shadow resting on a pure seamless solid white background hex #FFFFFF.`,
    `Strictly purely visual: absolutely NO TEXT, NO LETTERS, NO WORDS, NO NUMBERS.`,
  ].join(' ');
}

function buildKeyPools() {
  // Orden explícito de PAID: PAID_1, PAID_2, PAID_4, PAID_3 (PAID_3 estuvo agotada previamente)
  const defs = [
    { id: 'PAID_1', key: process.env.GEMINI_PAID_KEY, isPaid: true },
    { id: 'PAID_2', key: process.env.GEMINI_PAID_KEY_2, isPaid: true },
    { id: 'PAID_4', key: process.env.GEMINI_PAID_KEY_4, isPaid: true },
    { id: 'PAID_3', key: process.env.GEMINI_PAID_KEY_3, isPaid: true },
    { id: 'FREE_1', key: process.env.GEMINI_FREE_KEY_1, isPaid: false },
    { id: 'FREE_2', key: process.env.GEMINI_FREE_KEY_2, isPaid: false },
  ];

  const allKeys = [];
  const seen = new Set();
  for (const cand of defs) {
    if (!cand.key || typeof cand.key !== 'string') continue;
    const trimmed = cand.key.trim();
    if (trimmed.length > 10 && !seen.has(trimmed)) {
      seen.add(trimmed);
      allKeys.push({
        id: cand.id,
        key: trimmed,
        isPaid: cand.isPaid,
        lastUsedAt: 0,
        exhausted: false,
        textExhausted: false,
        exhaustedReason: null,
      });
    }
  }

  const paidPool = allKeys.filter((k) => k.isPaid);
  const freePool = allKeys.filter((k) => !k.isPaid);
  const artDirectorPool = [...freePool, ...paidPool];

  return { paidPool, freePool, artDirectorPool, allKeys };
}

function parseRetryDelaySec(errText) {
  const jsonMatch = String(errText || '').match(/retryDelay"?\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (jsonMatch) return Math.ceil(parseFloat(jsonMatch[1]));
  const textMatch = String(errText || '').match(/Please retry in (\d+(?:\.\d+)?)s/i);
  if (textMatch) return Math.ceil(parseFloat(textMatch[1]));
  return null;
}

function isQuotaOrBillingExhaustion(errMsg) {
  const lower = String(errMsg || '').toLowerCase();
  return (
    lower.includes('perday') ||
    lower.includes('generaterequestsperday') ||
    lower.includes('generate_requests_per_model_per_day') ||
    lower.includes('generate_content_free_tier_requests') ||
    lower.includes('limit: 0') ||
    lower.includes('billing') ||
    lower.includes('billed') ||
    lower.includes('insufficient_quota') ||
    lower.includes('failed_precondition') ||
    lower.includes('api_key_invalid') ||
    lower.includes('http 401') ||
    lower.includes('http 402') ||
    lower.includes('http 403')
  );
}

function isModelUnavailableError(errMsg) {
  const lower = String(errMsg || '').toLowerCase();
  return (
    lower.includes('http 404') ||
    lower.includes('is not found') ||
    lower.includes('not supported for generatecontent')
  );
}

async function callArtDirectorForVisualConcept(wordObj, artDirectorPool, artDelayMs, state) {
  const cleanGerman = sanitizeGermanLemma(wordObj.de);
  const cleanSpanish = sanitizeSpanishConcept(wordObj.es);
  const prompt = [
    `You are an Art Director for a clean 3D isometric matte-clay German flashcard app.`,
    `Turn the German vocabulary concept "${cleanGerman}" (Spanish gloss: "${cleanSpanish}") into a concrete physical visual scene in English (max 15 words).`,
    `Focus on unmistakable physical objects, light/sky, seasons, or cute non-text symbols (NEVER mention calendars with written numbers, clocks with digits, text, letters, or words).`,
    `Examples: "Neujahr" -> "festive golden confetti sparkles and miniature fireworks over a tiny white snow hill"; "tagsüber" -> "bright warm sun and soft white clouds floating in a clear sky"; "das Frühjahr" -> "fresh green sprout with pastel spring blossoms sprouting from soft soil".`,
    `Reply with ONLY the concise English visual scene phrase, no quotes or commentary.`,
  ].join(' ');

  for (const modelId of ART_DIRECTOR_MODELS) {
    let modelNotFound = false;

    for (let attempt = 0; attempt < 6; attempt++) {
      const freeActive = artDirectorPool.filter((k) => !k.isPaid && !k.textExhausted && !k.exhausted);
      const paidActive = artDirectorPool.filter((k) => k.isPaid && !k.textExhausted && !k.exhausted);
      // Prioridad estricta FREE_1 / FREE_2 ($0); solo usar PAID si ambas FREE se agotaron por cuota diaria
      const activeKeys = freeActive.length > 0 ? freeActive : paidActive;
      if (activeKeys.length === 0) break;

      state.rrIndex = state.rrIndex % activeKeys.length;
      const keyObj = activeKeys[state.rrIndex];
      state.rrIndex = (state.rrIndex + 1) % activeKeys.length;

      const waitMs = keyObj.lastUsedAt + artDelayMs - Date.now();
      if (waitMs > 0) {
        await sleep(waitMs);
      }

      try {
        keyObj.lastUsedAt = Date.now();
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${keyObj.key}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 48 },
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          const errMsg = redactSecret(`HTTP ${res.status}: ${errText}`, keyObj.key);
          if (isModelUnavailableError(errMsg)) {
            modelNotFound = true;
            break;
          }
          if (isQuotaOrBillingExhaustion(errMsg)) {
            keyObj.textExhausted = true;
            console.warn(`  ⚠️ [ArtDir ${keyObj.id}] Cuota diaria/acceso agotado en ${modelId}.`);
            continue;
          }
          if (res.status === 429) {
            const retrySec = Math.max(parseRetryDelaySec(errText) || 30, 30);
            keyObj.lastUsedAt = Date.now() + retrySec * 1000;
            console.warn(`  ⏳ [ArtDir ${keyObj.id}] 429 temporal en ${modelId}. Enfriando ${retrySec}s...`);
            continue;
          }
          console.warn(`  ⚠️ [ArtDir ${keyObj.id}] ${errMsg.slice(0, 140)}`);
          continue;
        }

        const data = await res.json();
        const text = (data.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || '')
          .join(' ')
          .replace(/["`*\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (text.length >= 4) {
          return { concept: text, source: `art-director:${modelId}:${keyObj.id}` };
        }
      } catch {
        // intentar siguiente llave / modelo
      }
    }

    if (!modelNotFound) {
      continue;
    }
  }

  return {
    concept: cleanSpanish || cleanGerman,
    source: 'fallback:es',
  };
}

function resolveServiceAccountPath() {
  const candidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.join(ROOT, 'scripts', 'serviceAccountKey.json'),
    path.join(ROOT, 'serviceAccountKey.json'),
    path.join(MAIN_REPO_ROOT, 'scripts', 'serviceAccountKey.json'),
    path.join(MAIN_REPO_ROOT, 'serviceAccountKey.json'),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No se encontró serviceAccountKey.json en scripts/, raíz ni repo principal.');
}

function getFirebaseClients() {
  if (!admin.apps.length) {
    const serviceAccount = JSON.parse(fs.readFileSync(resolveServiceAccountPath(), 'utf8'));
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: STORAGE_BUCKET,
    });
  }
  return {
    db: admin.firestore(),
    bucket: admin.storage().bucket(STORAGE_BUCKET),
  };
}

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {
    // ignorar archivo corrupto
  }
  return fallback;
}

async function fetchPendingQueue(args) {
  const catalog = loadCatalogCandidates(args.chapters);
  console.log(
    `📚 Catálogo AST leído: ${catalog.totalRaw} entradas brutas | ${catalog.totalUnique} únicas K1–K21 | ${catalog.exactClocksExcluded} relojes exactos excluidos | Evaluadas en filtro: ${catalog.candidates.length}`
  );

  const { db } = getFirebaseClients();
  console.log('📡 Consultando colección global_flashcards en Firestore (safeId + slugId)...');
  const snapshot = await db.collection('global_flashcards').get();
  const existingMediaIds = new Set();
  snapshot.forEach((doc) => {
    const data = doc.data();
    if (data && (data.imageUrl || data.videoUrl || data.imageBase64)) {
      existingMediaIds.add(doc.id);
    }
  });
  console.log(`  ✓ Documentos existentes con media en global_flashcards: ${existingMediaIds.size}`);

  const pending = [];
  let cachedCount = 0;
  for (const item of catalog.candidates) {
    const hasInline = Boolean(item.wordObj.inlineImageUrl || item.wordObj.inlineVideoUrl);
    const hasFirestoreMedia =
      existingMediaIds.has(item.safeId) || existingMediaIds.has(item.slugId);
    if (hasInline || hasFirestoreMedia) {
      cachedCount++;
    } else {
      pending.push(item);
    }
  }

  const queue = args.limit ? pending.slice(0, args.limit) : pending;
  return { catalog, existingMediaCount: existingMediaIds.size, cachedCount, pending, queue };
}

async function runPrepare(args, queue) {
  const { artDirectorPool } = buildKeyPools();
  console.log(`\n🧠 Pool Director de Arte (${artDirectorPool.length}): ${artDirectorPool.map((k) => k.id).join(', ') || 'ninguna'}`);

  const cache = readJsonSafe(CACHE_PATH, {});
  const lines = [];
  const artDirCounts = {};
  const artState = { rrIndex: 0 };

  let reusedFromCache = 0;
  const startedAt = Date.now();

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const cached = cache[item.safeId];
    let resolved;
    let prompt;

    if (cached && cached.de === item.wordObj.de && cached.prompt && cached.source) {
      resolved = { concept: cached.concept, source: cached.source };
      prompt = cached.prompt;
      reusedFromCache++;
    } else if (item.wordObj.en && String(item.wordObj.en).trim().length > 0) {
      resolved = {
        concept: String(item.wordObj.en).replace(/[≠+].*$/g, '').trim(),
        source: 'en',
      };
      prompt = buildImagePrompt(item.wordObj, resolved.concept);
    } else {
      resolved = await callArtDirectorForVisualConcept(
        item.wordObj,
        artDirectorPool,
        args.artDelayMs,
        artState
      );
      prompt = buildImagePrompt(item.wordObj, resolved.concept);
    }

    cache[item.safeId] = {
      de: item.wordObj.de,
      es: item.wordObj.es,
      chapterId: item.chapterId,
      isVerb: isVerbEntry(item.wordObj),
      concept: resolved.concept,
      source: resolved.source,
      prompt,
    };

    // Guardar caché de forma incremental en disco para resiliencia
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2), 'utf8');

    artDirCounts[resolved.source] = (artDirCounts[resolved.source] || 0) + 1;

    const jsonlEntry = {
      key: item.safeId,
      request: {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '1:1' },
        },
      },
    };
    lines.push(JSON.stringify(jsonlEntry));

    if ((i + 1) % 25 === 0 || i === queue.length - 1) {
      console.log(
        `  📝 [Prepare ${i + 1}/${queue.length}] [Kap ${item.chapterId}] ${item.wordObj.de} (${resolved.source}) -> "${resolved.concept}"`
      );
    }
  }

  fs.writeFileSync(REQUESTS_PATH, `${lines.join('\n')}\n`, 'utf8');
  const estUsd = (lines.length * BATCH_UNIT_PRICE_USD).toFixed(4);
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log('\n✅ --prepare completado:');
  console.log(`   - Archivo JSONL generado : ${REQUESTS_PATH} (${lines.length} líneas)`);
  console.log(`   - Reutilizadas de caché  : ${reusedFromCache}`);
  console.log(`   - Fuentes Director Arte  : ${JSON.stringify(artDirCounts)}`);
  console.log(`   - Costo Batch estimado   : $${estUsd} USD (50 % OFF @ $${BATCH_UNIT_PRICE_USD}/img)`);
  console.log(`   - Duración --prepare     : ${elapsedSec}s`);
}

async function uploadFileResumable(fileBuffer, displayName, apiKey) {
  const mimeCandidates = ['application/jsonl', 'application/json', 'text/plain'];

  for (let idx = 0; idx < mimeCandidates.length; idx++) {
    const mimeType = mimeCandidates[idx];
    const startRes = await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files', {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(fileBuffer.length),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: displayName } }),
    });

    if (!startRes.ok) {
      const errText = await startRes.text();
      if (startRes.status === 400 && idx < mimeCandidates.length - 1) {
        console.warn(`  ⚠️ Files API rechazó mimeType "${mimeType}" (400). Probando siguiente...`);
        continue;
      }
      throw new Error(`HTTP ${startRes.status} iniciando upload Files API: ${redactSecret(errText, apiKey)}`);
    }

    const uploadUrl = startRes.headers.get('x-goog-upload-url');
    if (!uploadUrl) {
      throw new Error('Files API no devolvió header x-goog-upload-url.');
    }

    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'Content-Length': String(fileBuffer.length),
        'X-Goog-Upload-Offset': '0',
        'X-Goog-Upload-Command': 'upload, finalize',
        'Content-Type': mimeType,
      },
      body: fileBuffer,
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`HTTP ${uploadRes.status} subiendo bytes JSONL: ${redactSecret(errText, apiKey)}`);
    }

    const uploaded = await uploadRes.json();
    const inputFileName = uploaded.file?.name || uploaded.name;
    if (!inputFileName) {
      throw new Error(`Files API no devolvió file.name: ${JSON.stringify(uploaded)}`);
    }
    return { inputFileName, mimeType };
  }

  throw new Error('No se pudo subir el archivo JSONL a Gemini Files API.');
}

async function runSubmit(args) {
  if (!fs.existsSync(REQUESTS_PATH)) {
    throw new Error(`No existe ${REQUESTS_PATH}. Ejecuta --prepare primero.`);
  }
  const rawJsonl = fs.readFileSync(REQUESTS_PATH, 'utf8');
  const parsedLines = rawJsonl
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l));

  if (parsedLines.length === 0) {
    throw new Error(`${REQUESTS_PATH} está vacío (0 peticiones).`);
  }

  const { paidPool } = buildKeyPools();
  if (paidPool.length === 0) {
    throw new Error('No hay llaves GEMINI_PAID_KEY* configuradas en .env.');
  }

  const cache = readJsonSafe(CACHE_PATH, {});
  const itemsMeta = {};
  for (const entry of parsedLines) {
    const c = cache[entry.key] || {};
    itemsMeta[entry.key] = {
      de: c.de || entry.key,
      chapterId: c.chapterId || null,
      artDirector: c.source || 'unknown',
      concept: c.concept || '',
    };
  }

  const fileBuffer = Buffer.from(rawJsonl, 'utf8');
  const chapterTag = args.chapters
    ? `k${Array.from(args.chapters).sort((a, b) => a - b).join('_')}`
    : 'k_all';
  const displayName = `deutschmeister_batch_${chapterTag}_${parsedLines.length}_${Date.now()}`;

  let lastError = null;
  for (const keyObj of paidPool) {
    console.log(`\n🚀 Intentando --submit (${parsedLines.length} tarjetas, ${(fileBuffer.length / 1024).toFixed(1)} KB JSONL) con llave ${keyObj.id}...`);
    try {
      const { inputFileName, mimeType } = await uploadFileResumable(
        fileBuffer,
        `${displayName}.jsonl`,
        keyObj.key
      );
      console.log(`  ✓ JSONL subido (${mimeType}): ${inputFileName}`);

      const batchUrl = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:batchGenerateContent`;
      const batchRes = await fetch(batchUrl, {
        method: 'POST',
        headers: {
          'x-goog-api-key': keyObj.key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          batch: {
            display_name: displayName,
            input_config: { file_name: inputFileName },
          },
        }),
      });

      if (!batchRes.ok) {
        const errText = await batchRes.text();
        const errMsg = `HTTP ${batchRes.status}: ${redactSecret(errText, keyObj.key)}`;
        if (isQuotaOrBillingExhaustion(errMsg) || batchRes.status === 429) {
          console.warn(`  ⚠️ [Submit ${keyObj.id}] Cuota/billing rechazado: ${errMsg.slice(0, 220)}`);
          lastError = new Error(errMsg);
          continue;
        }
        throw new Error(errMsg);
      }

      const batchData = await batchRes.json();
      const batchName = batchData.name || batchData.batch?.name;
      if (!batchName) {
        throw new Error(`Batch API no devolvió batch name: ${JSON.stringify(batchData)}`);
      }

      const jobPayload = {
        batchName,
        keyId: keyObj.id,
        model: IMAGE_MODEL,
        inputFileName,
        displayName,
        count: parsedLines.length,
        chapters: args.chapters ? Array.from(args.chapters).sort((a, b) => a - b) : null,
        createdAt: new Date().toISOString(),
        itemsMeta,
      };
      fs.writeFileSync(JOB_PATH, JSON.stringify(jobPayload, null, 2), 'utf8');

      console.log(`✅ Batch Job enviado con ${keyObj.id}:`);
      console.log(`   - batchName     : ${batchName}`);
      console.log(`   - inputFileName : ${inputFileName}`);
      console.log(`   - Estado inicial: ${batchData.metadata?.state || batchData.state || 'CREATED'}`);
      return jobPayload;
    } catch (err) {
      const msg = redactSecret(err?.message || String(err), keyObj.key);
      lastError = new Error(msg);
      if (isQuotaOrBillingExhaustion(msg) || msg.includes('HTTP 429')) {
        console.warn(`  ⚠️ [${keyObj.id}] Fallo cuota/billing durante submit: ${msg.slice(0, 220)}`);
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('Todas las llaves PAID fallaron al enviar el trabajo Batch.');
}

function resolveJobAndKey() {
  if (!fs.existsSync(JOB_PATH)) {
    throw new Error(`No existe ${JOB_PATH}. Ejecuta --submit primero.`);
  }
  const job = JSON.parse(fs.readFileSync(JOB_PATH, 'utf8'));
  const { allKeys } = buildKeyPools();
  const keyObj = allKeys.find((k) => k.id === job.keyId);
  if (!keyObj) {
    throw new Error(`No se encontró en .env la llave lógica ${job.keyId} guardada en ${JOB_PATH}.`);
  }
  return { job, keyObj };
}

function extractBatchState(data) {
  return (
    data?.metadata?.state ||
    data?.state ||
    (data?.done ? (data?.error ? 'JOB_STATE_FAILED' : 'JOB_STATE_SUCCEEDED') : 'UNKNOWN')
  );
}

function isBatchSucceeded(state, data) {
  return (
    state === 'JOB_STATE_SUCCEEDED' ||
    state === 'BATCH_STATE_SUCCEEDED' ||
    (data?.done === true && !data?.error && !/FAILED|CANCELLED|EXPIRED/i.test(String(state || '')))
  );
}

function isBatchTerminalFailure(state, data) {
  return /FAILED|CANCELLED|EXPIRED/i.test(String(state || '')) || Boolean(data?.error);
}

function extractResponsesFile(data) {
  return (
    data?.response?.responsesFile ||
    data?.dest?.fileName ||
    data?.metadata?.output?.responsesFile ||
    data?.output?.responsesFile ||
    null
  );
}

async function fetchBatchStatusOnce(job, keyObj) {
  const url = `https://generativelanguage.googleapis.com/v1beta/${job.batchName}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { 'x-goog-api-key': keyObj.key },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status} consultando estado Batch: ${redactSecret(errText, keyObj.key)}`);
  }
  return res.json();
}

async function runStatus(args, waitUntilDone = false) {
  const { job, keyObj } = resolveJobAndKey();
  const pollStarted = Date.now();
  let attempt = 0;

  while (true) {
    attempt++;
    const data = await fetchBatchStatusOnce(job, keyObj);
    const state = extractBatchState(data);
    const stats = data?.metadata?.batchStats || data?.batchStats || null;
    const responsesFile = extractResponsesFile(data);
    const elapsedSec = ((Date.now() - pollStarted) / 1000).toFixed(0);
    const statsStr = stats ? ` | stats=${JSON.stringify(stats)}` : '';
    const fileStr = responsesFile ? ` | responsesFile=${responsesFile}` : '';

    console.log(
      `📊 [Status #${attempt} | ${elapsedSec}s | ${job.keyId}] ${job.batchName} -> ${state}${statsStr}${fileStr}`
    );

    if (isBatchSucceeded(state, data)) {
      return { job, keyObj, data, state };
    }
    if (isBatchTerminalFailure(state, data)) {
      const sanitized = redactSecret(JSON.stringify(data, null, 2), keyObj.key);
      throw new Error(`Batch terminó en estado fallido (${state}):\n${sanitized}`);
    }
    if (!waitUntilDone) {
      return { job, keyObj, data, state };
    }

    await sleep(args.pollIntervalMs);
  }
}

async function downloadResponsesOutput(responsesFile, apiKey) {
  const candidates = [
    `https://generativelanguage.googleapis.com/download/v1beta/${responsesFile}:download?alt=media`,
    `https://generativelanguage.googleapis.com/v1beta/${responsesFile}?alt=media`,
  ];

  let lastErr = null;
  for (const url of candidates) {
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
    });
    if (res.ok) {
      const text = await res.text();
      fs.writeFileSync(OUTPUT_PATH, text, 'utf8');
      return text;
    }
    const errText = await res.text();
    lastErr = new Error(`HTTP ${res.status} descargando ${responsesFile}: ${redactSecret(errText, apiKey)}`);
    if (res.status !== 404) {
      throw lastErr;
    }
  }
  throw lastErr;
}

async function runCollect() {
  const { job, keyObj } = resolveJobAndKey();
  const data = await fetchBatchStatusOnce(job, keyObj);
  const state = extractBatchState(data);

  if (!isBatchSucceeded(state, data)) {
    throw new Error(`El Batch ${job.batchName} aún no ha finalizado con éxito (estado actual: ${state}).`);
  }

  const responsesFile = extractResponsesFile(data);
  const inlinedResponses =
    data?.response?.inlinedResponses?.inlinedResponses ||
    data?.dest?.inlinedResponses?.inlinedResponses ||
    null;

  let responseEntries = [];
  if (responsesFile) {
    console.log(`📥 Descargando archivo de resultados Batch: ${responsesFile}...`);
    const rawOutput = await downloadResponsesOutput(responsesFile, keyObj.key);
    responseEntries = rawOutput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } else if (Array.isArray(inlinedResponses)) {
    console.log(`📥 Procesando ${inlinedResponses.length} respuestas inline del Batch...`);
    fs.writeFileSync(
      OUTPUT_PATH,
      inlinedResponses.map((r) => JSON.stringify(r)).join('\n') + '\n',
      'utf8'
    );
    responseEntries = inlinedResponses;
  } else {
    throw new Error(
      `No se encontró responsesFile ni inlinedResponses en la respuesta Batch: ${redactSecret(JSON.stringify(data), keyObj.key)}`
    );
  }

  console.log(`📦 Respuestas Batch recibidas: ${responseEntries.length} (esperadas: ${job.count})`);

  const { db, bucket } = getFirebaseClients();
  const cache = readJsonSafe(CACHE_PATH, {});
  const startedAt = Date.now();

  let generatedCount = 0;
  let failedCount = 0;
  let totalBytes = 0;
  let minBytes = Infinity;
  let maxBytes = 0;

  for (let i = 0; i < responseEntries.length; i++) {
    const entry = responseEntries[i];
    const safeId = entry.key || entry.customId || `unknown_${i}`;
    const meta = job.itemsMeta?.[safeId] || cache[safeId] || {};
    const wordDe = meta.de || safeId;
    const chapterTag = meta.chapterId ? `Kap ${meta.chapterId}` : 'Kap ?';
    const artDirector = meta.artDirector || 'batch';

    if (entry.error || (entry.status && entry.status.code && entry.status.code !== 0)) {
      const errDetail = JSON.stringify(entry.error || entry.status);
      console.error(`  ❌ [${wordDe} | ${safeId}] Error en Batch item: ${errDetail}`);
      failedCount++;
      continue;
    }

    const parts = entry.response?.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find(
      (p) => (p.inlineData && p.inlineData.data) || (p.inline_data && p.inline_data.data)
    );
    const b64Data = imagePart?.inlineData?.data || imagePart?.inline_data?.data;

    if (!b64Data) {
      const finishReason = entry.response?.candidates?.[0]?.finishReason || 'NO_IMAGE_PART';
      console.error(`  ❌ [${wordDe} | ${safeId}] Sin bytes de imagen (${finishReason}).`);
      failedCount++;
      continue;
    }

    try {
      const rawBuffer = Buffer.from(b64Data, 'base64');
      const jpegBuffer = await sharp(rawBuffer)
        .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80, mozjpeg: true })
        .toBuffer();

      const filePath = `flashcards/images/${safeId}_${Date.now()}.jpeg`;
      const file = bucket.file(filePath);
      await file.save(jpegBuffer, {
        metadata: {
          contentType: 'image/jpeg',
          cacheControl: 'public, max-age=31536000',
          metadata: {
            wordDe,
            provider: `${IMAGE_MODEL}-batch`,
            optimized: 'sharp-512x512-q80',
            artDirector,
            createdAt: new Date().toISOString(),
          },
        },
      });
      try {
        await file.makePublic();
      } catch {
        // bucket uniforme o ACL previa
      }

      const permanentUrl = `https://storage.googleapis.com/${bucket.name}/${filePath}`;
      await db.collection('global_flashcards').doc(safeId).set(
        {
          mediaType: 'image',
          imageUrl: permanentUrl,
          wordDe,
          provider: `${IMAGE_MODEL}-batch`,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      generatedCount++;
      totalBytes += jpegBuffer.length;
      if (jpegBuffer.length < minBytes) minBytes = jpegBuffer.length;
      if (jpegBuffer.length > maxBytes) maxBytes = jpegBuffer.length;
      const kb = (jpegBuffer.length / 1024).toFixed(1);

      console.log(
        `✅ [${generatedCount}/${responseEntries.length}] [${chapterTag}] ${wordDe} (${kb} KB, ${artDirector}) | ${permanentUrl}`
      );
    } catch (saveErr) {
      console.error(`  ❌ [${wordDe} | ${safeId}] Error optimizando/subiendo a GCS/Firestore: ${saveErr.message}`);
      failedCount++;
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  const avgKb = generatedCount > 0 ? (totalBytes / generatedCount / 1024).toFixed(1) : '0.0';
  const minKb = generatedCount > 0 ? (minBytes / 1024).toFixed(1) : '0.0';
  const maxKb = generatedCount > 0 ? (maxBytes / 1024).toFixed(1) : '0.0';

  console.log('\n═════════════════════════════════════════════════════════════════════');
  console.log('🎉 RESUMEN --collect — GEMINI BATCH API (50 % OFF)');
  console.log(`   - batchName                      : ${job.batchName}`);
  console.log(`   - Llave PAID usada               : ${job.keyId}`);
  console.log(`   - Imágenes generadas y cacheadas : ${generatedCount}`);
  console.log(`   - Fallidas / no generadas        : ${failedCount}`);
  console.log(`   - Tamaño promedio JPEG 512×512   : ${avgKb} KB (min ${minKb} KB / max ${maxKb} KB)`);
  console.log(`   - Duración carga GCS+Firestore   : ${elapsedSec}s`);
  console.log('═════════════════════════════════════════════════════════════════════\n');

  if (failedCount > 0 || (responseEntries.length > 0 && generatedCount === 0)) {
    throw new Error(`--collect finalizó con ${failedCount} tarjeta(s) fallida(s).`);
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const hasMode =
    args.isDryRun || args.isPrepare || args.isSubmit || args.isStatus || args.isCollect || args.isRun;

  if (!hasMode) {
    console.error(
      'Uso: node scripts/pregenerate_missing_catalog_images_batch.mjs [--chapters=4,5] [--limit=N] [--art-delay=2500] [--poll-interval=30000] (--dry-run | --prepare | --submit | --status | --collect | --run)'
    );
    process.exit(1);
  }

  const chapterDesc = args.chapters
    ? `Capítulos ${Array.from(args.chapters).sort((a, b) => a - b).join(', ')}`
    : 'Todos los Capítulos 1–21';
  const modeLabels = [
    args.isDryRun && 'DRY-RUN ($0)',
    args.isPrepare && 'PREPARE',
    args.isSubmit && 'SUBMIT',
    args.isStatus && 'STATUS',
    args.isCollect && 'COLLECT',
    args.isRun && 'RUN (prepare->submit->poll->collect)',
  ]
    .filter(Boolean)
    .join(' + ');

  console.log('═════════════════════════════════════════════════════════════════════');
  console.log(`🎨 DEUTSCHMEISTER PRO — BATCH API 50 % OFF (${IMAGE_MODEL})`);
  console.log(`   Modo   : ${modeLabels}`);
  console.log(`   Alcance: ${chapterDesc} | artDelay: ${args.artDelayMs}ms | poll: ${args.pollIntervalMs}ms`);
  if (args.limit) console.log(`   Límite : primeras ${args.limit} pendientes`);
  console.log('═════════════════════════════════════════════════════════════════════\n');

  if (args.isDryRun || args.isPrepare || args.isRun) {
    const { catalog, cachedCount, pending, queue } = await fetchPendingQueue(args);
    const { paidPool, artDirectorPool } = buildKeyPools();

    console.log('\n┌─────────────────────────────────────┬────────────┐');
    console.log('│ Resumen Catálogo Objetivo (Batch)   │ Cantidad   │');
    console.log('├─────────────────────────────────────┼────────────┤');
    console.log(`│ Candidatas únicas evaluadas         │ ${String(catalog.candidates.length).padStart(10)} │`);
    console.log(`│ Ya cubiertas safeId/slugId ($0)     │ ${String(cachedCount).padStart(10)} │`);
    console.log(`│ Faltantes reales sin ilustración    │ ${String(pending.length).padStart(10)} │`);
    console.log(`│ En cola para esta ejecución         │ ${String(queue.length).padStart(10)} │`);
    console.log('└─────────────────────────────────────┴────────────┘');
    console.log(`\n🔑 Pool PAID (${paidPool.length}): ${paidPool.map((k) => k.id).join(', ') || 'ninguna'}`);
    console.log(`🧠 Pool Director Arte (${artDirectorPool.length}): ${artDirectorPool.map((k) => k.id).join(', ') || 'ninguna'}`);

    if (args.isDryRun) {
      if (queue.length > 0) {
        console.log(`\n📋 Tarjetas pendientes en cola (${queue.length}):`);
        queue.forEach((q, idx) => {
          const styleTag = isVerbEntry(q.wordObj) ? 'Verb-Clay' : 'Obj-Iso';
          const conceptTag = q.wordObj.en ? 'EN' : 'ArtDir';
          console.log(
            `   ${String(idx + 1).padStart(3)}. [Kap ${q.chapterId} | ${styleTag} | ${conceptTag}] ${q.wordObj.de} -> ${q.safeId} (slug: ${q.slugId})`
          );
        });
      }
      console.log(
        `\n🧪 Simulación Batch finalizada ($0 spend). Costo estimado si se ejecuta: $${(queue.length * BATCH_UNIT_PRICE_USD).toFixed(4)} USD.`
      );
      return;
    }

    if (queue.length === 0) {
      console.log('\n🎉 No hay tarjetas pendientes en el alcance indicado. Nada que enviar a Batch API.');
      return;
    }

    if (args.isPrepare || args.isRun) {
      await runPrepare(args, queue);
    }
  }

  if (args.isSubmit || args.isRun) {
    await runSubmit(args);
  }

  if (args.isStatus) {
    await runStatus(args, false);
  } else if (args.isRun) {
    await runStatus(args, true);
  }

  if (args.isCollect || args.isRun) {
    await runCollect();
  }
}

main().catch((err) => {
  console.error('❌ Error no controlado:', err?.message || err);
  process.exit(1);
});
