#!/usr/bin/env node
// Behaviour evals for the ozne-agents-ai skill.
//
// Each case in evals/cases.json is sent to `claude -p` from an empty temporary
// folder (so this repository's CLAUDE.md does not influence the answer), with
// only the Skill and Read tools allowed and no MCP servers. Other installed
// skills stay available, because disabling skills would disable this one too.
// The grader then checks:
//   - the skill was invoked (from the stream-json tool-use events);
//   - the architecture level (design cases) or verdict (review cases), read
//     from a marker line the prompt asks the model to append;
//   - required and forbidden content patterns.
//
// The skill must be installed first (node scripts/install.mjs).
// Running the evals calls Claude and consumes usage; use --dry-run to preview.
//
// Usage (from the repository root):
//   node scripts/run-evals.mjs --dry-run              list cases and the command, call nothing
//   node scripts/run-evals.mjs                        run every case
//   node scripts/run-evals.mjs --case <id> [--case <id>]
//   node scripts/run-evals.mjs --model <model>        pass a model to claude
//   node scripts/run-evals.mjs --grade <results-dir>  re-grade saved outputs without calling Claude

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SKILL_NAME, LEVELS, VERDICTS, DEFAULT_TIMEOUT_MS, markerInstruction, parseStream, skillWasUsed, claudeArgs, runClaude,
} from './lib/claude.mjs';
import { gradeOutput } from './lib/grade.mjs';

// Re-exported so tests and other scripts keep importing them from here.
export { SKILL_NAME, LEVELS, VERDICTS, markerInstruction, parseStream, skillWasUsed, claudeArgs, gradeOutput };

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CASES_FILE = join(REPO_ROOT, 'evals', 'cases.json');
const RESULTS_DIR = join(REPO_ROOT, 'evals', 'results');

export function loadCases(file = CASES_FILE) {
  return JSON.parse(readFileSync(file, 'utf8')).cases;
}

async function runCase(prompt, model) {
  const { stdout } = await runClaude(prompt, { args: claudeArgs(model), timeoutMs: DEFAULT_TIMEOUT_MS });
  return stdout;
}

function printResult(id, grade, extra = '') {
  console.log(`${grade.pass ? 'PASS' : 'FAIL'}  ${id}${extra}`);
  for (const c of grade.checks.filter((check) => !check.pass)) {
    console.log(`      ✖ ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
  }
}

function summarize(results) {
  const passed = results.filter((r) => r.pass).length;
  const cost = results.reduce((sum, r) => sum + (r.costUsd ?? 0), 0);
  console.log(`\n${passed}/${results.length} cases passed` + (cost ? `; reported cost $${cost.toFixed(2)}` : ''));
  return passed === results.length ? 0 : 1;
}

function parseArgs(argv) {
  const opts = { cases: [], dryRun: false, model: null, grade: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--case') opts.cases.push(argv[++i]);
    else if (arg === '--model') opts.model = argv[++i];
    else if (arg === '--grade') opts.grade = resolve(argv[++i] ?? '');
    else throw new Error(`Unknown option: ${arg}`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let cases = loadCases();
  if (opts.cases.length) {
    const unknown = opts.cases.filter((id) => !cases.some((c) => c.id === id));
    if (unknown.length) throw new Error(`Unknown case id(s): ${unknown.join(', ')}`);
    cases = cases.filter((c) => opts.cases.includes(c.id));
  }

  if (opts.grade) {
    const results = [];
    for (const c of cases) {
      const file = join(opts.grade, `${c.id}.jsonl`);
      if (!existsSync(file)) { console.log(`SKIP  ${c.id} (no saved output)`); continue; }
      const parsed = parseStream(readFileSync(file, 'utf8'));
      const grade = gradeOutput(c, parsed);
      printResult(c.id, grade);
      results.push({ id: c.id, pass: grade.pass, costUsd: parsed.costUsd });
    }
    return summarize(results);
  }

  if (opts.dryRun) {
    console.log(`Command (run in an empty temporary folder, prompt on stdin):\n  claude ${claudeArgs(opts.model).join(' ')}\n`);
    for (const c of cases) console.log(`- ${c.id} [${c.mode}] expects ${(c.expected_levels ?? c.expected_verdicts).join(' | ')}`);
    console.log(`\n${cases.length} case(s). Nothing was sent to Claude.`);
    return 0;
  }

  const runDir = join(RESULTS_DIR, new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(runDir, { recursive: true });
  console.log(`Saving outputs to ${runDir}\n`);
  const results = [];
  for (const c of cases) {
    try {
      const raw = await runCase(c.prompt + markerInstruction(c), opts.model);
      writeFileSync(join(runDir, `${c.id}.jsonl`), raw);
      const parsed = parseStream(raw);
      writeFileSync(join(runDir, `${c.id}.md`), parsed.text);
      const grade = gradeOutput(c, parsed);
      const extra = parsed.costUsd != null ? `  ($${parsed.costUsd.toFixed(3)}, ${parsed.turns ?? '?'} turns)` : '';
      printResult(c.id, grade, extra);
      results.push({ id: c.id, pass: grade.pass, costUsd: parsed.costUsd, checks: grade.checks });
    } catch (err) {
      console.log(`ERROR ${c.id}: ${err.message}`);
      results.push({ id: c.id, pass: false, error: err.message });
    }
  }
  writeFileSync(join(runDir, 'summary.json'), JSON.stringify(results, null, 2));
  return summarize(results);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
  });
}
