// Structural tests for the AI Agents Architect skill.
// Run from the project root with: node --test
// Uses only Node.js built-in modules (tested on Node.js 24).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const toPosix = (p) => p.split(sep).join('/');

const CONTENT_DIRS = ['references', 'templates', 'examples'];
const SKILL_NAME = 'ozne-agents-ai';
const OLD_SKILL_NAME = 'ai-agents-architect';

function listMarkdown(dir) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listMarkdown(rel));
    else if (entry.name.endsWith('.md')) out.push(toPosix(rel));
  }
  return out;
}

function allMarkdownFiles() {
  const rootFiles = readdirSync(ROOT).filter((f) => f.endsWith('.md'));
  return [...rootFiles, ...CONTENT_DIRS.flatMap(listMarkdown)];
}

// Minimal YAML frontmatter reader for top-level scalar fields.
// Supports plain, single- or double-quoted values, and block scalars
// introduced by | or > (folded into a single line for > and plain continuation).
function parseFrontmatter(text) {
  const match = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---(\n|$)/);
  if (!match) return null;
  const lines = match[1].split('\n');
  const fields = {};
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/);
    if (!m) continue;
    const [, key, rawValue] = m;
    let value = rawValue.trim();
    const continuation = [];
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) {
      continuation.push(lines[++i].trim());
    }
    if (/^[|>][+-]?$/.test(value)) {
      value = continuation.join(value.startsWith('|') ? '\n' : ' ');
    } else {
      value = [value, ...continuation].filter(Boolean).join(' ');
      const quoted = value.match(/^(['"])([\s\S]*)\1$/);
      if (quoted) value = quoted[1] === "'" ? quoted[2].replace(/''/g, "'") : quoted[2].replace(/\\"/g, '"');
    }
    fields[key] = value;
  }
  return fields;
}

function stripCodeBlocks(text) {
  return text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
}

function relativeLinks(text) {
  const links = [];
  const re = /\[[^\]]*\]\(([^)\s]+)\)/g;
  let m;
  while ((m = re.exec(stripCodeBlocks(text))) !== null) {
    const target = m[1];
    if (/^[a-z]+:/i.test(target) || target.startsWith('#')) continue;
    links.push(target.split('#')[0]);
  }
  return links;
}

function headings(text, level) {
  const re = new RegExp(`^${'#'.repeat(level)} (.+)$`, 'gm');
  return [...stripCodeBlocks(text).matchAll(re)].map((m) => m[1].trim());
}

// --- Frontmatter parser -----------------------------------------------------

test('frontmatter parser handles plain, quoted and block values', () => {
  const plain = parseFrontmatter('---\nname: a-b\ndescription: Use when x.\n---\n');
  assert.deepEqual(plain, { name: 'a-b', description: 'Use when x.' });

  const quoted = parseFrontmatter('---\nname: "a-b"\ndescription: \'It\'\'s fine\'\n---\n');
  assert.equal(quoted.name, 'a-b');
  assert.equal(quoted.description, "It's fine");

  const folded = parseFrontmatter('---\nname: a-b\ndescription: >\n  First line\n  second line.\n---\n');
  assert.equal(folded.description, 'First line second line.');

  const crlf = parseFrontmatter('---\r\nname: a-b\r\ndescription: d\r\n---\r\n');
  assert.equal(crlf.name, 'a-b');

  assert.equal(parseFrontmatter('# No frontmatter\n'), null);
});

// --- SKILL.md -------------------------------------------------------------

test(`SKILL.md name is ${SKILL_NAME}`, () => {
  assert.equal(parseFrontmatter(read('SKILL.md')).name, SKILL_NAME);
});

test('SKILL.md has valid frontmatter', () => {
  const fm = parseFrontmatter(read('SKILL.md'));
  assert.ok(fm, 'SKILL.md must start with a --- frontmatter block');
  assert.match(fm.name ?? '', /^[a-z0-9]+(-[a-z0-9]+)*$/, 'name must be kebab-case');
  assert.ok(fm.name.length <= 64, 'name must be at most 64 characters');
  assert.ok(fm.description, 'description is required');
  assert.ok(fm.description.length <= 1024, 'description must be at most 1024 characters');
  assert.doesNotMatch(fm.description, /[<>]/, 'description must not contain angle brackets');
  assert.match(fm.description, /\bUse when\b/i, 'description should say when to use the skill');
  assert.match(fm.description, /\breview\b/i, 'description should trigger Review Mode');
  const allowed = new Set(['name', 'description', 'license', 'allowed-tools', 'metadata']);
  const unknown = Object.keys(fm).filter((k) => !allowed.has(k));
  assert.deepEqual(unknown, [], `unexpected frontmatter fields: ${unknown.join(', ')}`);
});

test('SKILL.md stays focused (under 500 lines)', () => {
  const lines = read('SKILL.md').split('\n').length;
  assert.ok(lines < 500, `SKILL.md has ${lines} lines; move detail into references/`);
});

test('SKILL.md contains the core sections', () => {
  const sections = headings(read('SKILL.md'), 2);
  for (const required of [
    'Identity',
    'Core Principles',
    'Resources',
    'Architecture Workflow',
    'Review Mode',
    'Multi-Agent Engineering',
    'Security Requirements',
    'Output Standards',
  ]) {
    assert.ok(sections.includes(required), `missing section: ${required}`);
  }
});

test('Architecture workflow has the seven stages in order', () => {
  const stages = headings(read('SKILL.md'), 3).filter((h) => /^\d+\. /.test(h));
  assert.deepEqual(
    stages.map((s) => s.replace(/^\d+\. /, '')),
    [
      'Discovery',
      'Architecture Selection',
      'System Design',
      'Technical Specification',
      'Implementation Planning',
      'Evaluation',
      'Production Readiness',
    ],
  );
});

// --- Project structure ----------------------------------------------------

test('required root files exist', () => {
  for (const f of ['SKILL.md', 'README.md', 'LICENSE', 'CHANGELOG.md', 'CLAUDE.md', '.gitignore', '.gitattributes', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md']) {
    assert.ok(existsSync(join(ROOT, f)), `missing ${f}`);
  }
});

test('content directories exist and are not empty', () => {
  for (const dir of [...CONTENT_DIRS, 'tests']) {
    assert.ok(existsSync(join(ROOT, dir)) && statSync(join(ROOT, dir)).isDirectory(), `missing ${dir}/`);
    assert.ok(readdirSync(join(ROOT, dir)).length > 0, `${dir}/ is empty`);
  }
});

// --- Links ----------------------------------------------------------------

test('all relative links in Markdown files resolve', () => {
  const broken = [];
  for (const file of allMarkdownFiles()) {
    for (const link of relativeLinks(read(file))) {
      if (!link) continue;
      const target = resolve(ROOT, dirname(file), link);
      if (!existsSync(target)) broken.push(`${file} -> ${link}`);
    }
  }
  assert.deepEqual(broken, [], `broken links:\n${broken.join('\n')}`);
});

test('every reference, template and example is linked from SKILL.md', () => {
  const linked = new Set(
    relativeLinks(read('SKILL.md')).map((l) => toPosix(relative(ROOT, resolve(ROOT, l)))),
  );
  const orphans = CONTENT_DIRS.flatMap(listMarkdown).filter((f) => !linked.has(f));
  assert.deepEqual(orphans, [], `not linked from SKILL.md:\n${orphans.join('\n')}`);
});

// --- Templates and examples ----------------------------------------------

test('architecture template follows the Output Standards in SKILL.md', () => {
  const skill = read('SKILL.md');
  const block = skill.split('## Output Standards')[1];
  const standards = [...block.matchAll(/^\d+\. (.+?)\.?$/gm)].map((m) =>
    m[1].replace(/\s*\(.*\)$/, '').trim(),
  );
  assert.equal(standards.length, 10, 'Output Standards should list 10 items');

  const templateSections = headings(read('templates/architecture-spec.md'), 2)
    .filter((h) => /^\d+\. /.test(h))
    .map((h) => h.replace(/^\d+\. /, ''));
  assert.deepEqual(templateSections, standards);
});

test('agent template covers the required fields', () => {
  const sections = headings(read('templates/agent-spec.md'), 2);
  for (const required of ['Purpose', 'Inputs', 'Outputs', 'Tools', 'Memory', 'Limits', 'Failure Handling', 'Security', 'Evaluation']) {
    assert.ok(sections.includes(required), `agent-spec.md missing: ${required}`);
  }
});

test('each example documents its decision, security and evaluation', () => {
  for (const file of listMarkdown('examples')) {
    const sections = headings(read(file), 2);
    for (const required of ['Request', 'Architecture Decision', 'Security Considerations', 'Evaluation Strategy']) {
      assert.ok(sections.includes(required), `${file} missing: ${required}`);
    }
  }
});

test('reference files start with a title and a purpose line', () => {
  for (const file of listMarkdown('references')) {
    const [title, blank, purpose] = read(file).split('\n');
    assert.match(title, /^# \S/, `${file} must start with a # title`);
    assert.equal(blank, '', `${file}: blank line expected after title`);
    assert.ok(purpose && purpose.length > 20, `${file} needs a purpose sentence under the title`);
  }
});

test('review template covers the review workflow', () => {
  const sections = headings(read('templates/architecture-review.md'), 2).map((h) => h.replace(/^\d+\. /, ''));
  for (const required of ['Summary', 'Scope and Evidence', 'Architecture Fit', 'Findings', 'Security Review', 'Recommendations']) {
    assert.ok(sections.includes(required), `architecture-review.md missing: ${required}`);
  }
  const reviewMode = read('SKILL.md').split('## Review Mode')[1].split('\n## ')[0];
  assert.match(reviewMode, /\]\(templates\/architecture-review\.md\)/, 'Review Mode must link to its template');
});

// --- Documentation consistency -------------------------------------------

test('CLAUDE.md defers to SKILL.md for the output structure', () => {
  const section = read('CLAUDE.md').split('## Output Requirements')[1]?.split('\n## ')[0];
  assert.ok(section, 'CLAUDE.md must keep an Output Requirements section');
  assert.match(section, /SKILL\.md/, 'Output Requirements must point to SKILL.md');
  assert.doesNotMatch(section, /^\d+\. /m, 'CLAUDE.md must not restate the numbered output list');
});

test(`documentation uses the skill name ${SKILL_NAME}`, () => {
  for (const file of ['README.md', 'CLAUDE.md']) {
    assert.ok(read(file).includes(SKILL_NAME), `${file} should mention ${SKILL_NAME}`);
  }
  const stale = allMarkdownFiles()
    .filter((f) => f !== 'CHANGELOG.md')
    .filter((f) => read(f).includes(OLD_SKILL_NAME));
  assert.deepEqual(stale, [], `old skill name still used in:\n${stale.join('\n')}`);
});

test('CHANGELOG has an Unreleased section and a dated semantic version, matched by the README', () => {
  const changelog = read('CHANGELOG.md');
  assert.match(changelog, /^## \[Unreleased\]$/m, 'CHANGELOG needs an [Unreleased] section');
  const releases = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/gm)];
  assert.ok(releases.length > 0, 'CHANGELOG needs at least one "## [x.y.z] - YYYY-MM-DD" release');
  const latest = releases[0][1];
  assert.match(read('README.md'), new RegExp(`current release is ${latest.replace(/\./g, '\\.')}\\b`), `README should name the current release ${latest}`);
});

test('documentation has no unresolved placeholders', () => {
  const offenders = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md']
    .filter((f) => /<repository-url>/.test(read(f)));
  assert.deepEqual(offenders, [], `replace <repository-url> in:\n${offenders.join('\n')}`);
});

test('every reference ends with a dated Sources section', () => {
  const problems = [];
  for (const file of listMarkdown('references')) {
    const text = read(file);
    const sections = headings(text, 2);
    if (sections[sections.length - 1] !== 'Sources') {
      problems.push(`${file}: last section must be "## Sources"`);
      continue;
    }
    const sources = text.split(/^## Sources$/m)[1];
    if (!/^Last verified: (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\.$/m.test(sources)) {
      problems.push(`${file}: Sources needs a "Last verified: <Month> <Year>." line`);
    }
    if (!/^- \[[^\]]+\]\(https:\/\/[^)\s]+\)/m.test(sources)) {
      problems.push(`${file}: Sources needs at least one "- [Title](https://...)" entry`);
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});
