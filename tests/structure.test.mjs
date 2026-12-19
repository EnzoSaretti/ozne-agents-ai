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
  return [...rootFiles, ...CONTENT_DIRS.flatMap(listMarkdown), ...listMarkdown('docs')];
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
  for (const f of ['SKILL.md', 'README.md', 'LICENSE', 'CHANGELOG.md', 'CLAUDE.md', '.gitignore', '.gitattributes', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', 'package.json']) {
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

// --- Version, commands and positioning (0.3.0) ------------------------------------------------

const readJson = (p) => JSON.parse(read(p));

test('package.json is private, has no dependencies and shares its version with the CHANGELOG and README', () => {
  const pkg = readJson('package.json');
  assert.equal(pkg.name, SKILL_NAME);
  assert.equal(pkg.private, true, 'the project is not published to npm');
  assert.equal(pkg.license, 'MIT');
  for (const key of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.ok(!pkg[key] || Object.keys(pkg[key]).length === 0, `${key} must stay empty: the project has no dependencies`);
  }
  assert.match(pkg.engines.node, /22/, 'engines.node documents the minimum Node.js version');
  const latest = [...read('CHANGELOG.md').matchAll(/^## \[(\d+\.\d+\.\d+)\] - /gm)][0][1];
  assert.equal(pkg.version, latest, 'package.json version must match the latest CHANGELOG release');
  assert.match(read('README.md'), new RegExp(`current release is ${pkg.version.replace(/\./g, '\\.')}\\b`));
});

test('every npm script and every command named in the documentation exists', () => {
  const pkg = readJson('package.json');
  const problems = [];
  for (const [name, command] of Object.entries(pkg.scripts)) {
    for (const file of command.match(/scripts\/[\w./-]+\.mjs/g) ?? []) {
      if (!existsSync(join(ROOT, file))) problems.push(`package.json script "${name}" runs missing ${file}`);
    }
  }
  const documented = ['README.md', 'CONTRIBUTING.md', 'CLAUDE.md', ...listMarkdown('docs')];
  for (const file of documented) {
    const text = read(file);
    for (const [, name] of text.matchAll(/npm run ([\w:-]+)/g)) {
      if (!(name in pkg.scripts)) problems.push(`${file}: "npm run ${name}" is not a package.json script`);
    }
    for (const [, script] of text.matchAll(/node (scripts\/[\w./-]+\.mjs)/g)) {
      if (!existsSync(join(ROOT, script))) problems.push(`${file}: documents missing ${script}`);
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
  for (const required of ['test', 'benchmark', 'benchmark:baseline', 'benchmark:ozne', 'benchmark:report', 'check:links', 'check:sources']) {
    assert.ok(required in pkg.scripts, `missing npm script ${required}`);
  }
});

test('README follows the planned structure and stays a reasonable size', () => {
  const readme = read('README.md');
  const sections = headings(readme, 2);
  assert.deepEqual(sections, [
    'Project Overview', 'Why OZNE Exists', 'Core Principle', 'Architecture Decision Ladder', 'Three Practical Demonstrations',
    'Key Capabilities', 'Quick Start', 'Installation', 'Review Mode', 'Evaluation and Benchmarking', 'Supported Technologies',
    'Provider Neutrality vs Runtime Compatibility', 'Security Considerations', 'Project Structure', 'Contributing',
    'Sources and Maintenance', 'License',
  ]);
  assert.ok(readme.split('\n').length < 260, 'keep the README short; move detail into docs/');
  assert.match(readme, /Start with the simplest architecture that works/);
});

test('the README separates content neutrality from runtime compatibility', () => {
  const section = read('README.md').split('## Provider Neutrality vs Runtime Compatibility')[1].split('\n## ')[0];
  assert.match(section, /Content neutrality/);
  assert.match(section, /Runtime and integration/);
  assert.match(section, /Claude Code skill/);
  assert.match(section, /not tested with other coding agents/i);
  assert.match(section, /does not mean the skill runs inside them/i);
});

test('positioning claims are qualified: no unqualified production-ready, guaranteed or fully secure', () => {
  const files = ['README.md', 'SKILL.md', 'CLAUDE.md', 'CONTRIBUTING.md', ...listMarkdown('docs'), ...listMarkdown('examples'), ...listMarkdown('templates')];
  const offenders = [];
  for (const file of files) {
    read(file).split('\n').forEach((line, i) => {
      if (/production[- ](ready|grade)|fully secure|\bguarantee[sd]?\b|bulletproof|provider[- ]independent/i.test(line)
        && !/\b(not|never|no|nor|without|do not|does not)\b/i.test(line)) {
        offenders.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
      }
    });
  }
  assert.deepEqual(offenders, [], `unqualified absolute claims:\n${offenders.join('\n')}`);
});

test('the three demonstrations have the required sections and a diagram, and reach different decisions', () => {
  const demos = {
    'examples/demo-1-csv-pipeline-no-agent.md': /\| 1\. Deterministic automation \| \*\*Selected\.\*\*/,
    'examples/demo-2-docs-assistant-single-agent.md': /\| 4\. Single agent with tools \| \*\*Selected\.\*\*/,
    'examples/demo-3-investigation-supervisor-worker.md': /\| 5\. Multi-agent, supervisor-worker \| \*\*Selected\.\*\*/,
  };
  for (const [file, selected] of Object.entries(demos)) {
    const text = read(file);
    const sections = headings(text, 2);
    for (const required of ['Request', 'Requirements Analysis', 'Architecture Decision', 'Design', 'Risks', 'Security Considerations', 'Evaluation Strategy', 'Takeaway']) {
      assert.ok(sections.includes(required), `${file} missing: ${required}`);
    }
    assert.ok(headings(text, 3).includes('Components') || headings(text, 3).some((h) => /^Components/.test(h)), `${file} needs a Components subsection`);
    assert.equal((text.match(/```mermaid/g) ?? []).length, 1, `${file} needs one Mermaid diagram`);
    assert.match(text, selected, `${file} must select its rung`);
    assert.match(text, /illustrative/i, `${file} must label its figures as illustrative`);
  }
  assert.ok(read('README.md').includes('examples/demo-1-csv-pipeline-no-agent.md'));
});

test('demo 1 keeps the model out of the main flow and demo 3 justifies each multi-agent condition', () => {
  const demo1 = read('examples/demo-1-csv-pipeline-no-agent.md');
  assert.match(demo1, /Deterministic automation \| \*\*Selected/);
  assert.match(demo1, /no model in the main flow/i);
  const demo3 = read('examples/demo-3-investigation-supervisor-worker.md');
  for (const idea of [/Context isolation/, /Permission isolation/, /Parallelism/, /Independent verification/, /failed|ran out of context/i]) {
    assert.match(demo3, idea);
  }
});

test('CI keeps the OS and Node matrix, and the link check is a separate non-blocking workflow', () => {
  const tests = read('.github/workflows/test.yml');
  assert.match(tests, /os: \[ubuntu-latest, windows-latest\]/);
  assert.match(tests, /node: \[22, 24, 26\]/);
  assert.match(tests, /node --test/);
  assert.match(tests, /benchmark\.mjs run --dry-run/);
  assert.match(tests, /check-sources\.mjs/);
  assert.doesNotMatch(tests, /check-links/, 'the network link check must not run in the test matrix');
  const links = read('.github/workflows/links.yml');
  assert.match(links, /continue-on-error: true/);
  assert.match(links, /check-links\.mjs/);
  assert.match(links, /schedule:/);
  assert.match(links, /permissions:\s*\n\s*contents: read/);
});

test('local results and reports are git-ignored', () => {
  const ignore = read('.gitignore');
  for (const path of ['evals/results/', 'benchmark/results/', 'reports/']) assert.ok(ignore.includes(path), `.gitignore must list ${path}`);
});

test('scripts avoid dependencies and shell-outs that break on Windows', () => {
  const offenders = [];
  const scripts = readdirSync(join(ROOT, 'scripts'), { recursive: true }).filter((f) => String(f).endsWith('.mjs'));
  for (const f of scripts) {
    const text = read(join('scripts', String(f)));
    for (const [, spec] of text.matchAll(/from '([^']+)'/g)) {
      if (!spec.startsWith('node:') && !spec.startsWith('.')) offenders.push(`scripts/${f}: imports ${spec}`);
    }
    if (/\bexecSync\(|shell:\s*true/.test(text)) offenders.push(`scripts/${f}: uses a shell`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('README numbers about the eval cases match evals/cases.json', () => {
  const n = readJson('evals/cases.json').cases.length;
  const readme = read('README.md');
  assert.match(readme, new RegExp(`on ${n} cases`), `README should say "on ${n} cases"`);
  assert.match(readme, new RegExp(`${n} cases, 2 conditions, 3 runs\\) is ${n * 6} model runs`), `README should state the default run count (${n * 6})`);
});
