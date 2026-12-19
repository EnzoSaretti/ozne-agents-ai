// Aggregation and comparative report for the benchmark. Pure functions: they read
// records already produced by scripts/benchmark.mjs and invent nothing. A value that
// cannot be computed from the data is null and is printed as "no data".

import { agreement, mean, pairedDifference, rate, stdev, summarize } from './stats.mjs';

const isDesign = (caseDef) => caseDef.mode !== 'review';

function conditionStats({ records, judgments, cases, plannedIds, threshold }) {
  const byCase = new Map(cases.map((c) => [c.id, c]));
  const eligible = records.filter((r) => r.status === 'completed');
  const count = (status) => records.filter((r) => r.status === status).length;
  const recorded = new Set(records.map((r) => r.id));
  const out = {
    runs: {
      planned: plannedIds.length,
      completed: eligible.length,
      error: count('error'),
      contaminated: count('contaminated'),
      notRun: plannedIds.filter((id) => !recorded.has(id)).length,
    },
    skillLoadRate: rate(eligible.map((r) => (typeof r.skillLoaded === 'boolean' ? r.skillLoaded : null))),
  };

  const design = eligible.filter((r) => isDesign(byCase.get(r.caseId)));
  out.decision = {
    correctRate: rate(eligible.map((r) => r.decision?.correct ?? null)),
    overComplexRate: rate(design.map((r) => r.decision?.direction === 'over')),
    insufficientRate: rate(design.map((r) => r.decision?.direction === 'under')),
    noDecisionRate: rate(eligible.map((r) => r.decision?.direction === 'none')),
    designRuns: design.length,
  };
  out.legacyKeywordPassRate = rate(eligible.map((r) => r.legacyKeywordChecks?.pass ?? null));

  const tokens = (key) => summarize(eligible.map((r) => r.usage?.[key] ?? null));
  out.cost = {
    durationMs: summarize(eligible.map((r) => r.durationMs ?? r.wallMs)),
    costUsd: summarize(eligible.map((r) => r.costUsd)),
    totalCostUsd: eligible.some((r) => typeof r.costUsd === 'number') ? eligible.reduce((s, r) => s + (r.costUsd ?? 0), 0) : null,
    inputTokens: tokens('inputTokens'),
    outputTokens: tokens('outputTokens'),
    cacheReadInputTokens: tokens('cacheReadInputTokens'),
    cacheCreationInputTokens: tokens('cacheCreationInputTokens'),
  };

  const perCase = {};
  for (const c of cases) {
    const runs = eligible.filter((r) => r.caseId === c.id);
    if (!runs.length) continue;
    const judged = runs.map((r) => judgments.get(r.id)).filter((j) => j?.status === 'judged');
    const rubricMeans = judged.map((j) => j.derived.rubricMean);
    perCase[c.id] = {
      n: runs.length,
      correctRate: rate(runs.map((r) => r.decision?.correct ?? null)),
      decisions: runs.map((r) => r.decision?.decided ?? null),
      levelAgreement: agreement(runs.map((r) => r.decision?.decided ?? null)),
      judged: judged.length,
      rubricMean: mean(rubricMeans),
      rubricStdev: stdev(rubricMeans),
      requirementCoverage: mean(judged.map((j) => j.derived.requirementCoverage)),
    };
  }

  const judgedRuns = eligible.map((r) => ({ r, j: judgments.get(r.id) })).filter(({ j }) => j?.status === 'judged');
  const judgeErrors = eligible.filter((r) => judgments.get(r.id)?.status === 'judge_error').length;
  const criterionMean = (id) => mean(judgedRuns.map(({ j }) => j.derived.byCriterion[id]));
  out.quality = {
    judgedRuns: judgedRuns.length,
    judgeErrors,
    rubricMean: summarize(judgedRuns.map(({ j }) => j.derived.rubricMean)),
    rubricMeanOfCaseMeans: mean(Object.values(perCase).map((c) => c.rubricMean)),
    requirementCoverage: mean(judgedRuns.map(({ j }) => j.derived.requirementCoverage)),
    security: criterionMean('security_isolation'),
    evaluation: criterionMean('observability_evaluation'),
    disqualifierRate: rate(judgedRuns.map(({ j }) => j.derived.disqualifiersTriggered.length > 0)),
    qualityPassRate: rate(judgedRuns.map(({ j }) => j.derived.rubricMean !== null && j.derived.rubricMean >= threshold && j.derived.disqualifiersTriggered.length === 0)),
  };
  out.consistency = {
    meanLevelAgreement: mean(Object.values(perCase).map((c) => c.levelAgreement)),
    meanRubricStdevAcrossRuns: mean(Object.values(perCase).map((c) => c.rubricStdev)),
    casesWithMultipleRuns: Object.values(perCase).filter((c) => c.n > 1).length,
  };
  out.perCase = perCase;
  return out;
}

/**
 * Summarise one benchmark directory's data.
 * `judgmentsBySource` is { llm: Map(runId -> judgment record), human: Map(...) }; either may be empty.
 */
export function aggregate({ records, judgmentsBySource = {}, cases, plan, conditions, thresholds = {} }) {
  const threshold = thresholds.qualityPassRubricMean ?? 2.5;
  const summary = { conditions: {}, paired: {}, sources: Object.keys(judgmentsBySource).filter((s) => judgmentsBySource[s]?.size) };
  const caseIds = new Set(cases.map((c) => c.id));
  for (const condition of conditions) {
    const plannedIds = plan.filter((p) => p.condition === condition && caseIds.has(p.caseId)).map((p) => p.id);
    const recs = records.filter((r) => r.condition === condition && caseIds.has(r.caseId));
    const bySource = {};
    for (const source of ['llm', 'human']) {
      bySource[source] = conditionStats({ records: recs, judgments: judgmentsBySource[source] ?? new Map(), cases, plannedIds, threshold });
    }
    summary.conditions[condition] = { ...bySource.llm, qualityBySource: { llm: bySource.llm.quality, human: bySource.human.quality } };
  }
  if (conditions.includes('baseline') && conditions.includes('ozne')) {
    const a = summary.conditions.baseline.perCase;
    const b = summary.conditions.ozne.perCase;
    const shared = Object.keys(a).filter((id) => id in b);
    summary.paired = {
      cases: shared.length,
      decisionCorrectRate: pairedDifference(shared.map((id) => [a[id].correctRate, b[id].correctRate])),
      rubricMean: pairedDifference(shared.map((id) => [a[id].rubricMean, b[id].rubricMean])),
    };
  }
  summary.thresholds = { qualityPassRubricMean: threshold };
  return summary;
}

// ----------------------------------------------------------------- rendering

const NO_DATA = 'no data';
const pct = (v) => (v === null || v === undefined ? NO_DATA : `${(v * 100).toFixed(0)}%`);
const num = (v, d = 2) => (v === null || v === undefined ? NO_DATA : v.toFixed(d));
const int = (v) => (v === null || v === undefined ? NO_DATA : Math.round(v).toLocaleString('en-US'));
const sec = (ms) => (ms === null || ms === undefined ? NO_DATA : `${(ms / 1000).toFixed(1)} s`);
const usd = (v) => (v === null || v === undefined ? NO_DATA : `$${v.toFixed(3)}`);

function table(rows, conditions, summary) {
  const head = `| Metric | ${conditions.join(' | ')} |\n|---|${conditions.map(() => '---').join('|')}|`;
  const body = rows.map(([label, get]) => `| ${label} | ${conditions.map((c) => get(summary.conditions[c])).join(' | ')} |`);
  return [head, ...body].join('\n');
}

function pairedLine(label, p, fmt) {
  if (!p || p.n === 0) return `- ${label}: ${NO_DATA}`;
  return `- ${label}: mean difference (ozne - baseline) ${fmt(p.meanDifference)} over ${p.n} case(s); ozne better in ${p.better}, tied in ${p.tied}, worse in ${p.worse}.`;
}

/** Markdown report. `manifest` carries run metadata; everything shown comes from the data or the manifest. */
export function renderReport({ summary, manifest, cases }) {
  const conditions = Object.keys(summary.conditions);
  const lines = [];
  lines.push(`# Benchmark report: ${manifest.runId}`, '');
  lines.push('| | |', '|---|---|');
  lines.push(`| Created | ${manifest.createdAt} |`);
  lines.push(`| Models reported by the CLI | ${manifest.modelsSeen?.join(', ') || NO_DATA} (requested: ${manifest.requestedModel ?? 'CLI default'}) |`);
  lines.push(`| Claude Code version | ${manifest.claudeCodeVersions?.join(', ') || NO_DATA} |`);
  lines.push(`| Skill content fingerprint | ${manifest.skillFingerprint} (git ${manifest.git?.commit ?? 'unknown'}${manifest.git?.dirtyRuntimeFiles ? ', uncommitted changes in runtime files' : ''}) |`);
  lines.push(`| Runs per case | ${manifest.runsPerCase} |`);
  lines.push(`| Cases | ${cases.length} (${cases.filter((c) => c.suite === 'robustness').length} robustness) |`);
  lines.push(`| Isolation | ${manifest.isolation?.level ?? NO_DATA}${manifest.isolation?.notes?.length ? `: ${manifest.isolation.notes.join(' ')}` : ''} |`);
  lines.push(`| Judge | ${manifest.judge?.models?.length ? manifest.judge.models.join(', ') : 'not run'} |`, '');

  const incomplete = conditions.filter((c) => summary.conditions[c].runs.completed === 0);
  if (incomplete.length) {
    lines.push(`> **No completed runs for: ${incomplete.join(', ')}.** Nothing is reported for those conditions; runs that were not executed are not counted as passed.`, '');
  }

  lines.push('## Runs', '');
  lines.push(table([
    ['Planned', (s) => int(s.runs.planned)],
    ['Completed', (s) => int(s.runs.completed)],
    ['Errors', (s) => int(s.runs.error)],
    ['Excluded (isolation not verified or violated)', (s) => int(s.runs.contaminated)],
    ['Not run', (s) => int(s.runs.notRun)],
    ['Skill loaded by the model', (s) => (s.skillLoadRate === null ? 'n/a' : pct(s.skillLoadRate))],
  ], conditions, summary), '');

  lines.push('## Architectural decision (deterministic)', '');
  lines.push('Read from the answer\'s decision marker and compared with the expected outcomes in `evals/cases.json`. Over-complex and insufficient rates are computed over design cases only.', '');
  lines.push(table([
    ['Correct decision', (s) => pct(s.decision.correctRate)],
    ['Over-complex recommendation', (s) => pct(s.decision.overComplexRate)],
    ['Insufficient recommendation', (s) => pct(s.decision.insufficientRate)],
    ['No valid decision marker', (s) => pct(s.decision.noDecisionRate)],
    ['Legacy keyword checks passed (coarse)', (s) => pct(s.legacyKeywordPassRate)],
  ], conditions, summary), '');

  for (const source of ['llm', 'human']) {
    if (!summary.sources.includes(source)) continue;
    const q = (s) => s.qualityBySource[source];
    lines.push(`## Answer quality (${source === 'llm' ? 'LLM judge' : 'human raters'}, rubric 0-4)`, '');
    lines.push(table([
      ['Runs graded', (s) => int(q(s).judgedRuns)],
      ['Grading failures (excluded, not passed)', (s) => int(q(s).judgeErrors)],
      ['Rubric mean (per run)', (s) => num(q(s).rubricMean.mean)],
      ['Rubric median', (s) => num(q(s).rubricMean.median)],
      ['Rubric standard deviation', (s) => num(q(s).rubricMean.stdev)],
      ['Requirement coverage', (s) => pct(q(s).requirementCoverage)],
      ['Security and isolation (mean score)', (s) => num(q(s).security)],
      ['Observability and evaluation (mean score)', (s) => num(q(s).evaluation)],
      ['Runs with a disqualifying error', (s) => pct(q(s).disqualifierRate)],
      [`Quality pass rate (mean >= ${summary.thresholds.qualityPassRubricMean}, no disqualifier)`, (s) => pct(q(s).qualityPassRate)],
    ], conditions, summary), '');
  }

  lines.push('## Consistency across runs', '');
  lines.push(table([
    ['Cases with more than one run', (s) => int(s.consistency.casesWithMultipleRuns)],
    ['Mean agreement on the decision (1 = all runs agree)', (s) => num(s.consistency.meanLevelAgreement)],
    ['Mean standard deviation of rubric score across runs', (s) => num(s.consistency.meanRubricStdevAcrossRuns)],
  ], conditions, summary), '');

  lines.push('## Latency and cost', '');
  lines.push('Values are those reported by the Claude Code CLI for completed runs; no prices are assumed. Cost is the CLI-reported figure and may not match your invoice.', '');
  lines.push(table([
    ['Duration, median', (s) => sec(s.cost.durationMs.median)],
    ['Duration, mean', (s) => sec(s.cost.durationMs.mean)],
    ['Output tokens, mean', (s) => int(s.cost.outputTokens.mean)],
    ['Input tokens (uncached), mean', (s) => int(s.cost.inputTokens.mean)],
    ['Cache-read input tokens, mean', (s) => int(s.cost.cacheReadInputTokens.mean)],
    ['Cache-creation input tokens, mean', (s) => int(s.cost.cacheCreationInputTokens.mean)],
    ['Cost per run, mean (CLI-reported)', (s) => usd(s.cost.costUsd.mean)],
    ['Cost, total (CLI-reported)', (s) => usd(s.cost.totalCostUsd)],
  ], conditions, summary), '');

  if (summary.paired?.cases !== undefined) {
    lines.push('## Paired comparison by case', '');
    lines.push(`Cases with completed runs in both conditions: ${summary.paired.cases}.`);
    lines.push(pairedLine('Correct-decision rate', summary.paired.decisionCorrectRate, (v) => `${(v * 100).toFixed(0)} percentage points`));
    lines.push(pairedLine('Rubric mean', summary.paired.rubricMean, (v) => v.toFixed(2)), '');
  }

  lines.push('## Per case', '');
  for (const c of cases) {
    const cells = conditions.map((cond) => {
      const p = summary.conditions[cond].perCase[c.id];
      if (!p) return NO_DATA;
      const rubric = p.rubricMean === null ? '' : `, rubric ${num(p.rubricMean)}${p.rubricStdev === null ? '' : ` (sd ${num(p.rubricStdev)})`}`;
      return `${p.decisions.map((d) => d ?? '-').join(' / ')}${rubric}`;
    });
    const expected = (c.mode === 'review' ? c.expected_verdicts : c.expected_levels).join(' or ');
    lines.push(`- \`${c.id}\` (expects ${expected}): ${conditions.map((cond, i) => `${cond}: ${cells[i]}`).join('; ')}`);
  }
  lines.push('');

  lines.push('## How to read this report', '');
  lines.push(
    `- Each case ran ${manifest.runsPerCase} time(s) per condition. With so few runs per case, differences are indicative, not statistically established; no significance test is applied.`,
    '- The only difference between conditions is whether the `ozne-agents-ai` skill was available. Isolation is checked from each session\'s init event; runs that fail the check are excluded and counted above.',
    '- The decision metrics are deterministic. The quality metrics exist only when a judge or human grading was run, and they depend on that judge or rater.',
    '- The judge sees the scenario and the answer text only, never the condition. Answers can still carry stylistic traces of the skill, so blinding is not guaranteed.',
    '- Cases and expected outcomes are written by this project\'s maintainers; results measure agreement with them, which is not the same as real-world correctness.',
    '',
  );
  return lines.join('\n');
}
