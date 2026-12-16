import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function collectJsFiles(relDir) {
  const results = [];
  const root = path.join(REPO_ROOT, relDir);
  if (!fs.existsSync(root)) return results;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectJsFiles(path.join(relDir, entry.name)));
    } else if (/\.(?:js|jsx|mjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function collectTextFiles(relDir) {
  const results = [];
  const root = path.join(REPO_ROOT, relDir);
  if (!fs.existsSync(root)) return results;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTextFiles(path.join(relDir, entry.name)));
    } else if (/\.(?:html|js|jsx|mjs|css|json)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('Static public legal pages and LegalDocumentModal expose real DDG § 5 / GDPR owner details, DPF/SCC, and zero placeholders', () => {
  const privacy = readRepoFile('public/privacy.html');
  const terms = readRepoFile('public/terms.html');
  const impressum = readRepoFile('public/impressum.html');
  const deleteAccount = readRepoFile('public/delete-account.html');
  const legalModal = readRepoFile('src/components/LegalDocumentModal.jsx');

  for (const docText of [privacy, terms, impressum, deleteAccount]) {
    assert.match(docText, /<html lang="es">/);
    assert.doesNotMatch(
      docText,
      /<(?:link|script)[^>]+(?:fonts\.googleapis\.com|fonts\.gstatic\.com|googletagmanager)|@import[^;]+fonts\.googleapis\.com/i
    );
  }

  for (const [docName, docText] of [
    ['public/impressum.html', impressum],
    ['public/privacy.html', privacy],
    ['public/terms.html', terms],
    ['public/delete-account.html', deleteAccount],
    ['src/components/LegalDocumentModal.jsx', legalModal],
  ]) {
    assert.ok(
      docText.includes('Marcos Mogollón'),
      `${docName} missing owner name`
    );
    assert.ok(
      docText.includes('Am Dornbusch 4, 31303 Burgdorf'),
      `${docName} missing postal address`
    );
    assert.ok(
      docText.includes('mgmogollon13@gmail.com'),
      `${docName} missing contact email`
    );
    assert.match(
      docText,
      /mailto:mgmogollon13@gmail\.com/,
      `${docName} missing mailto link`
    );
    assert.match(
      docText,
      /\+49\s*175\s*9456068|\+491759456068/,
      `${docName} missing rapid contact phone`
    );
    assert.match(
      docText,
      /tel:\+491759456068/,
      `${docName} missing tel link`
    );
    assert.ok(
      docText.includes('https://deutschmeister-pro.web.app'),
      `${docName} missing web/PWA URL`
    );
    assert.ok(
      docText.includes('com.deutschmeister.app'),
      `${docName} missing Android package ID`
    );
  }

  const forbiddenPlaceholderPattern =
    /\[NOMBRE COMPLETO|\[DIRECCIÓN POSTAL|\[CORREO DE CONTACTO|\[TELÉFONO O FORMULARIO|Guillermo\s+Mogollón\s+Ortega/i;
  for (const filePath of [...collectTextFiles('public'), ...collectTextFiles('src')]) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.doesNotMatch(
      content,
      forbiddenPlaceholderPattern,
      `Residual legal placeholder found in ${path.relative(REPO_ROOT, filePath)}`
    );
  }

  assert.match(privacy, /EU–U\.S\. Data Privacy Framework|DPF/i);
  assert.match(privacy, /Standard Contractual Clauses|SCC/i);
  assert.match(privacy, /TDDDG|§\s*25/);
  assert.match(privacy, /gratuita/i);
  assert.match(privacy, /no procesa pagos|sin cobros|no realiza cobros|no ofrece compras/i);
  assert.match(privacy, /cookies publicitarias|no integra Google Analytics/i);
  assert.match(terms, /gratuita|sin pagos|no procesa cobros/i);
  assert.match(deleteAccount, /deleteUserAccount|action=delete-account/i);
});

test('Service Worker protects static legal pages from SPA index fallback overwrite', () => {
  const swText = readRepoFile('public/sw.js');
  assert.match(swText, /STATIC_LEGAL_PATHS/);
  assert.match(swText, /\/privacy\.html/);
  assert.match(swText, /\/terms\.html/);
  assert.match(swText, /\/impressum\.html/);
  assert.match(swText, /\/delete-account\.html/);
});

test('Pre-login AuthAccessGate and Profile provide real legal access, consent checkbox, and deletion/export', () => {
  const authGate = readRepoFile('src/components/AuthAccessGate.jsx');
  const profile = readRepoFile('src/components/Profile.jsx');
  const legalModal = readRepoFile('src/components/LegalDocumentModal.jsx');
  const deleteDialog = readRepoFile('src/components/DeleteAccountDialog.jsx');

  assert.match(authGate, /id="auth-accept-legal"/);
  assert.match(authGate, /LEGAL_CONSENT_VERSION/);
  assert.match(authGate, /LegalDocumentModal/);
  assert.match(authGate, /Aviso Legal \(Impressum\)/);
  assert.doesNotMatch(authGate, /tabIndex=\{-1\}/, 'Interactive controls in AuthAccessGate must not use tabIndex={-1}');

  assert.doesNotMatch(profile, /window\.alert\(/, 'Profile legal links must open LegalDocumentModal instead of window.alert');
  assert.match(profile, /LegalDocumentModal/);
  assert.match(profile, /DeleteAccountDialog/);
  assert.match(profile, /exportUserDataUnified/);

  assert.match(legalModal, /<dialog\b/);
  assert.match(deleteDialog, /<dialog\b/);
  assert.match(deleteDialog, /REQUIRES_RECENT_LOGIN/);
});

test('Zero unconsented external font/tracker/ad CDNs, Android allowBackup=false, and Gemini-only user AI path', () => {
  const indexHtml = readRepoFile('index.html');
  assert.match(indexHtml, /<html lang="es"/);
  assert.doesNotMatch(
    indexHtml,
    /fonts\.googleapis\.com|fonts\.gstatic\.com|googletagmanager|gtag\(|adsbygoogle|AdMob/i
  );

  const manifestXml = readRepoFile('android/app/src/main/AndroidManifest.xml');
  assert.match(manifestXml, /android:allowBackup="false"/);

  const pkg = JSON.parse(readRepoFile('package.json'));
  assert.equal(pkg.dependencies?.['@google/generative-ai'], undefined);
  assert.equal(pkg.devDependencies?.['@google/generative-ai'], undefined);

  const functionsIndex = readRepoFile('functions/index.js');
  assert.doesNotMatch(functionsIndex, /openrouter\/router\/enterprise|fal\.run|api\.anthropic\.com/i);
  assert.match(functionsIndex, /export const deleteUserAccount\s*=/);
  assert.match(functionsIndex, /export const exportUserData\s*=/);
  assert.doesNotMatch(functionsIndex, /stripeRole/);
});

test('Trademarks/official institutional claims are neutralized and EU AI Act Art. 50 notices exist', () => {
  const srcFiles = [
    ...collectJsFiles('src/components'),
    ...collectJsFiles('src/data'),
    ...collectJsFiles('src/utils'),
  ];
  const combinedSrc = srcFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  assert.doesNotMatch(combinedSrc, /enlace neuronal con el Goethe-Institut/i);
  assert.doesNotMatch(combinedSrc, /Examinador Goethe A1 en Vivo/i);
  assert.doesNotMatch(combinedSrc, /Profesor hablando/i);

  for (const modalOrCard of [
    'src/components/DynamicQuiz.jsx',
    'src/components/TutorChat.jsx',
    'src/components/RoleplaySimulator.jsx',
    'src/components/EmailSimulator.jsx',
    'src/components/chat/PhotoPracticePanel.jsx',
  ]) {
    const content = readRepoFile(modalOrCard);
    assert.match(
      content,
      /asistid[ao]s? por IA|evaluación orientativa|generad[ao]s? con IA|Tutor IA|interlocutor IA|diagnóstico orientativo|inteligencia artificial/i,
      `${modalOrCard} must surface transparent AI assistance notice`
    );
  }
});

test('WCAG 2.1 AA core contracts: focus-visible CSS, Skip Link, form labels, and modal focus trap hook', () => {
  const indexCss = readRepoFile('src/index.css');
  assert.match(indexCss, /:focus-visible/);

  const appJsx = readRepoFile('src/App.jsx');
  assert.match(appJsx, /href="#main-content"/);
  assert.match(appJsx, /id="main-content"/);
  assert.match(appJsx, /useAccessibleModal/);

  const hookText = readRepoFile('src/hooks/useAccessibleModal.js');
  assert.match(hookText, /Escape/);
  assert.match(hookText, /previousFocusRef/);

  const writingForm = readRepoFile('src/components/GoetheWritingForm.jsx');
  assert.match(writingForm, /htmlFor=/);

  const officialForm = readRepoFile('src/components/OfficialFormExam.jsx');
  assert.match(officialForm, /htmlFor=/);
});
