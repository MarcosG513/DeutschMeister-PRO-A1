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

test('HELP_TABS defines the exact 4 ordered Help Center tabs with plain-language labels', () => {
  assert.equal(HELP_TABS.length, 4);
  assert.deepEqual(
    HELP_TABS.map((t) => t.id),
    ['start', 'presentations', 'tools', 'faq']
  );
  for (const tab of HELP_TABS) {
    assert.ok(tab.label && tab.label.length > 0);
    assert.ok(tab.description && tab.description.length > 0);
  }
  const faqTab = HELP_TABS.find((t) => t.id === 'faq');
  assert.equal(faqTab?.shortLabel, 'Dudas');
});

test('PRESENTATIONS_GUIDE accurately reflects 24 private PDFs (20 Study Plan + 4 Goethe) and 5-PDF local cache without jargon', () => {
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
  assert.match(summaryBlob, /5 PDFs/i);
  assert.doesNotMatch(summaryBlob, /\bLRU\b|IndexedDB|Firebase Storage|Zero-Trust|Actualizar PDF/i);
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

test('Phase 1 UI contracts: 5-zone Drawer in App.jsx, Profile admin jump, clean HomeDashboard.jsx, and Explorer in MyRouteView.jsx', () => {
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
  const profileText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Profile.jsx'), 'utf8');
  const homeText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HomeDashboard.jsx'), 'utf8');
  const myRouteText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/MyRouteView.jsx'), 'utf8');

  // Drawer 5 zonas + accesos clave
  assert.match(appText, /Inicio y Mi Ruta/);
  assert.match(appText, /Clases y Vocabulario/);
  assert.match(appText, /Practicar: IA, Audio y Labs/);
  assert.match(appText, /Simulacros de Examen/);
  assert.match(appText, /Ayuda y Perfil/);
  assert.match(appText, /20 PDFs/);
  assert.match(appText, /4 PDFs/);
  assert.match(appText, /handleOpenSpecialView\('long_essay'\)/);
  assert.match(appText, /initialSection=\{profileInitialSection\}/);

  // Profile admin jump
  assert.match(profileText, /initialSection\s*=\s*null/);
  assert.match(profileText, /id="admin-access-panel"/);

  // HomeDashboard y MyRouteView accesibles y sin <h1> duplicado
  assert.doesNotMatch(homeText, /<h1\b/i, 'HomeDashboard must not render duplicate <h1>');
  assert.doesNotMatch(myRouteText, /<h1\b/i, 'MyRouteView must not render duplicate <h1>');
  const tabRoleIndex = myRouteText.indexOf('role="tab"');
  assert.ok(tabRoleIndex !== -1, 'Explorer tabs in MyRouteView must keep role="tab"');
  const tabChunk = myRouteText.slice(Math.max(0, tabRoleIndex - 150), tabRoleIndex + 300);
  assert.doesNotMatch(tabChunk, /aria-controls=/, 'Explorer tabs must not add aria-controls');
  assert.match(myRouteText, /useState\(true\)/);
  assert.match(myRouteText, /<span>PDF<\/span>/);
});

test('Phase 2 contracts: 100% parity between HELP_ACTION_IDS and App.jsx handleHelpAction', () => {
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
  const startIdx = appText.indexOf('const handleHelpAction =');
  assert.notEqual(startIdx, -1, 'App.jsx must define handleHelpAction');
  const endIdx = appText.indexOf('if (!user || user.isAnonymous', startIdx);
  assert.notEqual(endIdx, -1, 'Unable to bound handleHelpAction block');
  const handlerBlock = appText.slice(startIdx, endIdx);

  const allActionIds = Object.values(HELP_ACTION_IDS);
  assert.equal(allActionIds.length, 20);
  for (const id of allActionIds) {
    assert.ok(
      handlerBlock.includes(`case '${id}':`),
      `handleHelpAction in App.jsx is missing case '${id}':`
    );
  }
});

test('Phase 2 contracts: React.lazy loading, no eager catalog import, anti-collision tour, and Android Back LIFO in App.jsx', () => {
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');

  assert.match(appText, /const HelpCenterModal = lazy\(\(\) => import\('\.\/components\/HelpCenterModal'\)\)/);
  assert.match(appText, /const WelcomeTourModal = lazy\(\(\) => import\('\.\/components\/WelcomeTourModal'\)\)/);
  assert.ok(
    !appText.includes('./data/helpGuidesContent'),
    'App.jsx must not eagerly import helpGuidesContent so the main bundle stays lean'
  );

  // Persistencia y regla anti-colisión del Tour
  assert.match(appText, /dm_welcome_tour_v1_seen/);
  const tourGuardMatch = appText.match(/if \(isOnboardingOpen \|\| isPyramidDiagnosticOpen \|\| activePdfPresentation/);
  assert.ok(tourGuardMatch, 'App.jsx must enforce WelcomeTour anti-collision against OnboardingModal, PyramidDiagnosticModal, and SecurePdfViewerModal');

  // Orden estricto LIFO en backButton
  const backStart = appText.indexOf("CapacitorApp.addListener('backButton'");
  const backEnd = appText.indexOf('CapacitorApp.exitApp()', backStart);
  assert.ok(backStart !== -1 && backEnd !== -1);
  const backBlock = appText.slice(backStart, backEnd);

  const idxPdf = backBlock.indexOf('if (activePdfPresentation)');
  const idxFullscreen = backBlock.indexOf('if (fullscreenImage)');
  const idxHelp = backBlock.indexOf('if (helpCenterState.isOpen)');
  const idxTour = backBlock.indexOf('if (isWelcomeTourOpen)');
  const idxMenu = backBlock.indexOf('if (isMenuOpen)');
  const idxPyramid = backBlock.indexOf('if (isPyramidDiagnosticOpen)');

  assert.ok(idxPdf !== -1 && idxFullscreen > idxPdf);
  assert.ok(idxHelp > idxFullscreen);
  assert.ok(idxTour > idxHelp);
  assert.ok(idxMenu > idxTour);
  assert.ok(idxPyramid > idxMenu);
});

test('Phase 2 contracts: accessible ? buttons across global header, MyRouteView, and target views', () => {
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
  const myRouteText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/MyRouteView.jsx'), 'utf8');
  const presText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/PresentationViewer.jsx'), 'utf8');
  const pyrText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/SkillPyramidHub.jsx'), 'utf8');
  const readText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/ReadingComprehension.jsx'), 'utf8');
  const driveText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/DrivingMode.jsx'), 'utf8');

  assert.match(appText, /aria-label="Centro de Ayuda y Guías"/);
  assert.match(appText, /openHelpCenter\('tools',\s*'flashcards'\)/);
  assert.match(myRouteText, /onOpenHelp=\{onOpenHelpCenter\}/);
  assert.match(presText, /onOpenHelp\?\.\('presentations'\)/);
  assert.match(pyrText, /onOpenHelp\?\.\('start',\s*'pyramid'\)/);
  assert.match(readText, /onOpenHelp\?\.\('tools',\s*'leselabor'\)/);
  assert.match(driveText, /onOpenHelp\?\.\("tools",\s*"fahrmodus"\)/);
});

test('Phase 2 contracts: HelpCenterModal and WelcomeTourModal meet accessibility & UX specs', () => {
  const helpModalText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HelpCenterModal.jsx'), 'utf8');
  const tourModalText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/WelcomeTourModal.jsx'), 'utf8');

  assert.match(helpModalText, /role="dialog"/);
  assert.match(helpModalText, /role="tablist"/);
  assert.match(helpModalText, /role="tabpanel"/);
  assert.match(helpModalText, /Escape/);
  assert.match(helpModalText, /scrollIntoView/);
  assert.match(helpModalText, /filterToolsAtlas/);
  assert.match(helpModalText, /onReplayTour/);
  assert.match(helpModalText, /min-h-\[44px\]/);

  assert.match(tourModalText, /role="dialog"/);
  assert.match(tourModalText, /WELCOME_TOUR_STEPS/);
  assert.match(tourModalText, /Omitir/);
  assert.match(tourModalText, /Escape/);
  assert.match(tourModalText, /min-h-\[44px\]/);
});

test('Phase 1 v3.4.1 UX copy contracts: no technical jargon in user guides and silent PDF updates in SecurePdfViewerModal', () => {
  const forbiddenVisibleJargon =
    /IndexedDB|localforage|\bLRU\b|Firebase Storage|Zero-Trust|0 ms|\bPWA\b|Charon|WSOLA|\bDSP\b|Actualizar PDF|\bFAQ\b|\bSRS\b|\bPMI\b|\bTier\s*[12]\b|\bInput\b|\bOutput\b|110\s*MB/i;

  const visibleHelpCopy = JSON.stringify({
    tabs: HELP_TABS.map(({ label, shortLabel, description }) => ({ label, shortLabel, description })),
    zones: HELP_ZONES.map(({ label }) => label),
    start: START_GUIDE,
    presentations: PRESENTATIONS_GUIDE,
    tools: TOOLS_ATLAS.map(({ title, zoneBadge, whatIs, whenToUse, proTip, actionLabel, secondaryActionLabel }) => ({
      title,
      zoneBadge,
      whatIs,
      whenToUse,
      proTip,
      actionLabel,
      secondaryActionLabel,
    })),
    questions: FAQ_ITEMS.map(({ question, answer }) => ({ question, answer })),
    replay: REPLAY_TOUR_META,
    tour: WELCOME_TOUR_STEPS,
  });

  assert.doesNotMatch(
    visibleHelpCopy,
    forbiddenVisibleJargon,
    'Help guides content must remain 100% free of engineering jargon'
  );
  assert.ok(
    FAQ_ITEMS.some((item) => /actualizan solas/i.test(item.question) || /se actualizan/i.test(item.question)),
    'FAQ_ITEMS should explain automatic PDF updates'
  );

  const secureViewerText = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/SecurePdfViewerModal.jsx'),
    'utf8'
  );
  assert.doesNotMatch(secureViewerText, /Actualizar PDF/);
  assert.doesNotMatch(secureViewerText, /handleForceRefresh|forceRefreshNext/);
  assert.doesNotMatch(secureViewerText, /IndexedDB|\bLRU\b|Firebase Storage|Zero-Trust/i);
  assert.match(secureViewerText, /Guardado en tu teléfono/);
  assert.match(secureViewerText, /Cargado desde la nube/);
  assert.match(secureViewerText, /Abriendo presentación\.\.\./);

  const helpModalText = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/HelpCenterModal.jsx'),
    'utf8'
  );
  assert.doesNotMatch(helpModalText, /\bFAQ\b|IndexedDB|\bLRU\b|Charon|WSOLA|Zero-Trust/);

  const pyramidText = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/SkillPyramidHub.jsx'),
    'utf8'
  );
  assert.match(pyramidText, /Bloque 1 \(Básico\)/);
  assert.match(pyramidText, /Bloque 2 \(Intermedio\)/);
  assert.doesNotMatch(pyramidText, />Input</);
  assert.doesNotMatch(pyramidText, />Output</);
});
