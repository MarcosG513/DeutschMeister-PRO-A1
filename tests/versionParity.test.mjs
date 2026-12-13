import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION } from '../src/config/appVersion.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function collectComponentFiles(dirPath) {
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectComponentFiles(fullPath));
    } else if (/\.(?:js|jsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

test('APP_VERSION single source of truth matches package.json, build.gradle, sw.js, and vite.config.js', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json version must follow semver X.Y.Z');

  // Node runtime fallback in src/config/appVersion.js
  assert.equal(
    APP_VERSION,
    pkg.version,
    `APP_VERSION Node fallback (${APP_VERSION}) must match package.json (${pkg.version})`
  );

  const appVersionSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/config/appVersion.js'), 'utf8');
  assert.ok(
    appVersionSrc.includes(`'${pkg.version}'`),
    `src/config/appVersion.js literal fallback must equal '${pkg.version}'`
  );

  // android/app/build.gradle versionName & versionCode
  const gradleSrc = fs.readFileSync(path.join(REPO_ROOT, 'android/app/build.gradle'), 'utf8');
  const versionNameMatch = gradleSrc.match(/\bversionName\s+"([^"]+)"/);
  const versionCodeMatch = gradleSrc.match(/\bversionCode\s+(\d+)/);
  assert.ok(versionNameMatch, 'android/app/build.gradle must declare versionName');
  assert.ok(versionCodeMatch, 'android/app/build.gradle must declare versionCode');
  assert.equal(
    versionNameMatch[1],
    pkg.version,
    `build.gradle versionName (${versionNameMatch[1]}) must match package.json (${pkg.version})`
  );
  assert.ok(Number(versionCodeMatch[1]) >= 12, 'build.gradle versionCode must be >= 12');

  // public/sw.js cache suffixes
  const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'public/sw.js'), 'utf8');
  assert.ok(
    swSrc.includes(`'dm-pwa-v${pkg.version}'`),
    `public/sw.js CACHE_NAME must equal 'dm-pwa-v${pkg.version}'`
  );
  assert.ok(
    swSrc.includes(`'dm-assets-v${pkg.version}'`),
    `public/sw.js ASSETS_CACHE must equal 'dm-assets-v${pkg.version}'`
  );

  // vite.config.js compile-time define
  const viteSrc = fs.readFileSync(path.join(REPO_ROOT, 'vite.config.js'), 'utf8');
  assert.match(viteSrc, /__APP_VERSION__:\s*JSON\.stringify\(pkg\.version\)/);
});

test('src/components/ contains zero hardcoded UI app versions (Versión 3.x / V3.x) and consumes APP_VERSION', () => {
  const componentsDir = path.join(REPO_ROOT, 'src/components');
  const files = collectComponentFiles(componentsDir);
  assert.ok(files.length > 15, 'Expected component files in src/components/');

  const rawHardcodedRegex = /\bVersi[oó]n\s+3\.\d|\bVersion\s+3\.\d|\bV3\.\d|·\s*v3\.\d/;
  const strippedHardcodedRegex = /\b(?:Versi[oó]n\s*3\.\d|Version\s*3\.\d|[vV]3\.\d(?:\.\d)?)\b/;

  for (const filePath of files) {
    const rel = path.relative(REPO_ROOT, filePath);
    const raw = fs.readFileSync(filePath, 'utf8');
    assert.doesNotMatch(
      raw,
      rawHardcodedRegex,
      `${rel} still contains a hardcoded UI version string`
    );

    const withoutBlockComments = raw.replace(/\/\*[\s\S]*?\*\//g, '');
    const withoutComments = withoutBlockComments.replace(/(^|[^:])\/\/.*$/gm, '$1');
    assert.doesNotMatch(
      withoutComments,
      strippedHardcodedRegex,
      `${rel} contains a hardcoded 3.x version outside comments`
    );
  }

  const profileSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Profile.jsx'), 'utf8');
  const helpModalSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/HelpCenterModal.jsx'), 'utf8');

  assert.ok(profileSrc.includes('Versión {APP_VERSION}'));
  assert.ok(profileSrc.includes('DeutschMeister PRO A1–B1 • Versión {APP_VERSION}'));
  assert.ok(helpModalSrc.includes('Centro de Ayuda y Guías · v{APP_VERSION}'));
});
