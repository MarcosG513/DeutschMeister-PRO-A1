import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import parser from '@babel/parser';
import traverseModule from '@babel/traverse';
import {
  DEFAULT_LEARNING_PROFILE,
  normalizeLearningProfile,
} from '../src/utils/learningPathEngine.js';
import {
  DEFAULT_SKILL_PYRAMID_STATE,
  normalizeSkillPyramidState,
} from '../src/utils/skillPyramidEngine.js';

const traverse = traverseModule.default || traverseModule;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function parseModuleAst(relPath, plugins = ['jsx']) {
  const absPath = path.join(REPO_ROOT, relPath);
  const source = fs.readFileSync(absPath, 'utf8');
  return {
    absPath,
    source,
    ast: parser.parse(source, { sourceType: 'module', plugins }),
  };
}

function resolveLiteralString(node) {
  if (!node) return null;
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'NumericLiteral') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join('');
  }
  return null;
}

function getObjectPropValueNode(objNode, propName) {
  if (!objNode || objNode.type !== 'ObjectExpression') return null;
  const prop = objNode.properties.find(
    (p) =>
      p.type === 'ObjectProperty' &&
      ((p.key.type === 'Identifier' && p.key.name === propName) ||
        (p.key.type === 'StringLiteral' && p.key.value === propName))
  );
  return prop ? prop.value : null;
}

function readStaticStringArray(node) {
  if (!node || node.type !== 'ArrayExpression') return [];
  return node.elements.map((el) => resolveLiteralString(el)).filter((v) => v !== null);
}

test('studyPlanModules defines 20 ordered CEFR modules with monotonic stageOrder, acyclic prerequisites and valid chapters', () => {
  const { ast } = parseModuleAst('src/data/studyPlanModules.jsx');
  let modulesArrayNode = null;

  traverse(ast, {
    VariableDeclarator(p) {
      if (
        p.node.id.type === 'Identifier' &&
        p.node.id.name === 'studyPlanModules' &&
        p.node.init?.type === 'ArrayExpression'
      ) {
        modulesArrayNode = p.node.init;
      }
    },
  });

  assert.ok(modulesArrayNode, 'studyPlanModules array must exist in src/data/studyPlanModules.jsx');

  const parsedModules = modulesArrayNode.elements.map((el) => {
    assert.equal(el?.type, 'ObjectExpression', 'Each studyPlan module entry must be an object literal');
    return {
      id: resolveLiteralString(getObjectPropValueNode(el, 'id')),
      title: resolveLiteralString(getObjectPropValueNode(el, 'title')),
      presentationStoragePath: resolveLiteralString(getObjectPropValueNode(el, 'presentationStoragePath')),
      presentationUrl: resolveLiteralString(getObjectPropValueNode(el, 'presentationUrl')),
      cefrLevel: resolveLiteralString(getObjectPropValueNode(el, 'cefrLevel')),
      stageOrder: resolveLiteralString(getObjectPropValueNode(el, 'stageOrder')),
      prerequisites: readStaticStringArray(getObjectPropValueNode(el, 'prerequisites')),
      recommendedChapters: readStaticStringArray(getObjectPropValueNode(el, 'recommendedChapters')),
    };
  });

  const expectedIds = [
    'sp_1', 'sp_2', 'sp_3', 'sp_4', 'sp_5', 'sp_6', 'sp_7', 'sp_8',
    'sp_9', 'sp_10', 'sp_11', 'sp_12',
    'sp_a2_1', 'sp_a2_2', 'sp_a2_3', 'sp_a2_4',
    'sp_13', 'sp_14', 'sp_15', 'sp_16',
  ];

  assert.deepEqual(
    parsedModules.map((m) => m.id),
    expectedIds,
    'studyPlanModules must maintain exact 20-module order A1 -> A2 -> B1'
  );

  const countsByLevel = parsedModules.reduce((acc, m) => {
    acc[m.cefrLevel] = (acc[m.cefrLevel] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(countsByLevel, { A1: 12, A2: 4, B1: 4 });

  parsedModules.forEach((mod, idx) => {
    assert.equal(mod.stageOrder, idx + 1, `Expected stageOrder=${idx + 1} for ${mod.id}`);
    assert.equal(
      typeof mod.title,
      'string',
      `Expected string title for ${mod.id}`
    );
    assert.ok(
      mod.title.startsWith(`Capítulo ${idx + 1}: `),
      `Expected ${mod.id} title to start with "Capítulo ${idx + 1}: ", got "${mod.title}"`
    );
    assert.doesNotMatch(
      mod.title,
      /Clase A2\.|\(B1(?:–B2)?\)/,
      `Normalized title for ${mod.id} must not contain legacy level prefix/suffix: "${mod.title}"`
    );
    assert.equal(
      mod.presentationStoragePath,
      `presentations/${mod.id}.pdf`,
      `Expected presentationStoragePath="presentations/${mod.id}.pdf" for ${mod.id}`
    );
    assert.equal(
      mod.presentationUrl,
      null,
      `Legacy Drive presentationUrl must be removed from ${mod.id}`
    );
    assert.ok(mod.recommendedChapters.length >= 1, `${mod.id} must recommend at least 1 chapter`);
    for (const chId of mod.recommendedChapters) {
      assert.ok(
        Number.isInteger(chId) && chId >= 1 && chId <= 22,
        `Invalid chapter ${chId} in ${mod.id}`
      );
    }
  });

  // Verify prerequisites reference known modules and form an acyclic DAG
  const validIdSet = new Set(expectedIds);
  const prereqMap = new Map(parsedModules.map((m) => [m.id, m.prerequisites]));
  for (const [id, deps] of prereqMap.entries()) {
    for (const dep of deps) {
      assert.ok(validIdSet.has(dep), `Unknown prerequisite "${dep}" in ${id}`);
      assert.notEqual(dep, id, `Self-dependency in ${id}`);
    }
  }

  const visitState = new Map();
  const hasCycle = (nodeId) => {
    const state = visitState.get(nodeId) || 0;
    if (state === 1) return true;
    if (state === 2) return false;
    visitState.set(nodeId, 1);
    for (const dep of prereqMap.get(nodeId) || []) {
      if (hasCycle(dep)) return true;
    }
    visitState.set(nodeId, 2);
    return false;
  };
  for (const id of validIdSet) {
    assert.equal(hasCycle(id), false, `Cyclic prerequisite graph detected at ${id}`);
  }
});

test('all JSX component tags and React.lazy imports across App and curriculum modules resolve cleanly', () => {
  const jsxFiles = [
    'src/data/studyPlanModules.jsx',
    'src/data/goetheModules.jsx',
    'src/App.jsx',
  ];

  for (const relPath of jsxFiles) {
    const { absPath, ast } = parseModuleAst(relPath, ['jsx']);
    const dir = path.dirname(absPath);
    const declaredOrImported = new Set();
    const usedJsxComponents = new Set();
    const lazyImportPaths = [];

    traverse(ast, {
      ImportDeclaration(p) {
        for (const spec of p.node.specifiers) {
          declaredOrImported.add(spec.local.name);
        }
      },
      VariableDeclarator(p) {
        if (p.node.id.type === 'Identifier') {
          declaredOrImported.add(p.node.id.name);
        }
      },
      FunctionDeclaration(p) {
        if (p.node.id?.type === 'Identifier') {
          declaredOrImported.add(p.node.id.name);
        }
      },
      JSXOpeningElement(p) {
        const nameNode = p.node.name;
        if (nameNode.type === 'JSXIdentifier' && /^[A-Z]/.test(nameNode.name)) {
          usedJsxComponents.add(nameNode.name);
        }
      },
      CallExpression(p) {
        if (p.node.callee.type === 'Identifier' && p.node.callee.name === 'lazy') {
          const arg = p.node.arguments[0];
          const body = arg?.body;
          if (body?.type === 'CallExpression' && body.callee.type === 'Import') {
            const target = resolveLiteralString(body.arguments[0]);
            if (target) lazyImportPaths.push(target);
          }
        }
      },
    });

    for (const compName of usedJsxComponents) {
      assert.ok(
        declaredOrImported.has(compName),
        `Missing import or declaration for JSX component <${compName}> in ${relPath}`
      );
    }

    for (const imp of lazyImportPaths) {
      const resolvedBase = path.resolve(dir, imp);
      const exists =
        fs.existsSync(resolvedBase) ||
        fs.existsSync(`${resolvedBase}.js`) ||
        fs.existsSync(`${resolvedBase}.jsx`);
      assert.ok(exists, `Broken lazy import "${imp}" in ${relPath}`);
    }
  }
});

test('A1-B1 educational and diagnostic modules contain zero outdoor solar roof terms', () => {
  const forbiddenPattern = /\b(dachmontage|dachhaken|ziegeldach|schrägdach|solardach)\b|auf dem dach/i;
  const auditedFiles = [
    'src/data/studyPlanModules.jsx',
    'src/data/goetheModules.jsx',
    'src/data/pedagogicalToolsData.js',
    'src/data/diagnosticQuestions.js',
    'src/data/goetheWritingScenarios.js',
    'src/utils/skillPyramidEngine.js',
    'src/components/SkillPyramidHub.jsx',
    'src/components/PyramidDiagnosticModal.jsx',
    'src/utils/pyramidToolsEngine.js',
    'src/data/pyramidMissionsCatalog.js',
    'src/components/TranscriptionPad.jsx',
    'src/components/ShadowingTrainer.jsx',
    'src/components/SerializedBookReader.jsx',
    'src/components/RealWorldMissionsPanel.jsx',
    'src/components/EmailSimulator.jsx',
  ];

  for (const relPath of auditedFiles) {
    const content = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
    const match = content.match(forbiddenPattern);
    assert.equal(
      match,
      null,
      `Forbidden outdoor-roof term "${match?.[0]}" found in ${relPath}`
    );
  }
});

test('protected vocabulary corpus counts remain strictly invariant at 2,687 entries and 2,387 unique indices', () => {
  const countWordsInExport = (relPath, varName) => {
    const { ast } = parseModuleAst(relPath, ['jsx']);
    let total = 0;
    traverse(ast, {
      VariableDeclarator(p) {
        if (p.node.id.type === 'Identifier' && p.node.id.name === varName && p.node.init) {
          const targetNodes =
            p.node.init.type === 'ArrayExpression' ? p.node.init.elements : [p.node.init];
          for (const chapNode of targetNodes) {
            const wordsNode = getObjectPropValueNode(chapNode, 'words');
            if (wordsNode?.type === 'ArrayExpression') {
              total += wordsNode.elements.filter(Boolean).length;
            }
          }
        }
      },
    });
    return total;
  };

  const coreCount = countWordsInExport('src/data/chaptersCore.jsx', 'coreChapters');
  const extendedCount = countWordsInExport('src/data/chaptersExtended.jsx', 'extendedChapters');
  const redemittelCount = countWordsInExport('src/data/redemittelBegegnungen.js', 'redemittelChapter');

  assert.equal(coreCount, 1340, 'coreChapters must stay at 1,340 entries');
  assert.equal(extendedCount, 1192, 'extendedChapters must stay at 1,192 entries');
  assert.equal(redemittelCount, 155, 'redemittelChapter must stay at 155 entries');
  assert.equal(coreCount + extendedCount + redemittelCount, 2687);

  const vocabJson = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'vocabulario_completo.json'), 'utf8')
  );
  assert.equal(vocabJson.length, 2387, 'vocabulario_completo.json must stay at 2,387 entries');
  assert.equal(new Set(vocabJson.map((entry) => entry.id)).size, 2387);
});

test('firestore.rules and helpers.js match learningProfile 7-key contract and grammar_lab SRS source', () => {
  const rulesText = fs.readFileSync(path.join(REPO_ROOT, 'firestore.rules'), 'utf8');
  const helpersText = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/helpers.js'), 'utf8');

  const profileKeys = Object.keys(normalizeLearningProfile(DEFAULT_LEARNING_PROFILE));
  assert.equal(profileKeys.length, 7);

  const fnMatch = rulesText.match(/function\s+isValidLearningProfileMap\s*\([\s\S]*?\n\s*\}/);
  assert.ok(fnMatch, 'firestore.rules must define isValidLearningProfileMap');
  for (const key of profileKeys) {
    assert.ok(
      fnMatch[0].includes(`'${key}'`),
      `firestore.rules isValidLearningProfileMap must explicitly validate "${key}"`
    );
  }

  assert.match(rulesText, /'learningProfile'\s+in\s+data|!'learningProfile'|\('learningProfile'\s+in\s+data\)/);
  assert.match(rulesText, /'grammar_lab'/);
  assert.match(helpersText, /payload\.learningProfile\s*=\s*normalizeLearningProfile/);
});

test('firestore.rules and helpers.js match skillPyramidState 12-key contract and pyramid_lab SRS source', () => {
  const rulesText = fs.readFileSync(path.join(REPO_ROOT, 'firestore.rules'), 'utf8');
  const helpersText = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/helpers.js'), 'utf8');

  const pyramidKeys = Object.keys(normalizeSkillPyramidState(DEFAULT_SKILL_PYRAMID_STATE));
  assert.equal(pyramidKeys.length, 12);

  const fnMatch = rulesText.match(/function\s+isValidSkillPyramidStateMap\s*\([\s\S]*?\n\s*\}/);
  assert.ok(fnMatch, 'firestore.rules must define isValidSkillPyramidStateMap');
  for (const key of pyramidKeys) {
    assert.ok(
      fnMatch[0].includes(`'${key}'`),
      `firestore.rules isValidSkillPyramidStateMap must explicitly validate "${key}"`
    );
  }

  assert.match(rulesText, /function\s+isValidLearningMethod\s*\(/);
  assert.match(rulesText, /'learningMethod'/);
  assert.match(rulesText, /'skillPyramidState'/);
  assert.match(rulesText, /'pyramid_lab'/);
  assert.match(helpersText, /payload\.skillPyramidState\s*=\s*normalizeSkillPyramidState/);
  assert.match(helpersText, /permission-denied/);
});

test('curriculum modules and pedagogical tools have zero raw markdown or leaked asterisks in UI text', () => {
  const inlineTextLeaks = (text) => {
    const leaks = [];
    const checkBoldOnly = (segment) => {
      const boldParts = segment.split(/(\*\*[^*]+\*\*)/g);
      for (const part of boldParts) {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          const inner = part.slice(2, -2);
          if (inner.includes('*')) leaks.push(inner);
        } else if (part.includes('*')) {
          leaks.push(part);
        }
      }
    };
    const codeParts = text.split(/(`[^`]+`)/g);
    for (const cp of codeParts) {
      if (cp.startsWith('`') && cp.endsWith('`') && cp.length > 2) {
        const inner = cp.slice(1, -1);
        if (inner.includes('*')) leaks.push(inner);
        continue;
      }
      const tokens = cp.split(/(\*\*[^*]+\*\*|(?<!\*)\*(?!\*)(?!\s)(?:[^*]|\*\*[^*]+\*\*)+?(?<!\s)(?<!\*)\*(?!\*))/g);
      for (const tok of tokens) {
        if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
          const inner = tok.slice(2, -2);
          if (inner.includes('*')) leaks.push(inner);
        } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
          checkBoldOnly(tok.slice(1, -1));
        } else if (tok.includes('*')) {
          leaks.push(tok);
        }
      }
    }
    return leaks;
  };

  const renderSlideLeaks = (raw) => {
    const leaks = [];
    const blocks = raw.split(/\n\n+/);
    for (const block of blocks) {
      const trimmed = block.trim();
      const lines = trimmed.split('\n');
      const hasTableSeparator = lines.some((l) => /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(l));
      if (hasTableSeparator && lines.filter((l) => l.includes('|')).length >= 2) {
        const rows = lines.filter((l) => !/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(l));
        for (const r of rows) {
          const cells = r.split('|').map((c) => c.trim()).filter(Boolean);
          for (const cell of cells) {
            leaks.push(...inlineTextLeaks(cell));
          }
        }
        continue;
      }
      for (const line of lines) {
        const cleaned = line
          .replace(/^###\s+/, '')
          .replace(/^(\s*[-*•]\s+)/, '')
          .replace(/^\d+\.\s+/, '');
        leaks.push(...inlineTextLeaks(cleaned));
      }
    }
    return leaks;
  };

  // 1. Zero raw markdown or literal asterisks in JSXText across curriculum JSX files
  const jsxTargets = ['src/data/studyPlanModules.jsx', 'src/data/goetheModules.jsx'];
  for (const relPath of jsxTargets) {
    const { ast } = parseModuleAst(relPath, ['jsx']);
    traverse(ast, {
      JSXText(p) {
        if (p.node.value.includes('*')) {
          assert.fail(`Literal "*" found in JSXText at ${relPath}:${p.node.loc?.start.line}: ${JSON.stringify(p.node.value.trim())}`);
        }
      },
    });
  }

  // 2. Zero raw markdown asterisks in plain strings of pedagogicalToolsData.js and goetheModules.jsx
  for (const relPath of ['src/data/pedagogicalToolsData.js', 'src/data/goetheModules.jsx']) {
    const { ast } = parseModuleAst(relPath, relPath.endsWith('.jsx') ? ['jsx'] : []);
    traverse(ast, {
      StringLiteral(p) {
        assert.doesNotMatch(
          p.node.value,
          /\*\*[^*]+\*\*|\*[^*\n]+\*/,
          `Raw markdown asterisk found in ${relPath}:${p.node.loc?.start.line}: ${p.node.value}`
        );
      },
      TemplateLiteral(p) {
        const combined = p.node.quasis.map((q) => q.value.cooked ?? q.value.raw).join('');
        assert.doesNotMatch(
          combined,
          /\*\*[^*]+\*\*|\*[^*\n]+\*/,
          `Raw markdown asterisk found in template at ${relPath}:${p.node.loc?.start.line}`
        );
      },
    });
  }

  // 3. Every slide content template in studyPlanModules.jsx renders with 0 leaked asterisks
  const { ast: spAst } = parseModuleAst('src/data/studyPlanModules.jsx', ['jsx']);
  let checkedSlides = 0;
  traverse(spAst, {
    ObjectProperty(p) {
      const keyName = p.node.key.type === 'Identifier' ? p.node.key.name : p.node.key.value;
      if (keyName === 'content' && p.node.value.type === 'TemplateLiteral') {
        checkedSlides += 1;
        const text = p.node.value.quasis.map((q) => q.value.cooked ?? q.value.raw).join('');
        assert.doesNotMatch(
          text,
          /`\*/,
          `Linguistic backtick asterisk found in slide content at line ${p.node.loc?.start.line}`
        );
        const leaks = renderSlideLeaks(text);
        assert.deepEqual(
          leaks,
          [],
          `Leaked raw asterisk(s) in slide content at line ${p.node.loc?.start.line}: ${JSON.stringify(leaks)}`
        );
      } else if (keyName !== 'content' && p.node.value.type === 'StringLiteral') {
        assert.ok(
          !p.node.value.value.includes('*'),
          `Unexpected "*" in studyPlanModules.${keyName} at line ${p.node.loc?.start.line}: ${p.node.value.value}`
        );
      }
    },
  });
  assert.ok(checkedSlides >= 30, `Expected at least 30 markdown slides audited, got ${checkedSlides}`);
});

test('Zero-Trust PDF viewer migrates all 24 modules (20 Study Plan + 4 Goethe) without Google Drive, getDownloadURL, or external CDNs', () => {
  const studyPlanText = fs.readFileSync(path.join(REPO_ROOT, 'src/data/studyPlanModules.jsx'), 'utf8');
  const goetheText = fs.readFileSync(path.join(REPO_ROOT, 'src/data/goetheModules.jsx'), 'utf8');
  const pdfServiceText = fs.readFileSync(path.join(REPO_ROOT, 'src/services/presentationPdfService.js'), 'utf8');
  const pdfModalText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/SecurePdfViewerModal.jsx'), 'utf8');
  const helpersText = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/helpers.js'), 'utf8');
  const appText = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
  const gateText = fs.readFileSync(path.join(REPO_ROOT, 'src/components/AuthAccessGate.jsx'), 'utf8');

  assert.doesNotMatch(studyPlanText, /drive\.google\.com/i);
  assert.doesNotMatch(studyPlanText, /\bpresentationUrl\b/);
  assert.doesNotMatch(goetheText, /drive\.google\.com/i);
  assert.doesNotMatch(goetheText, /\bpresentationUrl\b/);

  // Parse goetheModules AST and verify exact 4 Goethe modules + presentationStoragePath
  const { ast: goetheAst } = parseModuleAst('src/data/goetheModules.jsx', ['jsx']);
  let goetheArrayNode = null;
  traverse(goetheAst, {
    VariableDeclarator(p) {
      if (
        p.node.id.type === 'Identifier' &&
        p.node.id.name === 'goetheModules' &&
        p.node.init?.type === 'ArrayExpression'
      ) {
        goetheArrayNode = p.node.init;
      }
    },
  });
  assert.ok(goetheArrayNode, 'goetheModules array must exist in src/data/goetheModules.jsx');
  const parsedGoethe = goetheArrayNode.elements.map((el) => ({
    id: resolveLiteralString(getObjectPropValueNode(el, 'id')),
    presentationStoragePath: resolveLiteralString(getObjectPropValueNode(el, 'presentationStoragePath')),
    presentationUrl: resolveLiteralString(getObjectPropValueNode(el, 'presentationUrl')),
  }));
  assert.deepEqual(
    parsedGoethe.map((m) => m.id),
    ['g_horen', 'g_lesen', 'g_schreiben', 'g_sprechen']
  );
  for (const mod of parsedGoethe) {
    assert.equal(mod.presentationStoragePath, `presentations/${mod.id}.pdf`);
    assert.equal(mod.presentationUrl, null);
  }

  for (const [label, src] of [
    ['presentationPdfService.js', pdfServiceText],
    ['SecurePdfViewerModal.jsx', pdfModalText],
  ]) {
    assert.doesNotMatch(src, /\bgetDownloadURL\b/, `${label} must never call getDownloadURL`);
    assert.doesNotMatch(src, /unpkg\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/i, `${label} must not reference external CDNs`);
  }

  assert.match(pdfServiceText, /\bgetBytes\b/);
  assert.match(pdfServiceText, /getIdToken\s*\(\s*true\s*\)/);
  assert.match(pdfModalText, /pdfjs-dist\/build\/pdf\.worker\.min\.mjs\?url/);
  assert.match(helpersText, /clearPresentationPdfCache/);
  assert.match(gateText, /clearPresentationPdfCache/);
  assert.match(appText, /clearPresentationPdfCache/);
  assert.match(appText, /lazy\s*\(\s*\(\)\s*=>\s*import\(\s*'\.\/components\/SecurePdfViewerModal'\s*\)/);
  assert.match(appText, /if\s*\(\s*activePdfPresentation\s*\)/);
});
