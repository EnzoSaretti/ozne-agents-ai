#!/usr/bin/env node
// Installs the ozne-agents-ai skill into a Claude Code skills folder, or checks
// that an installed copy is in sync with this repository.
//
// Usage (from the repository root):
//   node scripts/install.mjs                     install to ~/.claude/skills/ozne-agents-ai
//   node scripts/install.mjs --target <dir>      install to <dir> (must end in /ozne-agents-ai)
//   node scripts/install.mjs --check             report drift; exit 1 if out of sync
//   node scripts/install.mjs --dry-run           show what would change, write nothing
//   node scripts/install.mjs --prune             also delete installed files that no longer exist here
//
// Only the runtime files are installed; development files (tests, CLAUDE.md, README) are not.

import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, copyFileSync, rmSync, statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_NAME = 'ozne-agents-ai';
export const RUNTIME_ENTRIES = ['SKILL.md', 'LICENSE', 'references', 'templates', 'examples'];
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_TARGET = join(homedir(), '.claude', 'skills', SKILL_NAME);

const toPosix = (p) => p.split(sep).join('/');

function walk(root, rel = '') {
  const abs = join(root, rel);
  if (!existsSync(abs)) return [];
  if (statSync(abs).isFile()) return [toPosix(rel)];
  return readdirSync(abs).flatMap((name) => walk(root, join(rel, name)));
}

function hash(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** Relative paths of every runtime file in the source repository. */
export function runtimeFiles(sourceRoot = REPO_ROOT) {
  return RUNTIME_ENTRIES.flatMap((entry) => walk(sourceRoot, entry)).sort();
}

/**
 * Compare source runtime files with an installed copy.
 * Returns { missing, changed, extra, unchanged } as sorted relative paths.
 * `extra` only covers files inside the managed runtime entries, never other files in the target.
 */
export function compare(sourceRoot, targetRoot) {
  const source = runtimeFiles(sourceRoot);
  const installed = RUNTIME_ENTRIES.flatMap((entry) => walk(targetRoot, entry)).sort();
  const sourceSet = new Set(source);
  const result = { missing: [], changed: [], extra: [], unchanged: [] };
  for (const file of source) {
    const target = join(targetRoot, file);
    if (!existsSync(target)) result.missing.push(file);
    else if (hash(join(sourceRoot, file)) !== hash(target)) result.changed.push(file);
    else result.unchanged.push(file);
  }
  result.extra = installed.filter((f) => !sourceSet.has(f));
  return result;
}

export function assertSafeTarget(targetRoot) {
  if (basename(resolve(targetRoot)) !== SKILL_NAME) {
    throw new Error(`Target folder must be named "${SKILL_NAME}" to match SKILL.md; got "${targetRoot}".`);
  }
  if (resolve(targetRoot) === resolve(REPO_ROOT)) {
    throw new Error('Target is the repository itself; choose a skills folder.');
  }
}

/** Copy missing and changed files; optionally delete extra managed files. */
export function install(sourceRoot, targetRoot, { prune = false, dryRun = false } = {}) {
  assertSafeTarget(targetRoot);
  const diff = compare(sourceRoot, targetRoot);
  if (!dryRun) {
    for (const file of [...diff.missing, ...diff.changed]) {
      mkdirSync(dirname(join(targetRoot, file)), { recursive: true });
      copyFileSync(join(sourceRoot, file), join(targetRoot, file));
    }
    if (prune) for (const file of diff.extra) rmSync(join(targetRoot, file));
  }
  return diff;
}

function parseArgs(argv) {
  const opts = { target: DEFAULT_TARGET, check: false, dryRun: false, prune: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') opts.check = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--prune') opts.prune = true;
    else if (arg === '--target') opts.target = resolve(argv[++i] ?? '');
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  return opts;
}

function report(diff, verb) {
  const lines = [];
  for (const f of diff.missing) lines.push(`  ${verb.missing} ${f}`);
  for (const f of diff.changed) lines.push(`  ${verb.changed} ${f}`);
  for (const f of diff.extra) lines.push(`  ${verb.extra} ${f}`);
  return lines.join('\n');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 12).join('\n'));
    return 0;
  }
  const target = opts.target;
  console.log(`Source: ${REPO_ROOT}\nTarget: ${target}`);

  if (opts.check) {
    const diff = compare(REPO_ROOT, target);
    const drift = diff.missing.length + diff.changed.length + diff.extra.length;
    if (drift === 0) {
      console.log(`In sync: ${diff.unchanged.length} files identical.`);
      return 0;
    }
    console.log(`Out of sync (${drift} differences):`);
    console.log(report(diff, { missing: 'missing ', changed: 'changed ', extra: 'extra   ' }));
    console.log('Run "node scripts/install.mjs" to update.');
    return 1;
  }

  const diff = install(REPO_ROOT, target, { prune: opts.prune, dryRun: opts.dryRun });
  const prefix = opts.dryRun ? 'Would' : 'Did';
  const changes = report(diff, {
    missing: 'add     ',
    changed: 'update  ',
    extra: opts.prune ? 'delete  ' : 'keep    ',
  });
  console.log(changes || '  nothing to change');
  console.log(
    `${prefix} add ${diff.missing.length}, update ${diff.changed.length}` +
      (opts.prune ? `, delete ${diff.extra.length}` : '') +
      `; ${diff.unchanged.length} already up to date.`,
  );
  if (diff.extra.length && !opts.prune) {
    console.log(`${diff.extra.length} installed file(s) no longer exist in the repository; rerun with --prune to delete them.`);
  }
  if (!opts.dryRun && (diff.missing.length || diff.changed.length)) {
    console.log('Start a new Claude Code session to load the updated skill.');
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
  }
}
