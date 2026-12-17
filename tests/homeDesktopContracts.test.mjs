import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HOME_DESKTOP_ACTION_IDS,
  HOME_DESKTOP_SECTIONS,
  getHomeDesktopItemById,
} from '../src/data/homeDesktopCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const STUDENT_JARGON_REGEX = /\b(SRS|WSOLA|DSP|Charon|STT|TTS|IndexedDB|localforage|LRU|Firebase|Zero-Trust|PWA|JSON|SSE|API|PDF)\b/;

test('Home desktop catalog contract: 3x4 sections, 5 direct + 7 sheets, zero PDF/jargon, 100% App.jsx coverage', () => {
  assert.equal(HOME_DESKTOP_SECTIONS.length, 3, 'Catalog must contain exactly 3 sections');
  assert.deepEqual(
    HOME_DESKTOP_SECTIONS.map((s) => s.title),
    ['Aprender', 'IA, Audio y Lectura', 'Talleres y Exámenes']
  );

  const allItems = HOME_DESKTOP_SECTIONS.flatMap((s) => s.items);
  assert.equal(allItems.length, 12, 'Catalog must contain exactly 12 desktop buttons (3x4)');
  for (const section of HOME_DESKTOP_SECTIONS) {
    assert.equal(section.items.length, 4, `Section "${section.title}" must have 4 buttons`);
  }

  const directItems = allItems.filter((item) => item.kind === 'direct');
  const sheetItems = allItems.filter((item) => item.kind === 'sheet');
  assert.equal(directItems.length, 5, 'Must have exactly 5 direct 1-tap items');
  assert.equal(sheetItems.length, 7, 'Must have exactly 7 subcategory sheet items');

  for (const item of directItems) {
    assert.equal(item.hasSubcategories, false, `Direct item ${item.id} must have hasSubcategories: false`);
    assert.ok(item.actionId, `Direct item ${item.id} must define actionId`);
    assert.equal(getHomeDesktopItemById(item.id)?.id, item.id);
  }

  for (const item of sheetItems) {
    assert.equal(item.hasSubcategories, true, `Sheet item ${item.id} must have hasSubcategories: true`);
    assert.ok(Array.isArray(item.items) && item.items.length >= 2, `Sheet item ${item.id} must have >=2 sheet items`);
    assert.equal(getHomeDesktopItemById(item.id)?.id, item.id);
  }

  // Zero "PDF" or technical jargon in any visible catalog label/title/description
  for (const section of HOME_DESKTOP_SECTIONS) {
    assert.ok(!STUDENT_JARGON_REGEX.test(section.title), `Section title leaked jargon: ${section.title}`);
    for (const item of section.items) {
      for (const text of [item.label, item.sheetTitle, item.sheetSubtitle].filter(Boolean)) {
        assert.ok(!STUDENT_JARGON_REGEX.test(text), `Catalog item "${item.id}" leaked jargon/PDF: ${text}`);
      }
      for (const sub of item.items || []) {
        for (const text of [sub.title, sub.description, sub.badge].filter(Boolean)) {
          assert.ok(!STUDENT_JARGON_REGEX.test(text), `Subcategory "${sub.actionId}" leaked jargon/PDF: ${text}`);
        }
      }
    }
  }

  // 100% coverage of all 27 HOME_DESKTOP_ACTION_IDS inside handleDesktopAction in src/App.jsx
  const actionValues = Object.values(HOME_DESKTOP_ACTION_IDS);
  assert.equal(actionValues.length, 27, 'HOME_DESKTOP_ACTION_IDS must declare exactly 27 actions');
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
  const handlerStart = appText.indexOf('handleDesktopAction');
  assert.ok(handlerStart !== -1, 'App.jsx must define handleDesktopAction');
  const handlerSlice = appText.slice(handlerStart, handlerStart + 7000);
  for (const key of Object.keys(HOME_DESKTOP_ACTION_IDS)) {
    assert.ok(
      handlerSlice.includes(`HOME_DESKTOP_ACTION_IDS.${key}`),
      `handleDesktopAction in src/App.jsx missing case for HOME_DESKTOP_ACTION_IDS.${key}`
    );
  }
});

test('HomeDashboard contract: single Hero (<h2>), Hablar hoy + Llamar, indicator dot only on sheets, zero PDF', () => {
  const homeText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HomeDashboard.jsx'), 'utf8');

  assert.doesNotMatch(homeText, /<h1\b/i, 'HomeDashboard must not render <h1>');
  assert.match(homeText, /aria-labelledby="home-hero-heading"/);
  assert.match(homeText, /<h2[^>]*id="home-hero-heading"/);
  assert.match(homeText, /TU PASO DE HOY/);
  assert.match(homeText, /Empezar ahora/);
  assert.match(homeText, /Hablar hoy:/);
  assert.match(homeText, /aria-label="Llamada en vivo de 10 minutos"/);
  assert.match(homeText, />\s*Llamar\s*</);

  // Corner indicator dot and aria-haspopup="dialog" conditional on isSheet
  assert.match(homeText, /aria-haspopup=\{isSheet \? 'dialog' : undefined\}/);
  assert.match(homeText, /\{isSheet && \(\s*<span[^>]*aria-hidden="true"[^>]*rounded-full/);

  // No PDF mentions or duplicate ? / Fahrmodus clutter
  assert.doesNotMatch(homeText, /\bPDF\b/);
  assert.doesNotMatch(homeText, /¿Primera vez o dudas/);
  assert.doesNotMatch(homeText, /Tu Ruta Activa/);
});

test('BottomNavBar contract: accessible <nav>, aria-current="page", no tablist, safe-area & immersive hiding', () => {
  const navText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/BottomNavBar.jsx'), 'utf8');
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');

  assert.match(navText, /<nav[\s\S]*aria-label="Navegación principal"/);
  assert.match(navText, /aria-current=\{isActive \? 'page' : undefined\}/);
  assert.doesNotMatch(navText, /role="tab(?:list)?"/);
  assert.match(navText, /safe-area-inset-bottom/);
  for (const label of ['Inicio', 'Buscar', 'Mi Ruta', 'Perfil']) {
    assert.ok(navText.includes(label), `BottomNavBar missing destination "${label}"`);
  }

  assert.match(appText, /const IMMERSIVE_VIEWS\s*=\s*\[/);
  assert.match(appText, /const isBottomNavVisible\s*=/);
  assert.match(appText, /pb-\[calc\(5\.5rem\+env\(safe-area-inset-bottom\)\)\]/);
});

test('HomeSubcategorySheet contract: accessible dialog modal, overscroll containment, and Android LIFO back stack', () => {
  const sheetText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HomeSubcategorySheet.jsx'), 'utf8');
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');

  assert.match(sheetText, /useAccessibleModal/);
  assert.match(sheetText, /role="dialog"/);
  assert.match(sheetText, /aria-modal="true"/);
  assert.match(sheetText, /overscroll-contain/);
  assert.match(sheetText, /min-h-\[44px\]/);
  assert.match(sheetText, /min-h-\[56px\]/);
  assert.match(sheetText, /safe-area-inset-bottom/);

  const backIdx = appText.indexOf("backButton");
  assert.ok(backIdx !== -1, 'App.jsx must handle Android backButton');
  const backSlice = appText.slice(backIdx, backIdx + 2500);
  const menuIf = backSlice.indexOf('if (isMenuOpen)');
  const sheetIf = backSlice.indexOf('if (activeSubcategorySheet)');
  assert.ok(menuIf !== -1 && sheetIf !== -1 && sheetIf > menuIf, 'activeSubcategorySheet must follow isMenuOpen in LIFO back stack');
});

test('Clean App.jsx header and Drawer: full DeutschMeister PRO title, 3 icon buttons, zero car button, unique Drawer nav', () => {
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');

  assert.match(appText, /<h1[^>]*>[\s\S]*DeutschMeister[\s\S]*PRO[\s\S]*<\/h1>/);
  assert.match(appText, /A1–B1 · Alemán Integral/);
  assert.match(appText, /aria-label="Centro de Ayuda y Guías"/);
  assert.match(appText, /<nav aria-label="Menú lateral de navegación"/);

  const headerStart = appText.indexOf('<header');
  const headerEnd = appText.indexOf('</header>');
  assert.ok(headerStart !== -1 && headerEnd > headerStart, 'App.jsx must have <header>...</header>');
  const headerSlice = appText.slice(headerStart, headerEnd);
  assert.doesNotMatch(headerSlice, /truncate/, 'Header title must not truncate in 390x844');
  assert.doesNotMatch(headerSlice, /Modo Conducción|Fahrmodus|<Car\b/, 'Header must not include car/Fahrmodus button');
});

test('Pyramid & engine cleanup: 5->4->3->2->1 order (listening before reading), no Read-Aloud STT, proper singular pluralization', () => {
  const pyrText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/SkillPyramidHub.jsx'), 'utf8');
  const engineText = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/skillPyramidEngine.js'), 'utf8');

  const listeningIdx = pyrText.indexOf('{listening && (');
  const readingIdx = pyrText.indexOf('{reading && (');
  assert.ok(listeningIdx !== -1 && readingIdx !== -1, 'SkillPyramidHub must render both listening and reading tiers');
  assert.ok(listeningIdx < readingIdx, 'Tier 3 listening must render before Tier 2 reading (5->4->3->2->1)');

  assert.doesNotMatch(pyrText, /Read-Aloud STT/i);
  assert.doesNotMatch(engineText, /Read-Aloud STT/i);
  assert.match(engineText, /Lectura en voz alta/);
  assert.match(pyrText, /fallo detectado/);
  assert.match(pyrText, /fallos detectados/);
});
