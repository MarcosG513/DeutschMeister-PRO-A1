// scripts/upload_presentations.mjs
// Subida privada de las 24 presentaciones PDF (20 Clases Magistrales + 4 Goethe) al bucket Firebase Storage Zero-Trust.
// Nunca genera enlaces públicos ni llama makePublic().

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import admin from 'firebase-admin';

export const DEFAULT_STORAGE_BUCKET = 'deutschmeister-pro.firebasestorage.app';

export const CHAPTER_TO_MODULE_ID = Object.freeze({
  1: 'sp_1',
  2: 'sp_2',
  3: 'sp_3',
  4: 'sp_4',
  5: 'sp_5',
  6: 'sp_6',
  7: 'sp_7',
  8: 'sp_8',
  9: 'sp_9',
  10: 'sp_10',
  11: 'sp_11',
  12: 'sp_12',
  13: 'sp_a2_1',
  14: 'sp_a2_2',
  15: 'sp_a2_3',
  16: 'sp_a2_4',
  17: 'sp_13',
  18: 'sp_14',
  19: 'sp_15',
  20: 'sp_16',
});

export const MODULE_ID_TO_CHAPTER = Object.freeze(
  Object.fromEntries(
    Object.entries(CHAPTER_TO_MODULE_ID).map(([chapter, moduleId]) => [moduleId, Number(chapter)])
  )
);

export const GOETHE_MODULE_IDS = Object.freeze([
  'g_horen',
  'g_lesen',
  'g_schreiben',
  'g_sprechen',
]);

export const ALL_EXPECTED_MODULE_IDS = Object.freeze([
  ...Object.values(CHAPTER_TO_MODULE_ID),
  ...GOETHE_MODULE_IDS,
]);

const GOETHE_SORT_ORDER = Object.freeze({
  g_horen: 21,
  g_lesen: 22,
  g_schreiben: 23,
  g_sprechen: 24,
});

export const PRESENTATION_FILENAME_REGEX =
  /^(?:sp_(?:[1-9]|1[0-6]|a2_[1-4])|g_(?:horen|lesen|schreiben|sprechen))\.pdf$/;

export const CORS_ALLOWED_ORIGINS = Object.freeze([
  'https://deutschmeister-pro.web.app',
  'https://deutschmeister-pro.firebaseapp.com',
  'https://localhost',
  'http://localhost:5173',
  'http://localhost:5174',
  'capacitor://localhost',
]);

export const CORS_POLICY = Object.freeze([
  {
    origin: [...CORS_ALLOWED_ORIGINS],
    method: ['GET', 'HEAD', 'OPTIONS'],
    responseHeader: [
      'Content-Type',
      'Content-Length',
      'Content-Range',
      'Accept-Ranges',
      'ETag',
      'x-goog-meta-*',
    ],
    maxAgeSeconds: 3600,
  },
]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCRIPT_REPO_ROOT = path.resolve(__dirname, '..');

/**
 * Parsea el nombre de un archivo PDF local y lo mapea determinísticamente a su módulo (sp_* o g_*).
 */
export function parsePresentationFilename(filename) {
  if (!filename || typeof filename !== 'string') return null;
  const normalizedName = path.basename(filename).normalize('NFC').trim();
  if (!normalizedName.toLowerCase().endsWith('.pdf')) return null;

  // Soportar extensiones duplicadas en Windows (ej. g_schreiben.pdf.pdf) sin alterar el origen
  const stem = normalizedName.replace(/(?:\.pdf)+$/i, '').trim();
  if (!stem) return null;

  const directSpMatch = stem.match(/^(sp_(?:[1-9]|1[0-6]|a2_[1-4]))$/i);
  if (directSpMatch) {
    const moduleId = directSpMatch[1].toLowerCase();
    const chapter = MODULE_ID_TO_CHAPTER[moduleId];
    if (!chapter) return null;
    return {
      kind: 'studyPlan',
      chapter,
      sortOrder: chapter,
      moduleId,
      storagePath: `presentations/${moduleId}.pdf`,
      normalizedName,
    };
  }

  const directGoetheMatch = stem.match(/^(g_(?:horen|lesen|schreiben|sprechen))$/i);
  if (directGoetheMatch) {
    const moduleId = directGoetheMatch[1].toLowerCase();
    return {
      kind: 'goethe',
      chapter: null,
      sortOrder: GOETHE_SORT_ORDER[moduleId],
      moduleId,
      storagePath: `presentations/${moduleId}.pdf`,
      normalizedName,
    };
  }

  const chapterMatch =
    stem.match(/^(?:cap[ií]tulo|cap)[_\s-]*(\d{1,2})(?:[_\s.-]|$)/i) ||
    stem.match(/^(\d{1,2})[_\s.-]/);

  if (chapterMatch) {
    const chapter = Number.parseInt(chapterMatch[1], 10);
    const moduleId = CHAPTER_TO_MODULE_ID[chapter];
    if (!moduleId) return null;
    return {
      kind: 'studyPlan',
      chapter,
      sortOrder: chapter,
      moduleId,
      storagePath: `presentations/${moduleId}.pdf`,
      normalizedName,
    };
  }

  const asciiStem = stem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const goetheKeywordMatch = asciiStem.match(
    /(?:^|[\s_.-])(horen|lesen|schreiben|sprechen)(?:$|[\s_.-])/i
  );
  if (goetheKeywordMatch) {
    const moduleId = `g_${goetheKeywordMatch[1].toLowerCase()}`;
    return {
      kind: 'goethe',
      chapter: null,
      sortOrder: GOETHE_SORT_ORDER[moduleId],
      moduleId,
      storagePath: `presentations/${moduleId}.pdf`,
      normalizedName,
    };
  }

  return null;
}

/**
 * Parsea `--only=...` aceptando capítulos `1..20`, IDs (`sp_*`, `g_*`), nombres Goethe o `goethe`.
 */
export function parseOnlyFilter(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') {
    throw new Error(
      'El filtro --only requiere al menos un capítulo (1..20), módulo Goethe o ID (sp_* / g_*).'
    );
  }
  const tokens = rawValue
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error('El filtro --only no contiene valores válidos.');
  }

  const moduleIds = new Set();
  for (const token of tokens) {
    const lower = token.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (lower === 'goethe') {
      for (const gid of GOETHE_MODULE_IDS) moduleIds.add(gid);
      continue;
    }
    if (ALL_EXPECTED_MODULE_IDS.includes(lower)) {
      moduleIds.add(lower);
      continue;
    }
    if (['horen', 'lesen', 'schreiben', 'sprechen'].includes(lower)) {
      moduleIds.add(`g_${lower}`);
      continue;
    }
    if (/^\d{1,2}$/.test(token)) {
      const num = Number.parseInt(token, 10);
      if (Object.prototype.hasOwnProperty.call(CHAPTER_TO_MODULE_ID, num)) {
        moduleIds.add(CHAPTER_TO_MODULE_ID[num]);
        continue;
      }
    }
    throw new Error(`Capítulo o módulo desconocido en --only: "${token}"`);
  }
  return moduleIds;
}

/**
 * Resuelve la raíz del repositorio principal incluso cuando se ejecuta desde un git worktree.
 */
export function resolveMainRepoRoot(currentRoot = SCRIPT_REPO_ROOT) {
  try {
    const gitCommonDir = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: currentRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!gitCommonDir) return null;
    const resolved = path.resolve(currentRoot, gitCommonDir);
    if (path.basename(resolved) === '.git') {
      return path.dirname(resolved);
    }
  } catch {
    // Fallback silencioso fuera de un repo git
  }
  return null;
}

/**
 * Localiza la carpeta `presentations_source` (explicitDir -> local -> raíz principal -> fallback).
 */
export function resolvePresentationSourceDir({ explicitDir = null, currentRoot = SCRIPT_REPO_ROOT } = {}) {
  if (explicitDir && typeof explicitDir === 'string') {
    return path.resolve(currentRoot, explicitDir);
  }
  const localCandidate = path.join(currentRoot, 'presentations_source');
  if (fs.existsSync(localCandidate)) {
    return localCandidate;
  }
  const mainRepoRoot = resolveMainRepoRoot(currentRoot);
  if (mainRepoRoot) {
    const mainCandidate = path.join(mainRepoRoot, 'presentations_source');
    if (fs.existsSync(mainCandidate)) {
      return mainCandidate;
    }
  }
  return localCandidate;
}

/**
 * Localiza `serviceAccountKey.json` en raíz local, env var o raíz principal (worktree-aware).
 */
export function resolveServiceAccountPath({ explicitPath = null, currentRoot = SCRIPT_REPO_ROOT } = {}) {
  const candidates = [];
  if (explicitPath) candidates.push(path.resolve(currentRoot, explicitPath));
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    candidates.push(path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS));
  }
  candidates.push(path.join(currentRoot, 'serviceAccountKey.json'));
  const mainRepoRoot = resolveMainRepoRoot(currentRoot);
  if (mainRepoRoot) {
    candidates.push(path.join(mainRepoRoot, 'serviceAccountKey.json'));
  }
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

/**
 * Extrae los títulos oficiales de `src/data/studyPlanModules.jsx`.
 */
export function readOfficialStudyPlanTitles(
  studyPlanPath = path.join(SCRIPT_REPO_ROOT, 'src', 'data', 'studyPlanModules.jsx')
) {
  if (!fs.existsSync(studyPlanPath)) return {};
  const source = fs.readFileSync(studyPlanPath, 'utf8');
  const titles = {};
  const moduleBlockRegex = /id:\s*'(sp_(?:a2_\d+|\d+))'[\s\S]*?title:\s*'([^']+)'/g;
  let match;
  while ((match = moduleBlockRegex.exec(source)) !== null) {
    titles[match[1]] = match[2];
  }
  return titles;
}

/**
 * Extrae los títulos oficiales combinados de Plan de Estudios (`sp_*`) y Goethe (`g_*`).
 */
export function readOfficialPresentationTitles(repoRoot = SCRIPT_REPO_ROOT) {
  const titles = readOfficialStudyPlanTitles(
    path.join(repoRoot, 'src', 'data', 'studyPlanModules.jsx')
  );
  const goethePath = path.join(repoRoot, 'src', 'data', 'goetheModules.jsx');
  if (fs.existsSync(goethePath)) {
    const source = fs.readFileSync(goethePath, 'utf8');
    const goetheBlockRegex = /id:\s*'(g_(?:horen|lesen|schreiben|sprechen))'[\s\S]*?title:\s*'([^']+)'/g;
    let match;
    while ((match = goetheBlockRegex.exec(source)) !== null) {
      titles[match[1]] = match[2];
    }
  }
  return titles;
}

/**
 * Planifica qué archivos locales corresponden a las 24 presentaciones (20 Study Plan + 4 Goethe),
 * reportando duplicados, archivos ignorados y módulos/capítulos faltantes.
 */
export function planPresentationUploads(
  fileEntries,
  { onlyModules = null, onlyChapters = null, officialTitles = {} } = {}
) {
  const byModuleId = new Map();
  const duplicates = [];
  const ignored = [];

  for (const entry of fileEntries) {
    const parsed = parsePresentationFilename(entry?.name);
    if (!parsed) {
      ignored.push(entry?.name || '');
      continue;
    }
    const item = {
      kind: parsed.kind,
      chapter: parsed.chapter,
      sortOrder: parsed.sortOrder,
      moduleId: parsed.moduleId,
      storagePath: parsed.storagePath,
      fileName: parsed.normalizedName,
      fullPath: entry.fullPath || entry.name,
      sizeBytes: Number(entry.sizeBytes || 0),
      officialTitle: officialTitles[parsed.moduleId] || '',
    };
    if (byModuleId.has(parsed.moduleId)) {
      duplicates.push({
        moduleId: parsed.moduleId,
        chapter: parsed.chapter,
        existing: byModuleId.get(parsed.moduleId).fileName,
        duplicate: item.fileName,
      });
      continue;
    }
    byModuleId.set(parsed.moduleId, item);
  }

  const allMapped = Array.from(byModuleId.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  const missingChapters = [];
  for (let ch = 1; ch <= 20; ch += 1) {
    if (!byModuleId.has(CHAPTER_TO_MODULE_ID[ch])) {
      missingChapters.push(ch);
    }
  }
  const missingModules = ALL_EXPECTED_MODULE_IDS.filter((id) => !byModuleId.has(id));

  let effectiveOnlyModules = onlyModules;
  if (!effectiveOnlyModules && onlyChapters) {
    effectiveOnlyModules = new Set(
      Array.from(onlyChapters)
        .map((ch) => CHAPTER_TO_MODULE_ID[ch])
        .filter(Boolean)
    );
  }

  const selected = effectiveOnlyModules
    ? allMapped.filter((item) => effectiveOnlyModules.has(item.moduleId))
    : allMapped;

  return {
    allMapped,
    selected,
    duplicates,
    ignored,
    missingChapters,
    missingModules,
  };
}

function parseCliArgs(argv) {
  const opts = {
    dryRun: false,
    configureCors: false,
    only: null,
    dir: null,
    bucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || DEFAULT_STORAGE_BUCKET,
    serviceAccount: null,
  };

  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--configure-cors') opts.configureCors = true;
    else if (arg.startsWith('--only=')) opts.only = arg.slice('--only='.length);
    else if (arg.startsWith('--dir=')) opts.dir = arg.slice('--dir='.length);
    else if (arg.startsWith('--bucket=')) opts.bucket = arg.slice('--bucket='.length);
    else if (arg.startsWith('--service-account=')) {
      opts.serviceAccount = arg.slice('--service-account='.length);
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else {
      throw new Error(`Argumento no reconocido: ${arg}`);
    }
  }
  return opts;
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function initStorageBucket({ bucketName, serviceAccountPath }) {
  if (!serviceAccountPath) {
    throw new Error(
      'No se encontró serviceAccountKey.json (ni GOOGLE_APPLICATION_CREDENTIALS). Requerido para autenticar Firebase Admin SDK.'
    );
  }
  const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
  if (admin.apps.length === 0) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: bucketName,
    });
  }
  return admin.storage().bucket(bucketName);
}

async function runCli() {
  dotenv.config({ path: path.join(SCRIPT_REPO_ROOT, '.env') });
  const opts = parseCliArgs(process.argv.slice(2));

  if (opts.help) {
    console.log(
      'Uso: node scripts/upload_presentations.mjs [--dry-run] [--only=13,14,g_horen,goethe] [--dir="..."] [--bucket="..."] [--configure-cors]'
    );
    return;
  }

  const onlyModules = opts.only ? parseOnlyFilter(opts.only) : null;

  if (opts.configureCors && opts.dryRun) {
    console.log(`CORS planificado para bucket gs://${opts.bucket}:`);
    console.log(JSON.stringify(CORS_POLICY, null, 2));
  } else if (opts.configureCors) {
    const saPath = resolveServiceAccountPath({ explicitPath: opts.serviceAccount });
    const bucket = initStorageBucket({ bucketName: opts.bucket, serviceAccountPath: saPath });
    await bucket.setCorsConfiguration([...CORS_POLICY]);
    console.log(`✅ Política CORS aplicada correctamente a gs://${opts.bucket}`);
    if (!opts.only) {
      return;
    }
  }

  const sourceDir = resolvePresentationSourceDir({ explicitDir: opts.dir });
  if (!fs.existsSync(sourceDir)) {
    throw new Error(`No existe la carpeta de origen de PDFs: ${sourceDir}`);
  }

  const dirEntries = fs.readdirSync(sourceDir, { withFileTypes: true });
  const fileEntries = dirEntries
    .filter((d) => d.isFile())
    .map((d) => {
      const fullPath = path.join(sourceDir, d.name);
      return {
        name: d.name,
        fullPath,
        sizeBytes: fs.statSync(fullPath).size,
      };
    });

  const officialTitles = readOfficialPresentationTitles();
  const plan = planPresentationUploads(fileEntries, { onlyModules, officialTitles });

  if (opts.dryRun) {
    console.log(`\n📁 Carpeta origen: ${sourceDir}`);
    console.log(`🪣 Bucket destino: gs://${opts.bucket} (privado, sin enlaces públicos)\n`);
    console.table(
      plan.selected.map((item) => ({
        Cap: item.chapter ?? 'Goethe',
        ID: item.moduleId,
        Archivo_Local: item.fileName,
        Titulo_Oficial_App: item.officialTitle || '(sin título)',
        Ruta_Storage: item.storagePath,
        Tamano: formatMb(item.sizeBytes),
      }))
    );

    const totalBytes = plan.selected.reduce((acc, item) => acc + item.sizeBytes, 0);
    console.log(
      `Resumen: ${plan.selected.length} seleccionado(s) | ${plan.allMapped.length}/24 presentaciones detectadas (20 Plan de Estudios + 4 Goethe) | Total seleccionado: ${formatMb(totalBytes)}`
    );

    if (plan.ignored.length > 0) {
      console.warn(`⚠️ Archivos ignorados (${plan.ignored.length}): ${plan.ignored.join(', ')}`);
    }
    if (plan.duplicates.length > 0) {
      console.error('❌ Módulos duplicados detectados:', plan.duplicates);
      process.exitCode = 1;
      return;
    }
    if (plan.missingModules.length > 0) {
      console.error(`❌ Presentaciones faltantes (${plan.missingModules.length}): ${plan.missingModules.join(', ')}`);
      process.exitCode = 1;
      return;
    }
    console.log('✅ Validación --dry-run completa: 24/24 presentaciones mapeadas sin duplicados ni faltantes.');
    return;
  }

  if (plan.duplicates.length > 0) {
    throw new Error(`Existen módulos duplicados: ${JSON.stringify(plan.duplicates)}`);
  }
  if (!onlyModules && plan.missingModules.length > 0) {
    throw new Error(`Faltan presentaciones requeridas: ${plan.missingModules.join(', ')}`);
  }
  if (plan.selected.length === 0) {
    throw new Error('No hay archivos seleccionados para subir.');
  }

  const saPath = resolveServiceAccountPath({ explicitPath: opts.serviceAccount });
  const bucket = initStorageBucket({ bucketName: opts.bucket, serviceAccountPath: saPath });

  let succeeded = 0;
  let failed = 0;

  for (const item of plan.selected) {
    try {
      await bucket.upload(item.fullPath, {
        destination: item.storagePath,
        metadata: {
          contentType: 'application/pdf',
          cacheControl: 'private, max-age=86400',
          metadata: {
            moduleId: item.moduleId,
            kind: item.kind,
            chapterNumber: item.chapter !== null ? String(item.chapter) : 'goethe',
            sourceFileName: item.fileName,
            uploadedAt: new Date().toISOString(),
          },
        },
      });
      succeeded += 1;
      console.log(`✅ [${item.moduleId} -> ${item.storagePath}] Subido (${formatMb(item.sizeBytes)})`);
    } catch (err) {
      failed += 1;
      console.error(`❌ [${item.moduleId} -> ${item.storagePath}] Error: ${err?.message || err}`);
      if (err?.code === 404 || String(err?.message || '').includes('specified bucket does not exist')) {
        console.error(
          '👉 Verifica que Firebase Storage esté inicializado en https://console.firebase.google.com/project/deutschmeister-pro/storage'
        );
      }
    }
  }

  console.log(`\nResultado final: ${succeeded} subido(s), ${failed} fallido(s).`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

const isMainEntry =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainEntry) {
  runCli().catch((err) => {
    console.error('❌ Error fatal en upload_presentations:', err?.message || err);
    process.exit(1);
  });
}
