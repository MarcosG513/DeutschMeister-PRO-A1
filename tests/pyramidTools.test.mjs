import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MISSION_CATEGORIES,
  REAL_WORLD_MISSIONS,
} from '../src/data/pyramidMissionsCatalog.js';
import { microPodcastsCatalog } from '../src/data/microPodcasts.js';
import { phraseConstructionDrills } from '../src/data/structuredDialogues.js';
import {
  SERIALIZED_BOOK_CONFIGS,
  appendEpisodeSynopsis,
  buildCachedPracticeItems,
  buildSerializedEpisodePrompt,
  evaluateReadAloudAttempt,
  evaluateTranscriptionAttempt,
  extractEmailCorrectionsForSrs,
  getSerializedBookCategory,
  normalizeSubtitleMode,
} from '../src/utils/pyramidToolsEngine.js';

test('normalizeSubtitleMode strictly returns full, blur or hidden with full fallback', () => {
  assert.equal(normalizeSubtitleMode('full'), 'full');
  assert.equal(normalizeSubtitleMode('blur'), 'blur');
  assert.equal(normalizeSubtitleMode('hidden'), 'hidden');
  assert.equal(normalizeSubtitleMode('unknown'), 'full');
  assert.equal(normalizeSubtitleMode(undefined), 'full');
});

test('evaluateTranscriptionAttempt detects exact matches, Großschreibung case errors, spelling errors and missing words', () => {
  const exact = evaluateTranscriptionAttempt(
    'Wir prüfen den Zählerschrank.',
    'Wir prüfen den Zählerschrank.'
  );
  assert.equal(exact.accuracyPct, 100);
  assert.equal(exact.exactMatches, 4);
  assert.equal(exact.srsCandidates.length, 0);

  const mixed = evaluateTranscriptionAttempt(
    'Wir prüfen den Zählerschrank im Keller.',
    'wir prufen den zählerschrank im'
  );
  assert.equal(mixed.totalTargetWords, 6);
  assert.equal(mixed.exactMatches, 2); // den, im
  assert.equal(mixed.caseErrors, 2); // Wir->wir, Zählerschrank->zählerschrank
  assert.equal(mixed.spellingErrors, 1); // prüfen->prufen
  assert.equal(mixed.missingWords, 1); // Keller
  assert.ok(mixed.accuracyPct >= 40 && mixed.accuracyPct <= 60);
  assert.equal(mixed.srsCandidates.length, 4);
  assert.ok(mixed.srsCandidates.some((c) => c.termDe === 'Zählerschrank'));
  assert.ok(mixed.srsCandidates.some((c) => c.termDe === 'prüfen'));
  assert.ok(mixed.srsCandidates.some((c) => c.termDe === 'Keller'));
});

test('evaluateReadAloudAttempt computes lexical coverage ignoring German punctuation and case', () => {
  const passedRes = evaluateReadAloudAttempt(
    'Können Sie mir bitte einen Termin geben?',
    'können sie mir bitte einen termin geben'
  );
  assert.equal(passedRes.coveragePct, 100);
  assert.equal(passedRes.passed, true);
  assert.deepEqual(passedRes.missedWords, []);

  const partialRes = evaluateReadAloudAttempt(
    'Ich möchte heute meine Adresse anmelden.',
    'ich möchte heute'
  );
  assert.equal(partialRes.matchedCount, 3);
  assert.equal(partialRes.totalTargetWords, 6);
  assert.equal(partialRes.coveragePct, 50);
  assert.equal(partialRes.passed, false);
  assert.deepEqual(partialRes.missedWords, ['meine', 'Adresse', 'anmelden']);
});

test('REAL_WORLD_MISSIONS defines complete Germany offline missions with zero outdoor solar roof terms', () => {
  const forbiddenPattern = /\b(dachmontage|dachhaken|ziegeldach|schrägdach|solardach)\b|auf dem dach/i;
  assert.ok(MISSION_CATEGORIES.length >= 4);
  assert.ok(REAL_WORLD_MISSIONS.length >= 10);

  const seenIds = new Set();
  for (const mission of REAL_WORLD_MISSIONS) {
    assert.ok(mission.id && !seenIds.has(mission.id), `Duplicate mission id: ${mission.id}`);
    seenIds.add(mission.id);
    assert.ok(mission.titleEs && mission.goalDe && Array.isArray(mission.keyPhrases));
    assert.ok(mission.keyPhrases.length >= 2);
    assert.ok(['call', 'roleplay'].includes(mission.suggestedRoleplayMode));

    const serialized = JSON.stringify(mission);
    assert.equal(serialized.match(forbiddenPattern), null, `Forbidden roof term in ${mission.id}`);
  }

  const enpalMissions = REAL_WORLD_MISSIONS.filter((m) => m.specialtyId === 'elektro_solar');
  assert.ok(enpalMissions.length >= 2);
});

test('serialized book helpers build safe categories, episode prompts and bounded synopses', () => {
  assert.equal(SERIALIZED_BOOK_CONFIGS.short.totalEpisodes, 5);
  assert.equal(SERIALIZED_BOOK_CONFIGS.long.totalEpisodes, 10);
  assert.equal(SERIALIZED_BOOK_CONFIGS.technical.totalEpisodes, 6);

  assert.equal(getSerializedBookCategory('technical', 'elektro_solar'), 'enpal');
  assert.equal(getSerializedBookCategory('technical', 'gesundheit'), 'familie');
  assert.equal(getSerializedBookCategory('technical', 'auto_stvo'), 'behoerden');
  assert.equal(getSerializedBookCategory('short', 'elektro_solar'), 'familie');
  assert.equal(getSerializedBookCategory('long', 'elektro_solar'), 'behoerden');

  const prompt = buildSerializedEpisodePrompt({
    bookTitle: 'Technikraum Alltag',
    bookLength: 'technical',
    episodeNumber: 2,
    totalEpisodes: 6,
    previousSynopsis: 'Ep. 1: Lukas prüft den Zählerschrank.',
    technicalSpecialty: 'elektro_solar',
  });
  assert.match(prompt, /Episodio 2 de 6/);
  assert.match(prompt, /Continuidad previa:/);
  assert.match(prompt, /Technikraum\/Zählerschrank/);

  let longSyn = '';
  for (let i = 1; i <= 12; i += 1) {
    longSyn = appendEpisodeSynopsis(longSyn, {
      titleDe: `Kapitel ${i}: Arbeit im Keller und Technikraum mit Zählerschrank`,
      sentences: [{ es: `Resumen narrativo extenso del capítulo ${i} para probar límite.` }],
    });
  }
  assert.ok(longSyn.length <= 485, `Expected bounded synopsis, got length ${longSyn.length}`);
});

test('extractEmailCorrectionsForSrs extracts arrow pairs and falls back to Muster-E-Mail when present', () => {
  const mdArrows = `
### 3. Gramática
- *Ich gehen heute* -> *Ich gehe heute* (Concordancia verbal)
- *mit der Auto* -> *mit dem Auto* (Dativo)
`;
  const extracted = extractEmailCorrectionsForSrs(mdArrows, 'Ich gehen heute');
  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].correctedDe, 'Ich gehe heute');
  assert.equal(extracted[1].errorCategory, 'case_error');

  const mdFallback = `
### 🌟 Correo Modelo Ideal (Muster-E-Mail)
> Sehr geehrte Damen und Herren,
> hiermit beschwere ich mich über das fehlende Warmwasser in meiner Wohnung.
`;
  const fallbackRes = extractEmailCorrectionsForSrs(mdFallback, 'Texto propio largo');
  assert.equal(fallbackRes.length, 1);
  assert.match(fallbackRes[0].correctedDe, /Warmwasser/);
});

test('buildCachedPracticeItems aggregates deduplicated sentences from existing Charon catalogs', () => {
  const items = buildCachedPracticeItems({
    chapters: [{ id: 18, title: 'Kap. 18', words: [{ de: 'der Wechselrichter', exampleDe: 'Der Wechselrichter hängt im Technikraum.', exampleEs: 'El inversor está colgado en la sala técnica.' }] }],
    podcasts: microPodcastsCatalog,
    dialogues: phraseConstructionDrills,
    specialtyId: 'elektro_solar',
  });
  assert.ok(items.length >= 20);
  const deSet = new Set(items.map((i) => i.de));
  assert.equal(deSet.size, items.length);
  assert.ok(items.some((i) => i.axis === 'work'));
  assert.ok(items.some((i) => i.axis === 'survival'));
});
