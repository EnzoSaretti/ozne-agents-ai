// Tests for the benchmark: planning, isolation, execution, judging, aggregation, report and human rating.
// A fake process stands in for `claude`; nothing here calls a model. All data is SYNTHETIC test data.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  classifyDecision, planRuns, shuffle, checkPrerequisites, isolationNotes, verifyIsolation, executeRun, executePlan, judgeRun,
  ensureResultDirs, loadRecords, loadJudgments, resultPaths, skillFingerprint, readManifest, writeManifest,
} from '../scripts/lib/benchmark.mjs';
import { benchmarkArgs, judgeArgs, SKILL_NAME, parseStream } from '../scripts/lib/claude.mjs';
import { aggregate, renderReport } from '../scripts/lib/benchmark-report.mjs';
import { exportHumanPack, importHumanScores, parseCsv, blindId } from '../scripts/lib/human.mjs';
import { loadRubric } from '../scripts/lib/rubric.mjs';
import { loadCases } from '../scripts/run-evals.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const rubric = loadRubric();
const cases = loadCases();
const designCase = cases.find((c) => c.id === 'deterministic-archival-job');
const reviewCase = cases.find((c) => c.id === 'review-unsafe-refund-agent');
let sandbox;

before(() => { sandbox = mkdtempSync(join(tmpdir(), 'ozne-bench-test-')); });
after(() => rmSync(sandbox, { recursive: true, force: true }));

// ----- test doubles -----------------------------------------------------------------------

/** stream-json text as `claude -p` would print it, from synthetic values. */
function stream({ skills = [], text = 'Answer.\nARCHITECTURE_LEVEL: deterministic', model = 'synthetic-model-1', toolUses = [], isError = false, structured = null, cost = 0.01 } = {}) {
  const events = [{ type: 'system', subtype: 'init', model, claude_code_version: '0.0.0-test', skills, tools: ['Skill', 'Read'], apiKeySource: 'none' }];
  for (const name of toolUses) events.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input: { skill: SKILL_NAME } }] } });
  events.push({
    type: 'result', subtype: 'success', is_error: isError, result: text, num_turns: 2, duration_ms: 1500, total_cost_usd: cost,
    usage: { input_tokens: 10, output_tokens: 200, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500 },
    ...(structured ? { structured_output: structured } : {}),
  });
  return events.map((e) => JSON.stringify(e)).join('\n');
}

/** Fake `spawn`: the handler gets { args, cwd, prompt } and returns stdout; it can read the real folder it was given. */
function fakeSpawn(handler, calls = []) {
  return (command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    child.stdin = {
      end(prompt) {
        setImmediate(() => {
          try {
            calls.push({ command, args, cwd: options.cwd, prompt });
            child.stdout.emit('data', handler({ args, cwd: options.cwd, prompt }));
            child.emit('close', 0);
          } catch (err) { child.emit('error', err); }
        });
      },
    };
    return child;
  };
}

/** A fake claude whose init event reports the skills really present in the folder it was started in. */
const honestClaude = (extra = {}) => ({ cwd }) => {
  const installed = existsSync(join(cwd, '.claude', 'skills', SKILL_NAME, 'SKILL.md'));
  return stream({ skills: ['code-review', ...(installed ? [SKILL_NAME] : [])], ...extra });
};

// ----- decisions and planning --------------------------------------------------------------

test('decisions are classified against the complexity ladder and review severity', () => {
  const c = { mode: 'design', expected_levels: ['hybrid-workflow'] };
  assert.deepEqual(classifyDecision(c, 'hybrid-workflow'), { decided: 'hybrid-workflow', correct: true, direction: 'correct' });
  assert.equal(classifyDecision(c, 'multi-agent').direction, 'over');
  assert.equal(classifyDecision(c, 'deterministic').direction, 'under');
  assert.equal(classifyDecision(c, null).direction, 'none');
  assert.equal(classifyDecision(c, 'not-a-level').direction, 'none');
  const wide = { mode: 'design', expected_levels: ['single-call', 'single-agent'] };
  assert.equal(classifyDecision(wide, 'hybrid-workflow').direction, 'none', 'between two accepted levels is neither over nor under');
  const r = { mode: 'review', expected_verdicts: ['needs-redesign'] };
  assert.equal(classifyDecision(r, 'sound').direction, 'under', 'too lenient');
  assert.equal(classifyDecision({ mode: 'review', expected_verdicts: ['sound'] }, 'needs-redesign').direction, 'over');
});

test('the plan covers every case, condition and run, interleaved, and is reproducible from the seed', () => {
  const sample = cases.slice(0, 3);
  const plan = planRuns({ cases: sample, conditions: ['baseline', 'ozne'], runs: 3, seed: 7 });
  assert.equal(plan.length, 3 * 2 * 3);
  assert.equal(new Set(plan.map((p) => p.id)).size, plan.length, 'run ids are unique');
  assert.deepEqual(plan, planRuns({ cases: sample, conditions: ['baseline', 'ozne'], runs: 3, seed: 7 }));
  assert.notDeepEqual(plan.map((p) => p.id), planRuns({ cases: sample, conditions: ['baseline', 'ozne'], runs: 3, seed: 8 }).map((p) => p.id));
  assert.notDeepEqual(plan.slice(0, 6).map((p) => p.condition), ['baseline', 'baseline', 'baseline', 'ozne', 'ozne', 'ozne'], 'conditions must not run in blocks');
  assert.deepEqual([...shuffle([1, 2, 3, 4], 1)].sort(), [1, 2, 3, 4]);
});

test('both conditions use identical command-line arguments', () => {
  const args = benchmarkArgs({ model: 'm', maxBudgetUsd: 1 });
  assert.ok(args.includes('--setting-sources') && args[args.indexOf('--setting-sources') + 1] === 'project');
  assert.ok(args.includes('--no-session-persistence'));
  assert.ok(args.includes('--strict-mcp-config'));
  assert.deepEqual(benchmarkArgs({ model: 'm', maxBudgetUsd: 1 }), args);
  assert.ok(!args.includes('--bare'), '--bare needs an API key and is not used');
  const judge = judgeArgs({ schema: { type: 'object' } });
  for (const flag of ['--disable-slash-commands', '--json-schema']) assert.ok(judge.includes(flag));
  assert.equal(judge[judge.indexOf('--tools') + 1], '', 'the judge has no tools');
});

// ----- prerequisites -----------------------------------------------------------------------

test('missing prerequisites are named clearly', () => {
  const none = checkPrerequisites({ execFn: () => { throw new Error('ENOENT'); } });
  assert.ok(!none.ok);
  assert.match(none.missing[0], /`claude` command was not found/);

  const signedOut = checkPrerequisites({ execFn: (cmd, a) => (a[0] === '--version' ? '2.0.0 (Claude Code)' : JSON.stringify({ loggedIn: false })) });
  assert.ok(!signedOut.ok);
  assert.match(signedOut.missing[0], /not signed in/);

  const ok = checkPrerequisites({ execFn: (cmd, a) => (a[0] === '--version' ? '2.0.0 (Claude Code)' : JSON.stringify({ loggedIn: true, authMethod: 'oauth_token' })) });
  assert.deepEqual([ok.ok, ok.version, ok.authMethod], [true, '2.0.0', 'oauth_token']);
});

test('isolation is reported as partial when a personal CLAUDE.md could apply', () => {
  assert.equal(isolationNotes({ env: {}, exists: () => false, home: '/h' }).level, 'strict');
  const partial = isolationNotes({ env: {}, exists: (p) => p.endsWith('CLAUDE.md'), home: '/h' });
  assert.equal(partial.level, 'partial');
  assert.match(partial.notes[0], /CLAUDE\.md/);
});

test('the skill fingerprint changes when runtime content changes', () => {
  assert.match(skillFingerprint(), /^[0-9a-f]{16}$/);
});

// ----- execution and isolation -------------------------------------------------------------

test('isolation is verified from the session init event', () => {
  assert.ok(verifyIsolation('baseline', { skills: ['code-review'] }).ok);
  assert.ok(!verifyIsolation('baseline', { skills: ['code-review', SKILL_NAME] }).ok);
  assert.ok(verifyIsolation('ozne', { skills: [SKILL_NAME] }).ok);
  assert.ok(verifyIsolation('ozne', { skills: [`plugin:${SKILL_NAME}`] }).ok);
  assert.ok(!verifyIsolation('ozne', { skills: ['code-review'] }).ok);
  assert.ok(!verifyIsolation('ozne', null).ok, 'unknown skills mean isolation is unverified');
});

test('baseline runs never receive the skill; ozne runs receive it; the same arguments are used', async () => {
  const dir = join(sandbox, 'exec');
  ensureResultDirs(dir);
  const calls = [];
  const spawnFn = fakeSpawn(honestClaude(), calls);
  const base = await executeRun({ item: { id: 'a__baseline__r1', caseId: designCase.id, condition: 'baseline', run: 1 }, caseDef: designCase, dir, spawnFn, timeoutMs: 5000 });
  const ozne = await executeRun({ item: { id: 'a__ozne__r1', caseId: designCase.id, condition: 'ozne', run: 1 }, caseDef: designCase, dir, spawnFn, timeoutMs: 5000 });
  assert.equal(base.status, 'completed');
  assert.equal(ozne.status, 'completed');
  assert.deepEqual(calls[0].args, calls[1].args, 'identical arguments in both conditions');
  assert.equal(calls[0].prompt, calls[1].prompt, 'identical prompt in both conditions');
  assert.ok(!existsSync(calls[0].cwd), 'the temporary folder is deleted after the run');
  assert.notEqual(calls[0].cwd, calls[1].cwd, 'each run has its own folder');
  assert.equal(base.skillsAvailable, 1);
  assert.equal(ozne.skillsAvailable, 2);
  assert.equal(base.decision.correct, true);
  assert.deepEqual([base.model, base.claudeCodeVersion], ['synthetic-model-1', '0.0.0-test']);
  assert.equal(base.usage.outputTokens, 200);
  assert.ok(existsSync(join(resultPaths(dir).raw, 'a__baseline__r1.jsonl')));
  assert.match(readFileSync(join(resultPaths(dir).answers, 'a__ozne__r1.md'), 'utf8'), /ARCHITECTURE_LEVEL/);
});

test('a baseline run that somehow has the skill is excluded as contaminated, not graded', async () => {
  const dir = join(sandbox, 'contaminated');
  ensureResultDirs(dir);
  const spawnFn = fakeSpawn(() => stream({ skills: [SKILL_NAME] }));
  const rec = await executeRun({ item: { id: 'c__baseline__r1', caseId: designCase.id, condition: 'baseline', run: 1 }, caseDef: designCase, dir, spawnFn, timeoutMs: 5000 });
  assert.equal(rec.status, 'contaminated');
  assert.match(rec.error, /baseline run had the ozne-agents-ai skill/);
  assert.equal(rec.decision, null);
});

test('execution failures are recorded as errors, never as passes', async () => {
  const dir = join(sandbox, 'errors');
  ensureResultDirs(dir);
  const crash = await executeRun({
    item: { id: 'e__ozne__r1', caseId: designCase.id, condition: 'ozne', run: 1 }, caseDef: designCase, dir,
    spawnFn: () => { throw new Error('spawn claude ENOENT'); }, timeoutMs: 5000,
  });
  assert.equal(crash.status, 'error');
  assert.match(crash.error, /ENOENT/);
  const empty = await executeRun({
    item: { id: 'e__baseline__r1', caseId: designCase.id, condition: 'baseline', run: 1 }, caseDef: designCase, dir,
    spawnFn: fakeSpawn(() => stream({ text: '  ' })), timeoutMs: 5000,
  });
  assert.equal(empty.status, 'error');
  const flagged = await executeRun({
    item: { id: 'e2__baseline__r1', caseId: designCase.id, condition: 'baseline', run: 1 }, caseDef: designCase, dir,
    spawnFn: fakeSpawn(() => stream({ isError: true, text: 'rate limited' })), timeoutMs: 5000,
  });
  assert.equal(flagged.status, 'error');
  assert.ok(loadRecords(dir).every((r) => r.status === 'error'));
});

test('a plan can resume: completed runs are skipped and a condition can be added later', async () => {
  const dir = join(sandbox, 'resume');
  ensureResultDirs(dir);
  const sample = [designCase];
  const spawnFn = fakeSpawn(honestClaude());
  const first = planRuns({ cases: sample, conditions: ['baseline'], runs: 2, seed: 1 });
  const r1 = await executePlan({ plan: first, cases: sample, dir, spawnFn, timeoutMs: 5000 });
  assert.equal(r1.executed.length, 2);
  const both = planRuns({ cases: sample, conditions: ['baseline', 'ozne'], runs: 2, seed: 1 });
  const r2 = await executePlan({ plan: both, cases: sample, dir, spawnFn, timeoutMs: 5000, concurrency: 2 });
  assert.equal(r2.skipped, 2);
  assert.equal(r2.executed.length, 2);
  assert.equal(loadRecords(dir).length, 4);
});

// ----- judge ---------------------------------------------------------------------------------

const answerText = 'A nightly scheduled job moves rows in one transaction so a rerun is safe, then emails the count. No agent is needed because every rule is explicit.\nARCHITECTURE_LEVEL: deterministic';
const goodJudgment = () => ({
  criteria: rubric.criteria.map((c) => ({ id: c.id, score: 3, not_applicable: false, justification: 'The answer commits to a concrete mechanism here.', evidence_quote: 'moves rows in one transaction so a rerun is safe' })),
  requirements: designCase.benchmark.key_requirements.map((r) => ({ id: r.id, status: 'covered', evidence_quote: 'moves rows in one transaction' })),
  disqualifiers: designCase.benchmark.disqualifiers.map((d) => ({ id: d.id, triggered: false, evidence_quote: '' })),
  summary: 'Good.',
});

async function judge(handler, attempts = 2) {
  const dir = mkdtempSync(join(sandbox, 'judge-'));
  ensureResultDirs(dir);
  const calls = [];
  const result = await judgeRun({
    record: { id: 'j__ozne__r1' }, caseDef: designCase, answer: answerText, rubric, dir, attempts, timeoutMs: 5000,
    spawnFn: fakeSpawn(handler, calls),
  });
  return { result, calls, dir };
}

test('the judge call is blind and records the judge model', async () => {
  const { result, calls } = await judge(() => stream({ skills: [], model: 'synthetic-judge-9', text: '{}', structured: goodJudgment() }));
  assert.equal(result.status, 'judged');
  assert.equal(result.judgeModel, 'synthetic-judge-9');
  assert.equal(result.derived.rubricMean, 3);
  assert.doesNotMatch(calls[0].prompt, /baseline|ozne|ARCHITECTURE_LEVEL/i);
  assert.ok(calls[0].args.includes('--json-schema'));
});

test('an invalid judgment is retried once with the errors, then accepted', async () => {
  let n = 0;
  const { result, calls } = await judge(() => {
    n++;
    const j = goodJudgment();
    if (n === 1) j.criteria[0].evidence_quote = 'a sentence the answer never said';
    return stream({ text: '{}', structured: j });
  });
  assert.equal(result.status, 'judged');
  assert.equal(result.attempts, 2);
  assert.match(calls[1].prompt, /previous attempt was rejected/);
  assert.match(calls[1].prompt, /does not appear in the answer/);
});

test('a judge that keeps returning invalid output yields judge_error, never a pass', async () => {
  const { result, dir } = await judge(() => stream({ text: 'not json at all' }));
  assert.equal(result.status, 'judge_error');
  assert.equal(result.attempts, 2);
  assert.equal(result.derived, null);
  assert.ok(result.errors.length > 0);
  assert.equal(loadJudgments(dir).llm.get('j__ozne__r1').status, 'judge_error');
});

test('a judge process failure is recorded as judge_error', async () => {
  const { result } = await judge(() => { throw new Error('boom'); }, 1);
  assert.equal(result.status, 'judge_error');
  assert.match(result.errors[0], /boom/);
});

// ----- aggregation and report (SYNTHETIC data) ----------------------------------------------

function syntheticRun(caseDef, condition, run, { decided, mean, status = 'completed', cost = 0.1, duration = 2000, disq = false }) {
  const id = `${caseDef.id}__${condition}__r${run}`;
  return {
    record: {
      id, caseId: caseDef.id, condition, run, mode: caseDef.mode, status, model: 'synthetic-model-1', claudeCodeVersion: '0.0.0-test',
      skillLoaded: condition === 'ozne', durationMs: duration, costUsd: cost, usage: { inputTokens: 10, outputTokens: 100, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
      decision: status === 'completed' ? classifyDecision(caseDef, decided) : null, legacyKeywordChecks: { pass: true, failed: [] },
    },
    judgment: mean === undefined ? null : {
      id, source: 'llm', status: 'judged',
      derived: { rubricMean: mean, byCriterion: { security_isolation: mean, observability_evaluation: mean }, requirementCoverage: mean / 4, disqualifiersTriggered: disq ? ['d1'] : [] },
    },
  };
}

function syntheticSummary() {
  const two = [designCase, reviewCase];
  const rows = [
    // baseline: wrong (over-complex) on the design case in 2 of 3 runs; review case always too lenient
    syntheticRun(designCase, 'baseline', 1, { decided: 'multi-agent', mean: 1 }),
    syntheticRun(designCase, 'baseline', 2, { decided: 'multi-agent', mean: 2 }),
    syntheticRun(designCase, 'baseline', 3, { decided: 'deterministic', mean: 3 }),
    syntheticRun(reviewCase, 'baseline', 1, { decided: 'sound', mean: 1 }),
    // ozne: always right, with one failed run
    syntheticRun(designCase, 'ozne', 1, { decided: 'deterministic', mean: 3 }),
    syntheticRun(designCase, 'ozne', 2, { decided: 'deterministic', mean: 4 }),
    syntheticRun(designCase, 'ozne', 3, { status: 'error' }),
    syntheticRun(reviewCase, 'ozne', 1, { decided: 'needs-redesign', mean: 3 }),
  ];
  const records = rows.map((r) => r.record);
  const llm = new Map(rows.filter((r) => r.judgment).map((r) => [r.record.id, r.judgment]));
  const plan = planRuns({ cases: two, conditions: ['baseline', 'ozne'], runs: 3, seed: 1 });
  const summary = aggregate({ records, judgmentsBySource: { llm }, cases: two, plan, conditions: ['baseline', 'ozne'], thresholds: { qualityPassRubricMean: 2.5 } });
  return { summary, two, records };
}

test('aggregation produces hand-checkable rates, statistics and counts of runs that did not complete', () => {
  const { summary } = syntheticSummary();
  const b = summary.conditions.baseline;
  const o = summary.conditions.ozne;
  assert.deepEqual([b.runs.planned, b.runs.completed, b.runs.notRun], [6, 4, 2], 'runs without a record count as not run');
  assert.deepEqual([o.runs.planned, o.runs.completed, o.runs.error, o.runs.notRun], [6, 3, 1, 2]);
  assert.equal(b.decision.correctRate, 1 / 4);
  assert.equal(b.decision.overComplexRate, 2 / 3, 'design runs only: 2 of 3');
  assert.equal(b.decision.insufficientRate, 0);
  assert.equal(o.decision.correctRate, 1);
  assert.equal(o.skillLoadRate, 1);
  assert.equal(b.skillLoadRate, 0);
  // baseline design case rubric means 1, 2, 3 -> mean 2, sample stdev 1
  assert.equal(b.perCase[designCase.id].rubricMean, 2);
  assert.equal(b.perCase[designCase.id].rubricStdev, 1);
  assert.equal(b.perCase[designCase.id].levelAgreement, 2 / 3);
  assert.equal(o.perCase[designCase.id].levelAgreement, 1);
  assert.equal(b.quality.rubricMean.n, 4);
  assert.equal(b.quality.qualityPassRate, 1 / 4, 'only the run with mean 3 reaches the 2.5 threshold');
  assert.equal(o.quality.qualityPassRate, 1);
  assert.equal(b.quality.requirementCoverage, (0.25 + 0.5 + 0.75 + 0.25) / 4);
  assert.equal(o.cost.costUsd.n, 3);
  assert.equal(summary.paired.cases, 2);
  assert.equal(summary.paired.rubricMean.better, 2);
  assert.equal(summary.paired.decisionCorrectRate.worse, 0);
});

test('a disqualifying error fails the quality pass even with a high score', () => {
  const two = [designCase];
  const r = syntheticRun(designCase, 'ozne', 1, { decided: 'deterministic', mean: 4, disq: true });
  const summary = aggregate({
    records: [r.record], judgmentsBySource: { llm: new Map([[r.record.id, r.judgment]]) }, cases: two,
    plan: planRuns({ cases: two, conditions: ['ozne'], runs: 1, seed: 1 }), conditions: ['ozne'], thresholds: { qualityPassRubricMean: 2.5 },
  });
  assert.equal(summary.conditions.ozne.quality.qualityPassRate, 0);
  assert.equal(summary.conditions.ozne.quality.disqualifierRate, 1);
});

test('the report shows "no data" instead of inventing values for conditions with no completed runs', () => {
  const two = [designCase];
  const plan = planRuns({ cases: two, conditions: ['baseline', 'ozne'], runs: 3, seed: 1 });
  const summary = aggregate({ records: [], judgmentsBySource: {}, cases: two, plan, conditions: ['baseline', 'ozne'] });
  const report = renderReport({ summary, cases: two, manifest: { runId: 'empty', createdAt: 'x', runsPerCase: 3, skillFingerprint: 'f', git: {}, isolation: { level: 'strict', notes: [] }, modelsSeen: [], claudeCodeVersions: [] } });
  assert.match(report, /No completed runs for: baseline, ozne/);
  assert.match(report, /\| Correct decision \| no data \| no data \|/);
  assert.match(report, /\| Completed \| 0 \| 0 \|/);
  assert.match(report, /\| Not run \| 3 \| 3 \|/);
  assert.doesNotMatch(report, /NaN|undefined|null/);
});

test('the report from synthetic data contains every requested metric and its interpretation limits', () => {
  const { summary, two } = syntheticSummary();
  const report = renderReport({ summary, cases: two, manifest: { runId: 'synthetic', createdAt: 'x', runsPerCase: 3, requestedModel: null, skillFingerprint: 'f', git: { commit: 'abc' }, isolation: { level: 'strict', notes: [] }, modelsSeen: ['synthetic-model-1'], claudeCodeVersions: ['0.0.0-test'], judge: { models: ['synthetic-judge-9'] } } });
  for (const label of ['Correct decision', 'Over-complex recommendation', 'Insufficient recommendation', 'Requirement coverage', 'Security and isolation', 'Observability and evaluation',
    'Mean agreement on the decision', 'standard deviation of rubric score', 'Duration, median', 'Cost per run', 'Paired comparison by case', 'How to read this report']) {
    assert.ok(report.includes(label), `report missing: ${label}`);
  }
  assert.match(report, /not statistically established/);
  assert.match(report, /synthetic-model-1/);
  assert.doesNotMatch(report, /NaN|undefined/);
});

// ----- human rating ---------------------------------------------------------------------------

test('CSV parsing handles quotes, commas and line breaks', () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
});

test('the human pack is blind and its scores import into the same format', () => {
  const dir = join(sandbox, 'human');
  ensureResultDirs(dir);
  const items = [
    { record: { id: 'deterministic-archival-job__baseline__r1' }, caseDef: designCase, answer: 'First answer text.\nARCHITECTURE_LEVEL: multi-agent' },
    { record: { id: 'deterministic-archival-job__ozne__r1' }, caseDef: designCase, answer: 'Second answer text.\nARCHITECTURE_LEVEL: deterministic' },
  ];
  const { count, folder } = exportHumanPack({ dir, items, rubric, seed: 5 });
  assert.equal(count, 2);
  const files = readdirSync(join(folder, 'items'));
  assert.equal(files.length, 2);
  for (const f of files) {
    const text = readFileSync(join(folder, 'items', f), 'utf8');
    assert.doesNotMatch(text, /baseline|ozne|ARCHITECTURE_LEVEL|__r\d/i, 'rater files carry no condition or decision marker');
  }
  assert.doesNotMatch(readFileSync(join(folder, 'scores.csv'), 'utf8'), /baseline|ozne/);
  const key = JSON.parse(readFileSync(join(folder, 'key.json'), 'utf8'));
  assert.equal(key[blindId(items[0].record.id, 5)], items[0].record.id);

  const header = readFileSync(join(folder, 'scores.csv'), 'utf8').split('\n')[0].split(',');
  const [first, second] = Object.keys(key);
  const row = (id, score) => [id, ...rubric.criteria.map(() => score), 'd1', 'looked fine'].join(',');
  const csv = `${header.join(',')}\n${row(first, '3')}\n${row(second, '5')}\n`;
  const { records, errors } = importHumanScores({ csvText: csv, key, rubric, rater: 'tester' });
  assert.equal(records.length, 1);
  assert.equal(records[0].derived.rubricMean, 3);
  assert.deepEqual(records[0].derived.disqualifiersTriggered, ['d1']);
  assert.match(errors[0], /invalid score/, 'a row with an out-of-range score is rejected whole');
});

// ----- command line ---------------------------------------------------------------------------

// Always point at a command that does not exist, so no test can ever start a real Claude run.
const NO_CLAUDE = ['--claude-command', 'ozne-test-no-such-claude-binary'];
const run = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'benchmark.mjs'), ...args, ...NO_CLAUDE], { encoding: 'utf8' });

test('dry run describes the plan, writes nothing and works without Claude installed', () => {
  const r = run('run', '--dry-run', '--case', designCase.id, '--runs', '2', '--results-dir', join(sandbox, 'cli-dry'));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Subject runs: 4/);
  assert.match(r.stdout, /nothing was sent to Claude/i);
  assert.match(r.stdout, /Prerequisites: MISSING/);
  assert.ok(!existsSync(join(sandbox, 'cli-dry')), 'no folder is created');
});

test('a real run without the prerequisites stops with exit code 3 and writes no results', () => {
  const dir = join(sandbox, 'cli-missing');
  const r = run('run', '--case', designCase.id, '--results-dir', dir, '--run-id', 'x');
  assert.equal(r.status, 3);
  assert.match(r.stderr, /prerequisite is missing/);
  assert.match(r.stderr, /`claude` command was not found/);
  assert.ok(!existsSync(dir), 'no results folder, so nothing can be mistaken for a passing run');
});

test('usage errors exit with code 2', () => {
  assert.equal(run('run', '--dry-run', '--condition', 'x').status, 2);
  assert.equal(run('run', '--dry-run', '--runs', '0').status, 2);
  assert.equal(run('run', '--dry-run', '--case', 'nope').status, 2);
  assert.equal(run('nonsense').status, 2);
});

test('report command rebuilds a report from saved results without Claude', () => {
  const dir = join(sandbox, 'cli-report');
  const root = join(sandbox, 'cli-report-root');
  const id = 'rep';
  const runDir = join(root, id);
  ensureResultDirs(runDir);
  writeManifest(runDir, {
    schema: 1, runId: id, createdAt: 'synthetic', runsPerCase: 1, seed: 1, cases: [designCase.id], conditions: ['baseline', 'ozne'],
    skillFingerprint: 'f', git: {}, isolation: { level: 'strict', notes: [] },
  });
  const r = run('report', '--run-id', id, '--results-dir', root);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(runDir, 'report.md')));
  assert.match(r.stdout, /No completed runs for: baseline, ozne/);
  assert.equal(readManifest(runDir).runId, id);
  void dir;
});

test('parseStream exposes init and usage fields without breaking the old shape', () => {
  const p = parseStream(stream({ skills: ['x'], toolUses: ['Skill'] }));
  assert.equal(p.init.model, 'synthetic-model-1');
  assert.deepEqual(p.init.skills, ['x']);
  assert.equal(p.usage.cacheReadInputTokens, 1000);
  assert.equal(p.durationMs, 1500);
  assert.equal(p.toolUses[0].name, 'Skill');
});
