// Core of the baseline-versus-skill benchmark: run planning, prerequisite checks,
// isolated execution, decision grading and the optional rubric judge.
// Pure functions where possible; every process start goes through an injectable
// `spawnFn`/`execFn` so tests never call Claude. Node.js built-in modules only.

import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  LEVELS, VERDICTS, SKILL_NAME, benchmarkArgs, judgeArgs, markerInstruction, parseStream, readDecision, runClaude, skillWasUsed,
} from './claude.mjs';
import { buildJudgePrompt, scoreJudgment, validateJudgment, judgeSchema } from './rubric.mjs';
import { install, REPO_ROOT, runtimeFiles } from '../install.mjs';
import { gradeOutput } from './grade.mjs';

export const CONDITIONS = ['baseline', 'ozne'];
export const SCHEMA_VERSION = 1;
const RUNG = Object.fromEntries(LEVELS.map((l, i) => [l, i + 1]));
const SEVERITY = Object.fromEntries(VERDICTS.map((v, i) => [v, i + 1]));

// ---------------------------------------------------------------- decisions

/**
 * Compare the decision an answer declared with the cases' expected outcomes.
 * direction: 'correct', 'over' (more complex, or harsher for reviews), 'under' (simpler, or more lenient),
 * or 'none' when no valid marker was found.
 */
export function classifyDecision(caseDef, decided) {
  const expected = caseDef.mode === 'review' ? caseDef.expected_verdicts : caseDef.expected_levels;
  const order = caseDef.mode === 'review' ? SEVERITY : RUNG;
  if (decided == null || !(decided in order)) return { decided: decided ?? null, correct: false, direction: 'none' };
  if (expected.includes(decided)) return { decided, correct: true, direction: 'correct' };
  const ranks = expected.map((e) => order[e]);
  if (order[decided] > Math.max(...ranks)) return { decided, correct: false, direction: 'over' };
  if (order[decided] < Math.min(...ranks)) return { decided, correct: false, direction: 'under' };
  return { decided, correct: false, direction: 'none' };
}

// ----------------------------------------------------------------- planning

export const runId = (caseId, condition, run) => `${caseId}__${condition}__r${run}`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded Fisher-Yates shuffle, so a plan is reproducible from its seed. */
export function shuffle(items, seed) {
  const rand = mulberry32(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every (case, condition, run) combination in a shuffled order, so conditions are interleaved over time. */
export function planRuns({ cases, conditions, runs, seed }) {
  const plan = [];
  for (const c of cases) for (const condition of conditions) for (let run = 1; run <= runs; run++) {
    plan.push({ id: runId(c.id, condition, run), caseId: c.id, condition, run });
  }
  return shuffle(plan, seed);
}

// ------------------------------------------------------------ prerequisites

/**
 * Check that the Claude Code CLI exists and is signed in, without sending a prompt.
 * Returns { ok, missing: [string], version, authMethod }. `execFn(command, args)` returns stdout.
 */
export function checkPrerequisites({ command = 'claude', execFn = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }) } = {}) {
  const missing = [];
  let version = null;
  let authMethod = null;
  try {
    version = String(execFn(command, ['--version'])).trim().split(/\s+/)[0] || null;
  } catch {
    missing.push('The `claude` command was not found. Install Claude Code (https://claude.com/claude-code) and make sure it is on your PATH.');
    return { ok: false, missing, version, authMethod };
  }
  try {
    const status = JSON.parse(String(execFn(command, ['auth', 'status'])));
    authMethod = status.authMethod ?? null;
    if (status.loggedIn !== true) missing.push('Claude Code is not signed in. Run `claude auth login`, then retry.');
  } catch {
    missing.push('Could not read the sign-in status (`claude auth status`). Sign in with `claude auth login`, then retry.');
  }
  return { ok: missing.length === 0, missing, version, authMethod };
}

/** Facts about the user's environment that can leak into a run despite --setting-sources project. */
export function isolationNotes({ env = process.env, exists = existsSync, home = homedir() } = {}) {
  const configDir = env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  const notes = [];
  if (exists(join(configDir, 'CLAUDE.md'))) notes.push(`A personal CLAUDE.md exists at ${join(configDir, 'CLAUDE.md')}; it may apply to both conditions.`);
  if (env.CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD) notes.push('CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD is set.');
  return { level: notes.length ? 'partial' : 'strict', notes };
}

/** Hash of the runtime files that make up the skill, so results can be tied to its exact content. */
export function skillFingerprint(root = REPO_ROOT) {
  const h = createHash('sha256');
  for (const file of runtimeFiles(root)) h.update(file).update('\0').update(readFileSync(join(root, file)));
  return h.digest('hex').slice(0, 16);
}

export function gitInfo(root = REPO_ROOT, execFn = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) {
  try {
    const commit = String(execFn(['rev-parse', '--short', 'HEAD'])).trim();
    const dirty = String(execFn(['status', '--porcelain', '--', 'SKILL.md', 'references', 'templates', 'examples', 'LICENSE'])).trim().length > 0;
    return { commit, dirtyRuntimeFiles: dirty };
  } catch {
    return { commit: null, dirtyRuntimeFiles: null };
  }
}

// ---------------------------------------------------------------- isolation

/** Check from the session init event that a run had exactly the condition it claims. */
export function verifyIsolation(condition, init) {
  if (!init || !Array.isArray(init.skills)) return { ok: false, reason: 'the session did not report its skills, so isolation could not be verified' };
  const hasSkill = init.skills.some((s) => s === SKILL_NAME || String(s).endsWith(`:${SKILL_NAME}`));
  if (condition === 'baseline' && hasSkill) return { ok: false, reason: `baseline run had the ${SKILL_NAME} skill available` };
  if (condition === 'ozne' && !hasSkill) return { ok: false, reason: `ozne run did not have the ${SKILL_NAME} skill available` };
  return { ok: true, reason: null };
}

// ---------------------------------------------------------------- execution

const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

export function resultPaths(dir) {
  return {
    runs: join(dir, 'runs'), raw: join(dir, 'raw'), answers: join(dir, 'answers'), judgments: join(dir, 'judgments'),
  };
}

export function ensureResultDirs(dir) {
  for (const p of Object.values(resultPaths(dir))) mkdirSync(p, { recursive: true });
}

/**
 * Run one (case, condition, run) in a fresh temporary folder and write its files.
 * Never throws for a failed run: the record carries status 'error' and the message.
 * A run that was not executed has no record, so it can never count as passed.
 */
export async function executeRun({ item, caseDef, dir, model, maxBudgetUsd, timeoutMs, spawnFn = spawn, command = 'claude', now = () => new Date() }) {
  const startedAt = now().toISOString();
  const record = {
    schema: SCHEMA_VERSION,
    id: item.id,
    caseId: item.caseId,
    condition: item.condition,
    run: item.run,
    mode: caseDef.mode,
    status: 'error',
    error: null,
    startedAt,
    wallMs: null,
    durationMs: null,
    requestedModel: model ?? null,
    model: null,
    claudeCodeVersion: null,
    skillsAvailable: null,
    skillLoaded: null,
    usage: null,
    costUsd: null,
    turns: null,
    decision: null,
    legacyKeywordChecks: null,
  };
  const paths = resultPaths(dir);
  try {
    const setup = (cwd) => {
      mkdirSync(join(cwd, '.claude'), { recursive: true });
      if (item.condition === 'ozne') install(REPO_ROOT, join(cwd, '.claude', 'skills', SKILL_NAME));
    };
    const { stdout, wallMs } = await runClaude(caseDef.prompt + markerInstruction(caseDef), {
      args: benchmarkArgs({ model, maxBudgetUsd }), setup, timeoutMs, spawnFn, command,
    });
    writeFileSync(join(paths.raw, `${item.id}.jsonl`), stdout);
    const parsed = parseStream(stdout);
    writeFileSync(join(paths.answers, `${item.id}.md`), parsed.text);
    Object.assign(record, {
      wallMs,
      durationMs: parsed.durationMs,
      model: parsed.init?.model ?? null,
      claudeCodeVersion: parsed.init?.claudeCodeVersion ?? null,
      skillsAvailable: parsed.init?.skills?.length ?? null,
      skillLoaded: skillWasUsed(parsed.toolUses),
      usage: parsed.usage,
      costUsd: parsed.costUsd,
      turns: parsed.turns,
    });
    const isolation = verifyIsolation(item.condition, parsed.init);
    if (!isolation.ok) {
      record.status = 'contaminated';
      record.error = isolation.reason;
    } else if (parsed.isError || !parsed.text.trim()) {
      record.status = 'error';
      record.error = parsed.isError ? 'claude reported an error result' : 'empty answer';
    } else {
      record.status = 'completed';
      record.error = null;
      record.decision = classifyDecision(caseDef, readDecision(caseDef.mode, parsed.text));
      const legacy = gradeOutput(caseDef, { text: parsed.text, toolUses: parsed.toolUses });
      const checks = legacy.checks.filter((c) => c.name !== 'skill used');
      record.legacyKeywordChecks = { pass: checks.every((c) => c.pass), failed: checks.filter((c) => !c.pass).map((c) => c.name) };
    }
  } catch (err) {
    record.status = 'error';
    record.error = err.message;
  }
  writeJson(join(paths.runs, `${item.id}.json`), record);
  return record;
}

export function readRecord(dir, id) {
  const file = join(resultPaths(dir).runs, `${id}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

/** Execute planned runs with a small worker pool. Runs that already completed in `dir` are skipped (resume). */
export async function executePlan({ plan, cases, dir, concurrency = 1, onResult = () => {}, ...runOptions }) {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const queue = plan.filter((item) => readRecord(dir, item.id)?.status !== 'completed');
  const skipped = plan.length - queue.length;
  const results = [];
  const worker = async () => {
    while (queue.length) {
      const item = queue.shift();
      const record = await executeRun({ item, caseDef: byId.get(item.caseId), dir, ...runOptions });
      results.push(record);
      onResult(record);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return { executed: results, skipped };
}

// -------------------------------------------------------------------- judge

/**
 * Grade one saved answer with the rubric judge. The judge sees the scenario and the answer text only.
 * Invalid output is retried once with the errors listed; if it is still invalid the result is
 * 'judge_error' and the run counts as not judged. Scores are never repaired.
 */
export async function judgeRun({ record, caseDef, answer, rubric, dir, model, attempts = 2, timeoutMs, maxBudgetUsd, spawnFn = spawn, command = 'claude' }) {
  const result = {
    schema: SCHEMA_VERSION,
    id: record.id,
    source: 'llm',
    status: 'judge_error',
    attempts: 0,
    requestedJudgeModel: model ?? null,
    judgeModel: null,
    judgeClaudeCodeVersion: null,
    usage: null,
    costUsd: null,
    durationMs: null,
    errors: [],
    judgment: null,
    derived: null,
  };
  const basePrompt = buildJudgePrompt({ rubric, caseDef, answer });
  let prompt = basePrompt;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    result.attempts = attempt;
    try {
      const { stdout } = await runClaude(prompt, {
        args: judgeArgs({ model, schema: judgeSchema(), maxBudgetUsd }), timeoutMs, spawnFn, command,
      });
      const parsed = parseStream(stdout);
      result.judgeModel = parsed.init?.model ?? result.judgeModel;
      result.judgeClaudeCodeVersion = parsed.init?.claudeCodeVersion ?? result.judgeClaudeCodeVersion;
      result.usage = parsed.usage ?? result.usage;
      result.costUsd = (result.costUsd ?? 0) + (parsed.costUsd ?? 0);
      result.durationMs = (result.durationMs ?? 0) + (parsed.durationMs ?? 0);
      let judgment = parsed.structuredOutput;
      if (!judgment) {
        try { judgment = JSON.parse(parsed.text); } catch { judgment = null; }
      }
      const check = validateJudgment(judgment, { rubric, caseDef, answer });
      if (check.ok) {
        result.status = 'judged';
        result.errors = [];
        result.judgment = judgment;
        result.derived = scoreJudgment(judgment);
        break;
      }
      result.errors = check.errors;
      prompt = `${basePrompt}\n\n## Your previous attempt was rejected\n\nFix these problems and return the full grading again:\n${check.errors.map((e) => `- ${e}`).join('\n')}`;
    } catch (err) {
      result.errors = [err.message];
    }
  }
  writeJson(join(resultPaths(dir).judgments, `${record.id}.json`), result);
  return result;
}

// ------------------------------------------------------------------ results

const readJsonDir = (folder) => (existsSync(folder)
  ? readdirSync(folder).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')))
  : []);

export const loadRecords = (dir) => readJsonDir(resultPaths(dir).runs);

/** Judgments by source: { llm: Map(runId -> record), human: Map(runId -> record) }. */
export function loadJudgments(dir) {
  const out = { llm: new Map(), human: new Map() };
  for (const j of readJsonDir(resultPaths(dir).judgments)) (j.source === 'human' ? out.human : out.llm).set(j.id, j);
  return out;
}

export const readAnswer = (dir, id) => {
  const file = join(resultPaths(dir).answers, `${id}.md`);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};

export function writeHumanJudgment(dir, { runId: id, rater, derived }) {
  writeJson(join(resultPaths(dir).judgments, `${id}.human.json`), {
    schema: SCHEMA_VERSION, id, source: 'human', status: 'judged', rater, derived, importedAt: new Date().toISOString(),
  });
}

export const readManifest = (dir) => {
  const file = join(dir, 'manifest.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
};

export const writeManifest = (dir, manifest) => writeJson(join(dir, 'manifest.json'), manifest);

/** Newest run directory (names start with a sortable timestamp), or null. */
export function latestRunDir(resultsRoot) {
  if (!existsSync(resultsRoot)) return null;
  const dirs = readdirSync(resultsRoot, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(resultsRoot, d.name, 'manifest.json'))).map((d) => d.name).sort();
  return dirs.length ? join(resultsRoot, dirs[dirs.length - 1]) : null;
}
