// scripts/pregenerate_missing_catalog_images.mjs
// Pre-generación selectiva de ilustraciones Soft Matte Clay para tarjetas faltantes en Capítulos 1–21
// Modelo imagen: gemini-3.1-flash-lite-image | Puente sin `en`: gemini-3.1-flash-lite | Bucket: deutschmeister-audio-vault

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

function parseCliArgs(argv) {
  const isDryRun = argv.includes('--dry-run');
  const onlyWithEn = argv.includes('--only-with-en');
  let chapters = null;
  let limit = null;
  let delayMs = 4500;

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
    } else if (arg.startsWith('--delay=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isFinite(val) && val >= 0) delayMs = val;
    } else if (arg === '--delay' && argv[i + 1]) {
      const val = parseInt(argv[++i], 10);
      if (Number.isFinite(val) && val >= 0) delayMs = val;
    }
  }

  return { isDryRun, onlyWithEn, chapters, limit, delayMs };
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

function loadCatalogCandidates(chapterFilter, onlyWithEn) {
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
  if (onlyWithEn) {
    scoped = scoped.filter((item) => Boolean(item.wordObj.en && item.wordObj.en.trim()));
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
  const defs = [
    { id: 'PAID_1', key: process.env.GEMINI_PAID_KEY, isPaid: true },
    { id: 'PAID_2', key: process.env.GEMINI_PAID_KEY_2, isPaid: true },
    { id: 'PAID_3', key: process.env.GEMINI_PAID_KEY_3, isPaid: true },
    { id: 'PAID_4', key: process.env.GEMINI_PAID_KEY_4, isPaid: true },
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

  const imagePool = allKeys.filter((k) => k.isPaid);
  const artDirectorPool = [
    ...allKeys.filter((k) => !k.isPaid),
    ...allKeys.filter((k) => k.isPaid),
  ];

  return { imagePool, artDirectorPool };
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

async function callArtDirectorForVisualConcept(wordObj, artDirectorPool) {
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
    const activeKeys = artDirectorPool.filter((k) => !k.textExhausted && !k.exhausted);
    if (activeKeys.length === 0) break;

    let modelNotFound = false;
    for (const keyObj of activeKeys) {
      try {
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
          const errMsg = `HTTP ${res.status}: ${errText}`;
          if (isModelUnavailableError(errMsg)) {
            modelNotFound = true;
            break;
          }
          if (isQuotaOrBillingExhaustion(errMsg)) {
            keyObj.textExhausted = true;
            continue;
          }
          if (res.status === 429) {
            continue;
          }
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

async function resolveVisualConcept(wordObj, artDirectorPool) {
  if (wordObj.en && String(wordObj.en).trim().length > 0) {
    return {
      concept: String(wordObj.en).replace(/[≠+].*$/g, '').trim(),
      source: 'en',
    };
  }
  return callArtDirectorForVisualConcept(wordObj, artDirectorPool);
}

async function generateCompressedImage(prompt, apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent?key=${apiKey}`;
  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig: { aspectRatio: '1:1' },
    },
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`HTTP ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const parts = data.candidates?.[0]?.content?.parts || [];
  const imagePart = parts.find((p) => p.inlineData && p.inlineData.data);
  if (!imagePart) {
    throw new Error(`${IMAGE_MODEL} no devolvió bytes de imagen inlineData.`);
  }

  const rawBuffer = Buffer.from(imagePart.inlineData.data, 'base64');
  return sharp(rawBuffer)
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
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

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const chapterDesc = args.chapters
    ? `Capítulos ${Array.from(args.chapters).sort((a, b) => a - b).join(', ')}`
    : 'Todos los Capítulos 1–21';

  console.log('═════════════════════════════════════════════════════════════════════');
  console.log(`🎨 DEUTSCHMEISTER PRO — FALTANTES CATÁLOGO K1–K21 (${IMAGE_MODEL})`);
  console.log(`   Modo: ${args.isDryRun ? '🧪 SIMULACIÓN (--dry-run, $0 Cost)' : '⚡ EJECUCIÓN REAL'}`);
  console.log(`   Alcance: ${chapterDesc} | Solo con EN: ${args.onlyWithEn ? 'Sí' : 'No (incluye puente Art Director)'} | Delay: ${args.delayMs} ms`);
  if (args.limit) console.log(`   Límite: primeras ${args.limit} pendientes`);
  console.log('═════════════════════════════════════════════════════════════════════\n');

  const catalog = loadCatalogCandidates(args.chapters, args.onlyWithEn);
  console.log(
    `📚 Catálogo AST leído: ${catalog.totalRaw} entradas brutas | ${catalog.totalUnique} únicas K1–K21 | ${catalog.exactClocksExcluded} relojes exactos excluidos | Evaluadas en filtro: ${catalog.candidates.length}`
  );

  const serviceAccount = JSON.parse(fs.readFileSync(resolveServiceAccountPath(), 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    storageBucket: STORAGE_BUCKET,
  });

  const db = admin.firestore();
  const bucket = admin.storage().bucket(STORAGE_BUCKET);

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
  const { imagePool, artDirectorPool } = buildKeyPools();

  console.log('\n┌─────────────────────────────────────┬────────────┐');
  console.log('│ Resumen Catálogo Objetivo           │ Cantidad   │');
  console.log('├─────────────────────────────────────┼────────────┤');
  console.log(`│ Candidatas únicas evaluadas         │ ${String(catalog.candidates.length).padStart(10)} │`);
  console.log(`│ Ya cubiertas safeId/slugId ($0)     │ ${String(cachedCount).padStart(10)} │`);
  console.log(`│ Faltantes reales sin ilustración    │ ${String(pending.length).padStart(10)} │`);
  console.log(`│ En cola para esta ejecución         │ ${String(queue.length).padStart(10)} │`);
  console.log('└─────────────────────────────────────┴────────────┘');

  console.log(`\n🔑 Pool imágenes PAID (${imagePool.length}): ${imagePool.map((k) => k.id).join(', ') || 'ninguna'}`);
  console.log(`🧠 Pool Director de Arte (${artDirectorPool.length}): ${artDirectorPool.map((k) => k.id).join(', ') || 'ninguna'}`);

  if (args.isDryRun || queue.length === 0) {
    if (queue.length > 0) {
      console.log(`\n📋 Tarjetas pendientes en cola (${queue.length}):`);
      queue.forEach((q, idx) => {
        const styleTag = isVerbEntry(q.wordObj) ? 'Verb-Clay' : 'Obj-Iso';
        const conceptTag = q.wordObj.en ? 'EN' : 'ArtDir';
        console.log(
          `   ${String(idx + 1).padStart(2)}. [Kap ${q.chapterId} | ${styleTag} | ${conceptTag}] ${q.wordObj.de} -> ${q.safeId} (slug: ${q.slugId})`
        );
      });
    }
    console.log('\n🧪 Simulación finalizada ($0 spend).');
    return;
  }

  if (imagePool.length === 0) {
    console.error('❌ No hay llaves GEMINI_PAID_KEY* configuradas en .env.');
    process.exit(1);
  }

  let generatedCount = 0;
  let failedCount = 0;
  let totalBytes = 0;
  let roundRobinIndex = 0;
  const artDirCounts = {};
  const generatedSamples = [];
  const startedAt = Date.now();

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const resolved = await resolveVisualConcept(item.wordObj, artDirectorPool);
    artDirCounts[resolved.source] = (artDirCounts[resolved.source] || 0) + 1;

    const prompt = buildImagePrompt(item.wordObj, resolved.concept);
    let jpegBuffer = null;
    let usedKeyId = null;

    while (true) {
      const activeKeys = imagePool.filter((k) => !k.exhausted);
      if (activeKeys.length === 0) break;

      roundRobinIndex = roundRobinIndex % activeKeys.length;
      const keyObj = activeKeys[roundRobinIndex];

      const elapsedSinceUse = Date.now() - keyObj.lastUsedAt;
      if (keyObj.lastUsedAt > 0 && elapsedSinceUse < args.delayMs) {
        await new Promise((r) => setTimeout(r, args.delayMs - elapsedSinceUse));
      }

      try {
        keyObj.lastUsedAt = Date.now();
        jpegBuffer = await generateCompressedImage(prompt, keyObj.key);
        usedKeyId = keyObj.id;
        roundRobinIndex = (roundRobinIndex + 1) % activeKeys.length;
        break;
      } catch (err) {
        const errMsg = err?.message || String(err);
        if (isQuotaOrBillingExhaustion(errMsg)) {
          keyObj.exhausted = true;
          keyObj.exhaustedReason = errMsg.slice(0, 140);
          console.warn(`  ⚠️ [Key: ${keyObj.id}] Cuota/billing agotado o bloqueado. Descartando del pool.`);
          continue;
        }
        if (errMsg.includes('429')) {
          const waitSec = Math.max(parseRetryDelaySec(errMsg) || 35, 35);
          console.warn(`  ⏳ [Key: ${keyObj.id}] 429 temporal. Esperando ${waitSec}s y rotando...`);
          roundRobinIndex = (roundRobinIndex + 1) % activeKeys.length;
          if (activeKeys.length === 1) {
            await new Promise((r) => setTimeout(r, waitSec * 1000));
          } else {
            keyObj.lastUsedAt = Date.now() + waitSec * 1000;
          }
          continue;
        }
        console.error(`  ❌ [${item.wordObj.de}] Error generando imagen con ${keyObj.id}: ${errMsg.slice(0, 200)}`);
        roundRobinIndex = (roundRobinIndex + 1) % activeKeys.length;
        break;
      }
    }

    if (!jpegBuffer) {
      if (imagePool.every((k) => k.exhausted)) {
        console.warn('\n🛑 Todas las llaves PAID agotaron cuota o fueron descartadas. Deteniendo lote.');
        break;
      }
      failedCount++;
      continue;
    }

    try {
      const filePath = `flashcards/images/${item.safeId}_${Date.now()}.jpeg`;
      const file = bucket.file(filePath);
      await file.save(jpegBuffer, {
        metadata: {
          contentType: 'image/jpeg',
          cacheControl: 'public, max-age=31536000',
          metadata: {
            wordDe: item.wordObj.de,
            provider: IMAGE_MODEL,
            optimized: 'sharp-512x512-q80',
            artDirector: resolved.source,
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
      await db.collection('global_flashcards').doc(item.safeId).set(
        {
          mediaType: 'image',
          imageUrl: permanentUrl,
          wordDe: item.wordObj.de,
          provider: IMAGE_MODEL,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      generatedCount++;
      totalBytes += jpegBuffer.length;
      const kb = (jpegBuffer.length / 1024).toFixed(1);
      generatedSamples.push({
        de: item.wordObj.de,
        safeId: item.safeId,
        kb: Number(kb),
        artDirector: resolved.source,
        concept: resolved.concept,
        url: permanentUrl,
      });

      console.log(
        `✅ [${generatedCount}/${queue.length}] [Kap ${item.chapterId}] ${item.wordObj.de} (${usedKeyId}, ${kb} KB, ${resolved.source}) -> "${resolved.concept}" | ${permanentUrl}`
      );
    } catch (saveErr) {
      console.error(`  ❌ [${item.safeId}] Error guardando en Storage/Firestore: ${saveErr.message}`);
      failedCount++;
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  const avgKb = generatedCount > 0 ? (totalBytes / generatedCount / 1024).toFixed(1) : '0.0';
  console.log('\n═════════════════════════════════════════════════════════════════════');
  console.log('🎉 RESUMEN FINAL — PREGENERACIÓN DE FALTANTES DEL CATÁLOGO');
  console.log(`   - Imágenes generadas y cacheadas : ${generatedCount}`);
  console.log(`   - Fallidas / no generadas        : ${failedCount}`);
  console.log(`   - Omitidas por caché previa ($0) : ${cachedCount}`);
  console.log(`   - Tamaño promedio JPEG 512×512   : ${avgKb} KB`);
  console.log(`   - Fuentes concepto visual        : ${JSON.stringify(artDirCounts)}`);
  console.log(`   - Duración total                 : ${elapsedSec}s`);
  console.log('═════════════════════════════════════════════════════════════════════\n');
}

main().catch((err) => {
  console.error('❌ Error no controlado:', err);
  process.exit(1);
});
