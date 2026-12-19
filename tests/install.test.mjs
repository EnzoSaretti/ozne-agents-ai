// Tests for scripts/install.mjs. They only write inside a temporary folder.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SKILL_NAME, RUNTIME_ENTRIES, REPO_ROOT, runtimeFiles, compare, install, assertSafeTarget,
} from '../scripts/install.mjs';

let sandbox;
let target;

before(() => {
  sandbox = mkdtempSync(join(tmpdir(), 'ozne-install-'));
  target = join(sandbox, SKILL_NAME);
});

after(() => rmSync(sandbox, { recursive: true, force: true }));

test('runtime files cover SKILL.md, LICENSE and the content folders only', () => {
  const files = runtimeFiles();
  assert.ok(files.includes('SKILL.md'));
  assert.ok(files.includes('LICENSE'));
  for (const f of files) {
    assert.ok(RUNTIME_ENTRIES.some((e) => f === e || f.startsWith(`${e}/`)), `unexpected runtime file ${f}`);
  }
  for (const devFile of ['CLAUDE.md', 'README.md', 'CHANGELOG.md']) {
    assert.ok(!files.includes(devFile), `${devFile} must not be installed`);
  }
  assert.ok(!files.some((f) => f.startsWith('tests/')), 'tests must not be installed');
});

test('install into an empty folder copies every runtime file', () => {
  const diff = install(REPO_ROOT, target);
  assert.equal(diff.missing.length, runtimeFiles().length);
  const after = compare(REPO_ROOT, target);
  assert.deepEqual([after.missing, after.changed, after.extra], [[], [], []]);
});

test('check detects changed, missing and extra files', () => {
  writeFileSync(join(target, 'SKILL.md'), 'tampered');
  rmSync(join(target, 'LICENSE'));
  mkdirSync(join(target, 'references'), { recursive: true });
  writeFileSync(join(target, 'references', 'obsolete.md'), '# old');
  writeFileSync(join(target, 'NOTES.txt'), 'user file outside managed entries');

  const diff = compare(REPO_ROOT, target);
  assert.deepEqual(diff.changed, ['SKILL.md']);
  assert.deepEqual(diff.missing, ['LICENSE']);
  assert.deepEqual(diff.extra, ['references/obsolete.md'], 'files outside managed entries are ignored');
});

test('dry run writes nothing', () => {
  install(REPO_ROOT, target, { dryRun: true });
  assert.equal(readFileSync(join(target, 'SKILL.md'), 'utf8'), 'tampered');
  assert.ok(!existsSync(join(target, 'LICENSE')));
});

test('reinstall repairs drift and keeps extra files unless pruning', () => {
  install(REPO_ROOT, target);
  let diff = compare(REPO_ROOT, target);
  assert.deepEqual([diff.missing, diff.changed], [[], []]);
  assert.deepEqual(diff.extra, ['references/obsolete.md']);

  install(REPO_ROOT, target, { prune: true });
  diff = compare(REPO_ROOT, target);
  assert.deepEqual([diff.missing, diff.changed, diff.extra], [[], [], []]);
  assert.ok(existsSync(join(target, 'NOTES.txt')), 'prune never touches files outside managed entries');
});

test('refuses targets that do not match the skill name or point at the repository', () => {
  assert.throws(() => assertSafeTarget(join(sandbox, 'other-name')), /must be named/);
  assert.throws(() => install(REPO_ROOT, join(sandbox, 'wrong')), /must be named/);
  assert.throws(() => assertSafeTarget(REPO_ROOT), /must be named|repository itself/);
});
