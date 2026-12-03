import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FAQ_ITEMS,
  HELP_ACTION_IDS,
  HELP_TABS,
  HELP_ZONES,
  PRESENTATIONS_GUIDE,
  REPLAY_TOUR_META,
  START_GUIDE,
  TOOLS_ATLAS,
  WELCOME_TOUR_STEPS,
  filterToolsAtlas,
} from '../src/data/helpGuidesContent.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('HELP_TABS defines the exact 4 ordered Help Center tabs', () => {
  assert.equal(HELP_TABS.length, 4);
  assert.deepEqual(
    HELP_TABS.map((t) => t.id),
    ['start', 'presentations', 'tools', 'faq']
  );
  for (const tab of HELP_TABS) {
    assert.ok(tab.label && tab.label.length > 0);
    assert.ok(tab.description && tab.description.length > 0);
  }
});

test('PRESENTATIONS_GUIDE accurately reflects 24 private PDFs (20 Study Plan + 4 Goethe) and 5-PDF LRU cache', () => {
  assert.equal(PRESENTATIONS_GUIDE.totalCount, 24);
  assert.equal(PRESENTATIONS_GUIDE.studyPlanCount, 20);
  assert.equal(PRESENTATIONS_GUIDE.goetheCount, 4);
  assert.equal(
    PRESENTATIONS_GUIDE.studyPlanCount + PRESENTATIONS_GUIDE.goetheCount,
    PRESENTATIONS_GUIDE.totalCount
  );
  assert.equal(PRESENTATIONS_GUIDE.offlineLruLimit, 5);

  const summaryBlob = JSON.stringify(PRESENTATIONS_GUIDE);
  assert.match(summaryBlob, /24/);
  assert.match(summaryBlob, /20/);
  assert.match(summaryBlob, /4/);
  assert.match(summaryBlob, /LRU/);
  assert.equal(PRESENTATIONS_GUIDE.steps.length, 3);
  assert.equal(PRESENTATIONS_GUIDE.breakdown.length, 4);
});

test('START_GUIDE defines 2 paths, 4-step daily routine, and the 4 official colorLegend articles', () => {
  assert.equal(START_GUIDE.paths.length, 2);
  assert.equal(START_GUIDE.dailyRoutine.length, 4);
  assert.equal(START_GUIDE.colorLegend.length, 4);

  const articles = START_GUIDE.colorLegend.map((entry) => entry.article);
  assert.deepEqual(articles, ['der', 'die', 'das', 'plural']);

  const colors = START_GUIDE.colorLegend.map((entry) => entry.colorName.toLowerCase());
  assert.deepEqual(colors, ['azul', 'rojo', 'verde', 'naranja']);
});

test('TOOLS_ATLAS defines 9 complete tool cards with valid zones and HELP_ACTION_IDS links', () => {
  assert.equal(TOOLS_ATLAS.length, 9);
  const validZones = new Set(HELP_ZONES.map((z) => z.id).filter((id) => id !== 'all'));
  const validActionIds = new Set(Object.values(HELP_ACTION_IDS));

  for (const tool of TOOLS_ATLAS) {
    assert.ok(tool.id, 'Tool must have id');
    assert.ok(validZones.has(tool.zone), `Invalid zone "${tool.zone}" on tool ${tool.id}`);
    assert.ok(tool.title?.trim(), `Tool ${tool.id} must have title`);
    assert.ok(tool.whatIs?.trim(), `Tool ${tool.id} must have whatIs`);
    assert.ok(tool.whenToUse?.trim(), `Tool ${tool.id} must have whenToUse`);
    assert.ok(tool.proTip?.trim(), `Tool ${tool.id} must have proTip`);
    assert.ok(Array.isArray(tool.keywords) && tool.keywords.length > 0, `Tool ${tool.id} must have keywords`);
    assert.ok(
      validActionIds.has(tool.actionId),
      `Tool ${tool.id} actionId "${tool.actionId}" must exist in HELP_ACTION_IDS`
    );
    if (tool.secondaryActionId) {
      assert.ok(
        validActionIds.has(tool.secondaryActionId),
        `Tool ${tool.id} secondaryActionId "${tool.secondaryActionId}" must exist in HELP_ACTION_IDS`
      );
    }
  }
});

test('filterToolsAtlas supports accent-insensitive search, zone filtering, and combined queries', () => {
  assert.equal(filterToolsAtlas('', 'all').length, 9);
  assert.equal(filterToolsAtlas('   ', '').length, 9);

  const drivingMatches = filterToolsAtlas('conduccion', 'all');
  assert.ok(drivingMatches.some((t) => t.id === 'fahrmodus'));

  const verbPrepMatches = filterToolsAtlas('preposicion', 'practica_ia');
  assert.ok(verbPrepMatches.some((t) => t.id === 'grammar_labs'));

  const examPdfMatches = filterToolsAtlas('pdf', 'examenes');
  assert.equal(examPdfMatches.length, 1);
  assert.equal(examPdfMatches[0].id, 'goethe_exams');

  const offlineMatches = filterToolsAtlas('', 'offline');
  assert.equal(offlineMatches.length, 1);
  assert.equal(offlineMatches[0].id, 'offline_profile');

  // Garantizar que también responde a búsqueda libre sin acentos
  const allClases = filterToolsAtlas('', 'clases');
  assert.equal(allClases.length, 3);
  const pronunciationSearch = filterToolsAtlas('pronunciacion', 'clases');
  assert.ok(pronunciationSearch.some((t) => t.id === 'flashcards'));
});

test('FAQ_ITEMS (5 questions), REPLAY_TOUR_META, and WELCOME_TOUR_STEPS (3 steps) are complete', () => {
  assert.equal(FAQ_ITEMS.length, 5);
  for (const item of FAQ_ITEMS) {
    assert.ok(item.id && item.question?.trim() && item.answer?.trim());
  }
  assert.ok(REPLAY_TOUR_META.label.includes('3 pasos'));
  assert.equal(WELCOME_TOUR_STEPS.length, 3);
  assert.deepEqual(
    WELCOME_TOUR_STEPS.map((s) => s.id),
    ['choose_path', 'presentations_24', 'contextual_help']
  );
});

test('helpGuidesContent.js is pure ESM (no React/DOM/Drive links/obsolete counts)', () => {
  const source = fs.readFileSync(path.join(REPO_ROOT, 'src/data/helpGuidesContent.js'), 'utf8');
  assert.doesNotMatch(source, /from\s+['"]react(?:-dom)?['"]/);
  assert.doesNotMatch(source, /\b(window|document)\./);
  assert.doesNotMatch(source, /drive\.google\.com/i);
  assert.doesNotMatch(source, /11\s+clases/i);
});

test('Phase 1 UI contracts: 5-zone Drawer in App.jsx, Profile admin jump, and simplified HomeDashboard.jsx', () => {
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
  const profileText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Profile.jsx'), 'utf8');
  const homeText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HomeDashboard.jsx'), 'utf8');

  // Drawer 5 zonas + accesos clave
  assert.match(appText, /Inicio y Mi Ruta/);
  assert.match(appText, /Clases y Vocabulario/);
  assert.match(appText, /Practicar: IA, Audio y Labs/);
  assert.match(appText, /Exámenes Oficiales/);
  assert.match(appText, /Ayuda y Perfil/);
  assert.match(appText, /20 PDFs/);
  assert.match(appText, /4 PDFs/);
  assert.match(appText, /handleOpenSpecialView\('long_essay'\)/);
  assert.match(appText, /initialSection=\{profileInitialSection\}/);

  // Profile admin jump
  assert.match(profileText, /initialSection\s*=\s*null/);
  assert.match(profileText, /id="admin-access-panel"/);

  // HomeDashboard accesible y simplificado
  assert.doesNotMatch(homeText, /<h1\b/i, 'HomeDashboard must not render duplicate <h1>');
  const tabRoleIndex = homeText.indexOf('role="tab"');
  assert.ok(tabRoleIndex !== -1, 'Explorer tabs must keep role="tab"');
  const tabChunk = homeText.slice(Math.max(0, tabRoleIndex - 150), tabRoleIndex + 300);
  assert.doesNotMatch(tabChunk, /aria-controls=/, 'Explorer tabs must not add aria-controls');
  assert.match(homeText, /useState\(true\)/);
  assert.match(homeText, /const \[isPracticeOpen, setIsPracticeOpen\] = useState\(false\)/);
  assert.match(homeText, /<span>PDF<\/span>/);
  assert.match(homeText, /Ver Presentaciones PDF/);
});
