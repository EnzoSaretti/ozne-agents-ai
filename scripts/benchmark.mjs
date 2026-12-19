#!/usr/bin/env node
// Baseline-versus-skill benchmark for ozne-agents-ai.
//
// Runs the cases in evals/cases.json through `claude -p` twice per run: once without
// the skill (baseline) and once with it (ozne), several times each, in isolated temporary
// folders, then grades and compares them. See docs/benchmark.md.
//
// Usage (from the repository root; npm scripts are listed in package.json):
//   node scripts/benchmark.mjs doctor                         check the prerequisites; calls nothing
//   node scripts/benchmark.mjs run --dry-run                  show the plan; calls nothing
//   node scripts/benchmark.mjs run [options]                  execute runs, then write the report
//   node scripts/benchmark.mjs judge --run-id <id> [options]  grade saved answers with an LLM judge (optional)
//   node scripts/benchmark.mjs report [--run-id <id>]         rebuild the report from saved results; calls nothing
//   node scripts/benchmark.mjs human-export --run-id <id>     write a blind rating pack for human raters
//   node scripts/benchmark.mjs human-import --run-id <id> --file <scores.csv> --rater <name>
//
// run options:
//   --condition baseline|ozne   repeatable; default both (run the other later with the same --run-id)
//   --case <id>                 repeatable; default every case in the chosen suite
//   --suite standard|robustness|all   default all
//   --runs <n>                  runs per case and condition (default from benchmark/config.json: 3)
//   --model <model>             pass a model to claude; the model the CLI reports is recorded
//   --run-id <id>               name of the results folder; reuse it to add conditions or resume
//   --concurrency <n>           parallel runs (default 1)
//   --max-budget-usd <n>        spending cap per run, passed to claude
//   --judge                     also grade every completed run with the LLM judge (extra calls)
//   --judge-model <model>       model for the judge (default: the CLI default)
//   --results-dir <dir>         default benchmark/results (git-ignored)
//   --claude-command <path>     the claude executable to use (default: claude from PATH)
//
// Exit codes: 0 success; 1 some runs failed or were excluded; 2 usage error; 3 prerequisite missing.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { benchmarkArgs, judgeArgs } from './lib/claude.mjs';
import {
  CONDITIONS, checkPrerequisites, ensureResultDirs, executePlan, gitInfo, isolationNotes, judgeRun, latestRunDir, loadJudgments,
  loadRecords, planRuns, readAnswer, readManifest, skillFingerprint, writeHumanJudgment, writeManifest,
} from './lib/benchmark.mjs';
import { aggregate, renderReport } from './lib/benchmark-report.mjs';
import { exportHumanPack, importHumanScores, readJson } from './lib/human.mjs';
import { loadRubric, judgeSchema } from './lib/rubric.mjs';
import { loadCases } from './run-evals.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_FILE = join(ROOT, 'benchmark', 'config.json');
const DEFAULT_RESULTS = join(ROOT, 'benchmark', 'results');

class UsageError extends Error {}

const OPTIONS = {
  condition: { type: 'string', multiple: true },
  case: { type: 'string', multiple: true },
  suite: { type: 'string' },
  runs: { type: 'string' },
  model: { type: 'string' },
  'run-id': { type: 'string' },
  concurrency: { type: 'string' },
  'max-budget-usd': { type: 'string' },
  judge: { type: 'boolean' },
  'judge-model': { type: 'string' },
  'dry-run': { type: 'boolean' },
  'results-dir': { type: 'string' },
  'claude-command': { type: 'string' },
  file: { type: 'string' },
  rater: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
};

const loadConfig = () => JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));

function positiveInt(value, name, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new UsageError(`--${name} must be a positive integer`);
  return n;
}

function selectCases(opts) {
  let cases = loadCases();
  const suite = opts.suite ?? 'all';
  if (!['standard', 'robustness', 'all'].includes(suite)) throw new UsageError('--suite must be standard, robustness or all');
  if (suite !== 'all') cases = cases.filter((c) => (c.suite ?? 'standard') === suite);
  if (opts.case?.length) {
    const unknown = opts.case.filter((id) => !cases.some((c) => c.id === id));
    if (unknown.length) throw new UsageError(`Unknown case id(s) in this suite: ${unknown.join(', ')}`);
    cases = cases.filter((c) => opts.case.includes(c.id));
  }
  if (!cases.length) throw new UsageError('No cases selected');
  return cases;
}

function selectConditions(opts) {
  const conditions = opts.condition?.length ? opts.condition : CONDITIONS;
  const bad = conditions.filter((c) => !CONDITIONS.includes(c));
  if (bad.length) throw new UsageError(`Unknown condition(s): ${bad.join(', ')}. Use ${CONDITIONS.join(' or ')}.`);
  return CONDITIONS.filter((c) => conditions.includes(c));
}

const timestampId = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');

function resolveRunDir(opts, { mustExist }) {
  const root = resolve(opts['results-dir'] ?? DEFAULT_RESULTS);
  if (opts['run-id']) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(opts['run-id'])) throw new UsageError('--run-id may only contain letters, digits, dot, dash and underscore');
    return join(root, opts['run-id']);
  }
  if (!mustExist) return join(root, timestampId());
  const latest = latestRunDir(root);
  if (!latest) throw new UsageError(`No benchmark results found in ${root}. Run "node scripts/benchmark.mjs run" first, or pass --run-id.`);
  return latest;
}

function printMissing(prereq) {
  console.error('Cannot run: a prerequisite is missing. No runs were made and no results were written.');
  for (const m of prereq.missing) console.error(`  - ${m}`);
}

function writeReport(dir) {
  const manifest = readManifest(dir);
  if (!manifest) throw new UsageError(`${dir} has no manifest.json; it is not a benchmark run folder`);
  const config = loadConfig();
  const allCases = loadCases();
  const cases = manifest.cases.map((id) => allCases.find((c) => c.id === id)).filter(Boolean);
  const records = loadRecords(dir);
  const plan = planRuns({ cases, conditions: manifest.conditions, runs: manifest.runsPerCase, seed: manifest.seed });
  const judgments = loadJudgments(dir);
  const summary = aggregate({
    records, judgmentsBySource: judgments, cases, plan, conditions: manifest.conditions, thresholds: config.thresholds,
  });
  const seen = (pick) => [...new Set(records.map(pick).filter(Boolean))].sort();
  const judgeModels = [...new Set([...judgments.llm.values()].map((j) => j.judgeModel).filter(Boolean))].sort();
  const reportManifest = {
    ...manifest,
    modelsSeen: seen((r) => r.model),
    claudeCodeVersions: seen((r) => r.claudeCodeVersion),
    judge: { models: judgeModels },
  };
  writeFileSync(join(dir, 'summary.json'), `${JSON.stringify({ manifest: reportManifest, summary }, null, 2)}\n`);
  const report = renderReport({ summary, manifest: reportManifest, cases });
  writeFileSync(join(dir, 'report.md'), report);
  return { report, summary, path: join(dir, 'report.md') };
}

function printPlan({ dir, cases, conditions, runs, model, judge, concurrency, prereq, isolation }) {
  const subjectRuns = cases.length * conditions.length * runs;
  console.log(`Results folder: ${dir}`);
  console.log(`Cases: ${cases.length} (${cases.filter((c) => c.suite === 'robustness').length} robustness); conditions: ${conditions.join(', ')}; runs per case: ${runs}; concurrency: ${concurrency}`);
  console.log(`Model: ${model ?? 'Claude Code default'} (the model the CLI reports is recorded per run)`);
  console.log(`Subject runs: ${subjectRuns}${judge ? `; judge calls: up to ${subjectRuns} (more if a judgment is rejected and retried)` : '; judge: not requested (add --judge, or run the judge command later)'}`);
  console.log('Every subject run uses a fresh temporary folder and no saved session. Both conditions use the same command:');
  console.log(`  claude ${benchmarkArgs({ model }).join(' ')}`);
  console.log('The ozne condition differs only by .claude/skills/ozne-agents-ai in that folder.');
  console.log(`Isolation: ${isolation.level}${isolation.notes.length ? ` (${isolation.notes.join(' ')})` : ''}`);
  console.log(`Prerequisites: ${prereq.ok ? `ok (Claude Code ${prereq.version}, ${prereq.authMethod ?? 'signed in'})` : `MISSING - ${prereq.missing.join(' ')}`}`);
  console.log('Running calls Claude and consumes usage; the cost is not estimated here.');
}

async function cmdRun(opts) {
  const config = loadConfig();
  const cases = selectCases(opts);
  const conditions = selectConditions(opts);
  const runs = positiveInt(opts.runs, 'runs', config.runsPerCase);
  const concurrency = positiveInt(opts.concurrency, 'concurrency', 1);
  const dir = resolveRunDir(opts, { mustExist: false });
  const isolation = isolationNotes();
  const command = opts['claude-command'] ?? 'claude';
  const prereq = checkPrerequisites({ command });

  if (opts['dry-run']) {
    printPlan({ dir, cases, conditions, runs, model: opts.model, judge: opts.judge, concurrency, prereq, isolation });
    console.log('\nDry run: nothing was sent to Claude and no files were written.');
    return 0;
  }
  if (!prereq.ok) { printMissing(prereq); return 3; }

  const existing = readManifest(dir);
  const seed = existing?.seed ?? config.seed;
  if (existing && (existing.runsPerCase !== runs || existing.cases.join() !== cases.map((c) => c.id).join() || existing.seed !== seed)) {
    throw new UsageError(`${dir} already holds a run with different cases, runs per case or seed. Use a new --run-id, or repeat the original options.`);
  }
  ensureResultDirs(dir);
  const manifest = {
    schema: 1,
    runId: dir.split(/[\\/]/).pop(),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    repoVersion: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version,
    skillFingerprint: skillFingerprint(),
    git: gitInfo(),
    requestedModel: opts.model ?? existing?.requestedModel ?? null,
    runsPerCase: runs,
    seed,
    cases: cases.map((c) => c.id),
    conditions: CONDITIONS.filter((c) => conditions.includes(c) || existing?.conditions?.includes(c)),
    isolation,
    timeoutMs: config.timeoutMs,
    maxBudgetUsdPerRun: opts['max-budget-usd'] ? Number(opts['max-budget-usd']) : config.maxBudgetUsdPerRun,
    claudeCode: { version: prereq.version, authMethod: prereq.authMethod },
  };
  writeManifest(dir, manifest);

  printPlan({ dir, cases, conditions, runs, model: opts.model, judge: opts.judge, concurrency, prereq, isolation });
  const plan = planRuns({ cases, conditions, runs, seed });
  const { executed, skipped } = await executePlan({
    plan, cases, dir, concurrency, model: opts.model, timeoutMs: config.timeoutMs, maxBudgetUsd: manifest.maxBudgetUsdPerRun, command,
    onResult: (r) => console.log(`${r.status.toUpperCase().padEnd(12)} ${r.id}${r.error ? `  (${r.error})` : ''}`),
  });
  if (skipped) console.log(`${skipped} run(s) already completed in this folder were skipped.`);
  const failed = executed.filter((r) => r.status !== 'completed').length;

  if (opts.judge) await cmdJudge({ ...opts, 'run-id': manifest.runId, 'results-dir': opts['results-dir'] });
  const { path } = writeReport(dir);
  console.log(`\nReport: ${path}`);
  return failed ? 1 : 0;
}

async function cmdJudge(opts) {
  const config = loadConfig();
  const dir = resolveRunDir(opts, { mustExist: true });
  const manifest = readManifest(dir);
  if (!manifest) throw new UsageError(`${dir} is not a benchmark run folder`);
  const command = opts['claude-command'] ?? 'claude';
  const prereq = checkPrerequisites({ command });
  if (!prereq.ok) { printMissing(prereq); return 3; }
  const rubric = loadRubric();
  const cases = loadCases();
  const done = loadJudgments(dir).llm;
  const todo = loadRecords(dir).filter((r) => r.status === 'completed' && done.get(r.id)?.status !== 'judged');
  console.log(`Judging ${todo.length} answer(s); judge model: ${opts['judge-model'] ?? config.judge.model ?? 'Claude Code default'}.`);
  let errors = 0;
  for (const record of todo) {
    const caseDef = cases.find((c) => c.id === record.caseId);
    const answer = readAnswer(dir, record.id);
    if (!caseDef || answer === null) { console.log(`SKIP         ${record.id} (case or answer missing)`); continue; }
    const result = await judgeRun({
      record, caseDef, answer, rubric, dir, model: opts['judge-model'] ?? config.judge.model ?? undefined,
      attempts: config.judge.attempts, timeoutMs: config.judge.timeoutMs, maxBudgetUsd: config.judge.maxBudgetUsdPerCall ?? undefined, command,
    });
    if (result.status !== 'judged') errors++;
    console.log(`${result.status.toUpperCase().padEnd(12)} ${record.id}${result.errors.length ? `  (${result.errors[0]})` : ''}`);
  }
  if (opts.command !== 'run') console.log(`Report: ${writeReport(dir).path}`);
  return errors ? 1 : 0;
}

function cmdReport(opts) {
  const dir = resolveRunDir(opts, { mustExist: true });
  const { report, path } = writeReport(dir);
  console.log(report);
  console.log(`Saved: ${path}`);
  return 0;
}

function cmdHumanExport(opts) {
  const dir = resolveRunDir(opts, { mustExist: true });
  const rubric = loadRubric();
  const cases = loadCases();
  const manifest = readManifest(dir);
  if (!manifest) throw new UsageError(`${dir} is not a benchmark run folder`);
  const items = loadRecords(dir).filter((r) => r.status === 'completed').map((record) => ({
    record, caseDef: cases.find((c) => c.id === record.caseId), answer: readAnswer(dir, record.id),
  })).filter((i) => i.caseDef && i.answer !== null);
  if (!items.length) throw new UsageError('No completed runs to export');
  const { count, folder } = exportHumanPack({ dir, items, rubric, seed: manifest.seed });
  console.log(`Wrote ${count} blind item(s) to ${folder}`);
  console.log('Give raters items/, RUBRIC.md and scores.csv only. Keep key.json (item to run) away from them.');
  console.log(`After rating: node scripts/benchmark.mjs human-import --run-id ${manifest.runId} --file <scores.csv> --rater <name>`);
  return 0;
}

function cmdHumanImport(opts) {
  if (!opts.file || !opts.rater) throw new UsageError('human-import needs --file <scores.csv> and --rater <name>');
  const dir = resolveRunDir(opts, { mustExist: true });
  const key = readJson(join(dir, 'human', 'key.json'));
  const { records, errors } = importHumanScores({
    csvText: readFileSync(resolve(opts.file), 'utf8'), key, rubric: loadRubric(), rater: opts.rater,
  });
  for (const rec of records) writeHumanJudgment(dir, rec);
  console.log(`Imported ${records.length} rating(s) from ${opts.rater}.`);
  for (const e of errors) console.error(`  rejected: ${e}`);
  console.log(`Report: ${writeReport(dir).path}`);
  return errors.length ? 1 : 0;
}

function cmdDoctor(opts) {
  const prereq = checkPrerequisites({ command: opts['claude-command'] ?? 'claude' });
  const isolation = isolationNotes();
  console.log(`Claude Code: ${prereq.version ?? 'not found'}`);
  console.log(`Signed in: ${prereq.ok ? `yes (${prereq.authMethod ?? 'unknown method'})` : 'no or unknown'}`);
  console.log(`Isolation: ${isolation.level}${isolation.notes.length ? ` - ${isolation.notes.join(' ')}` : ''}`);
  console.log(`Judge command line: claude ${judgeArgs({ schema: judgeSchema() }).slice(0, 10).join(' ')} ...`);
  if (!prereq.ok) { printMissing(prereq); return 3; }
  console.log('Ready. Preview with "npm run benchmark:dry-run"; running consumes Claude usage.');
  return 0;
}

async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 34).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return 0;
  }
  let opts;
  try {
    opts = parseArgs({ args: rest, options: OPTIONS, allowPositionals: false }).values;
  } catch (err) {
    throw new UsageError(err.message);
  }
  opts.command = command;
  switch (command) {
    case 'run': return cmdRun(opts);
    case 'judge': return cmdJudge(opts);
    case 'report': return cmdReport(opts);
    case 'human-export': return cmdHumanExport(opts);
    case 'human-import': return cmdHumanImport(opts);
    case 'doctor': return cmdDoctor(opts);
    default: throw new UsageError(`Unknown command: ${command}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = err instanceof UsageError ? 2 : 1;
  });
}

export { main };
