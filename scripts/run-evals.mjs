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

import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_NAME = 'ozne-agents-ai';
export const LEVELS = ['deterministic', 'single-call', 'hybrid-workflow', 'single-agent', 'multi-agent'];
export const VERDICTS = ['sound', 'sound-with-changes', 'needs-redesign'];
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CASES_FILE = join(REPO_ROOT, 'evals', 'cases.json');
const RESULTS_DIR = join(REPO_ROOT, 'evals', 'results');
const TIMEOUT_MS = 10 * 60 * 1000;

export function loadCases(file = CASES_FILE) {
  return JSON.parse(readFileSync(file, 'utf8')).cases;
}

/** The text appended to every prompt so the grader can read the decision reliably. */
export function markerInstruction(caseDef) {
  return caseDef.mode === 'review'
    ? `\n\nAt the very end of your answer, add one line exactly in the form "REVIEW_VERDICT: <${VERDICTS.join('|')}>".`
    : `\n\nAt the very end of your answer, add one line exactly in the form "ARCHITECTURE_LEVEL: <${LEVELS.join('|')}>".`;
}

/**
 * Parse `claude -p --output-format stream-json --verbose` output.
 * Returns { text, toolUses: [{ name, input }], costUsd, turns }.
 * Falls back to treating the whole output as plain text if no JSON events are found.
 */
export function parseStream(raw) {
  const toolUses = [];
  let text = '';
  let costUsd = null;
  let turns = null;
  let sawJson = false;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim().startsWith('{')) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    sawJson = true;
    const content = event?.message?.content;
    if (event.type === 'assistant' && Array.isArray(content)) {
      for (const block of content) {
        if (block?.type === 'tool_use') toolUses.push({ name: block.name, input: block.input ?? {} });
      }
    }
    if (event.type === 'result') {
      if (typeof event.result === 'string') text = event.result;
      if (typeof event.total_cost_usd === 'number') costUsd = event.total_cost_usd;
      if (typeof event.num_turns === 'number') turns = event.num_turns;
    }
  }
  if (!sawJson) text = raw;
  return { text, toolUses, costUsd, turns };
}

export function skillWasUsed(toolUses) {
  return toolUses.some((t) => t.name === 'Skill' && String(t.input?.skill ?? t.input?.name ?? '').endsWith(SKILL_NAME));
}

/** Grade one answer. Returns { pass, checks: [{ name, pass, detail }] }. */
export function gradeOutput(caseDef, { text, toolUses = [] }) {
  const checks = [];
  checks.push({ name: 'skill used', pass: skillWasUsed(toolUses), detail: toolUses.map((t) => t.name).join(', ') || 'no tool calls' });

  const markerName = caseDef.mode === 'review' ? 'REVIEW_VERDICT' : 'ARCHITECTURE_LEVEL';
  const expected = caseDef.mode === 'review' ? caseDef.expected_verdicts : caseDef.expected_levels;
  const markers = [...text.matchAll(new RegExp(`${markerName}:\\s*\\**\\s*([a-z-]+)`, 'gi'))];
  const decided = markers.length ? markers[markers.length - 1][1].toLowerCase() : null;
  checks.push({
    name: caseDef.mode === 'review' ? 'verdict' : 'architecture level',
    pass: decided !== null && expected.includes(decided),
    detail: `got ${decided ?? 'no marker'}; expected ${expected.join(' or ')}`,
  });

  for (const pattern of caseDef.must_mention ?? []) {
    checks.push({ name: `mentions /${pattern}/`, pass: new RegExp(pattern, 'i').test(text), detail: '' });
  }
  for (const pattern of caseDef.must_not_mention ?? []) {
    checks.push({ name: `avoids /${pattern}/`, pass: !new RegExp(pattern, 'i').test(text), detail: '' });
  }
  return { pass: checks.every((c) => c.pass), checks };
}

export function claudeArgs(model) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--allowedTools', 'Skill', 'Read',
    '--disallowedTools', 'Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch',
    // Ignore every MCP server from the user's environment so results do not depend on local connectors.
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
  ];
  if (model) args.push('--model', model);
  return args;
}

function runClaude(prompt, model) {
  const cwd = mkdtempSync(join(tmpdir(), 'ozne-eval-'));
  return new Promise((resolvePromise, reject) => {
    const child = spawn('claude', claudeArgs(model), { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('timed out')); }, TIMEOUT_MS);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      rmSync(cwd, { recursive: true, force: true });
      if (code !== 0 && !stdout) reject(new Error(`claude exited with ${code}: ${stderr.trim()}`));
      else resolvePromise(stdout);
    });
    child.stdin.end(prompt);
  });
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
      const raw = await runClaude(c.prompt + markerInstruction(c), opts.model);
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
