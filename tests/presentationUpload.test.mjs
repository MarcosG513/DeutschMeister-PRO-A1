import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHAPTER_TO_MODULE_ID,
  PRESENTATION_FILENAME_REGEX,
  parsePresentationFilename,
  parseOnlyFilter,
  planPresentationUploads,
  readOfficialStudyPlanTitles,
} from '../scripts/upload_presentations.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const REAL_TWENTY_FILENAMES = [
  'Capítulo_1_Arquitectura_de_la_Oración_Alemana.pdf',
  'Capítulo_2_El_Sustantivo_en_Alemán.pdf',
  'Capítulo_3_Dominando_el_Acusativo_en_Alemán_A1.pdf',
  'Capítulo_4_Verbos_Separables_e_Inseparables_en_Alemán.pdf',
  'Capítulo_5_Verbos_Modales_en_Alemán A1.pdf',
  'Capítulo_6_El_Tiempo_en_Alemán_A1.pdf',
  'Capítulo_7_El_Dativo_en_Alemán.pdf',
  'Capítulo_8_El_Mapa_Espacial_del_Alemán.pdf',
  'Capítulo_9_El_Pasado_Hablado_en_Alemán.pdf',
  'Capítulo_10_Negación_y_Sintaxis_en_Alemán.pdf',
  'Capítulo_11_Declinación_de_Adjetivos_en_Alemán.pdf',
  'Capítulo_12_Guía_de_Examen_Goethe_A1.pdf',
  'Capítulo_13_Verbos_con_Preposición_en_Alemán.pdf',
  'Capítulo_14_Preguntas_Indirectas_y_Modales_en_Präteritum.pdf',
  'Capítulo_15_Sintaxis_Alemana_PRO.pdf',
  'Capítulo_16_Guía_DTZ_y_Comunicación_Técnica_Indoor.pdf',
  'Capítulo_17_Oraciones_Subordinadas_B1.pdf',
  'Capítulo_18_Conectores_y_Sintaxis_Alemana_B1.pdf',
  'Capítulo_19_Los_Pasados_en_Alemán.pdf',
  'Capítulo_20_Guía_de_Alemán_B1.pdf',
];

test('parsePresentationFilename and planPresentationUploads map all 20 real chapters cleanly', () => {
  const entries = REAL_TWENTY_FILENAMES.map((name, idx) => ({
    name,
    fullPath: `/tmp/${name}`,
    sizeBytes: (idx + 1) * 1024 * 1024,
  }));

  const titles = readOfficialStudyPlanTitles(path.join(REPO_ROOT, 'src/data/studyPlanModules.jsx'));
  const plan = planPresentationUploads(entries, { officialTitles: titles });

  assert.equal(plan.allMapped.length, 20);
  assert.equal(plan.selected.length, 20);
  assert.deepEqual(plan.duplicates, []);
  assert.deepEqual(plan.ignored, []);
  assert.deepEqual(plan.missingChapters, []);

  // Verify A1 (1-12 -> sp_1..sp_12), A2 (13-16 -> sp_a2_1..sp_a2_4), B1 (17-20 -> sp_13..sp_16)
  assert.equal(plan.selected[0].moduleId, 'sp_1');
  assert.equal(plan.selected[4].moduleId, 'sp_5'); // Space before A1
  assert.equal(plan.selected[11].moduleId, 'sp_12');
  assert.equal(plan.selected[12].moduleId, 'sp_a2_1');
  assert.equal(plan.selected[15].moduleId, 'sp_a2_4');
  assert.equal(plan.selected[16].moduleId, 'sp_13');
  assert.equal(plan.selected[18].moduleId, 'sp_15');
  assert.equal(plan.selected[18].storagePath, 'presentations/sp_15.pdf');
  assert.match(plan.selected[18].officialTitle, /^Capítulo 19:/);
  assert.equal(plan.selected[19].moduleId, 'sp_16');
  assert.equal(plan.selected[19].storagePath, 'presentations/sp_16.pdf');
  assert.match(plan.selected[19].officialTitle, /^Capítulo 20:/);
});

test('parsePresentationFilename handles NFD unicode, numeric prefixes, direct sp_ IDs and rejects invalid names', () => {
  const nfdName = 'Capi\u0301tulo_1_Test.pdf';
  assert.deepEqual(parsePresentationFilename(nfdName), {
    chapter: 1,
    moduleId: 'sp_1',
    storagePath: 'presentations/sp_1.pdf',
    normalizedName: 'Capítulo_1_Test.pdf',
  });

  assert.equal(parsePresentationFilename('07_Dativ.pdf')?.moduleId, 'sp_7');
  assert.equal(parsePresentationFilename('sp_a2_3.pdf')?.chapter, 15);
  assert.equal(parsePresentationFilename('SP_16.PDF')?.chapter, 20);

  assert.equal(parsePresentationFilename('notas.txt'), null);
  assert.equal(parsePresentationFilename('Capítulo_21_Extra.pdf'), null);
  assert.equal(parsePresentationFilename('Capítulo_0_Intro.pdf'), null);
});

test('planPresentationUploads reports duplicates, missing chapters and supports --only filters', () => {
  const subset = [
    { name: 'Capítulo_13_A.pdf', fullPath: '/a', sizeBytes: 100 },
    { name: 'Capítulo_13_Duplicado.pdf', fullPath: '/b', sizeBytes: 100 },
    { name: 'Capítulo_19_Pasados.pdf', fullPath: '/c', sizeBytes: 100 },
    { name: 'README.md', fullPath: '/d', sizeBytes: 10 },
  ];

  const only = parseOnlyFilter('13,sp_15');
  assert.deepEqual(Array.from(only).sort((a, b) => a - b), [13, 19]);

  const plan = planPresentationUploads(subset, { onlyChapters: only });
  assert.equal(plan.duplicates.length, 1);
  assert.equal(plan.duplicates[0].chapter, 13);
  assert.deepEqual(plan.ignored, ['README.md']);
  assert.equal(plan.missingChapters.length, 18);
  assert.deepEqual(
    plan.selected.map((s) => s.moduleId),
    ['sp_a2_1', 'sp_15']
  );

  assert.throws(() => parseOnlyFilter('25'), /desconocido/i);
  assert.throws(() => parseOnlyFilter('sp_99'), /desconocido/i);
});

test('storage.rules enforces Zero-Trust non-anonymous approved claims and exact sp_*.pdf allowlist', () => {
  const rulesText = fs.readFileSync(path.join(REPO_ROOT, 'storage.rules'), 'utf8');
  const firebaseConfigText = fs.readFileSync(path.join(REPO_ROOT, 'src/config/firebase.js'), 'utf8');
  const scriptText = fs.readFileSync(path.join(REPO_ROOT, 'scripts/upload_presentations.mjs'), 'utf8');
  const gitignoreText = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');

  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /sign_in_provider\s*!=\s*'anonymous'/);
  assert.match(rulesText, /request\.auth\.token\.approved\s*==\s*true/);
  assert.match(rulesText, /request\.auth\.token\.admin\s*==\s*true/);
  assert.match(rulesText, /match\s+\/presentations\/\{fileName\}/);
  assert.match(rulesText, /allow write:\s*if false;/);
  assert.match(rulesText, /match\s+\/\{allPaths=\*\*\}\s*\{\s*allow read, write:\s*if false;/);

  // Extract the exact regex from storage.rules and test all 20 module IDs + negative paths
  const regexMatch = rulesText.match(/fileName\.matches\('([^']+)'\)/);
  assert.ok(regexMatch, 'storage.rules must guard {fileName} with fileName.matches(...)');
  const unescaped = regexMatch[1].replace(/\\\\/g, '\\');
  const rulesRegex = new RegExp(unescaped);

  for (const moduleId of Object.values(CHAPTER_TO_MODULE_ID)) {
    const filename = `${moduleId}.pdf`;
    assert.ok(PRESENTATION_FILENAME_REGEX.test(filename));
    assert.ok(rulesRegex.test(filename), `Expected storage.rules regex to allow ${filename}`);
  }

  for (const invalid of ['sp_0.pdf', 'sp_17.pdf', 'sp_a2_0.pdf', 'sp_a2_5.pdf', 'sp_1.png', 'sp_1.pdf.exe', '../sp_1.pdf']) {
    assert.equal(rulesRegex.test(invalid), false, `storage.rules regex must reject ${invalid}`);
  }

  assert.match(firebaseConfigText, /getStorage/);
  assert.match(firebaseConfigText, /export const storage\s*=/);
  assert.doesNotMatch(scriptText, /\.makePublic\s*\(/);
  assert.doesNotMatch(scriptText, /firebaseStorageDownloadTokens/);
  assert.match(scriptText, /private,\s*max-age=86400/);
  assert.match(gitignoreText, /^presentations_source\/$/m);
});
