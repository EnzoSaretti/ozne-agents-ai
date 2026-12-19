# Benchmark: With and Without the Skill

How to measure whether `ozne-agents-ai` improves architectural decisions compared with the same model without it. Everything here runs locally with Node.js and the Claude Code CLI. The repository ships no results: you generate your own.

## What It Measures

For each case in [evals/cases.json](../evals/cases.json), the benchmark asks the same question in two **conditions**:

- **baseline**: Claude Code without the skill.
- **ozne**: Claude Code with the skill available.

Each case runs several times per condition (default 3). It reports:

| Metric | How it is computed | Needs a judge? |
|---|---|---|
| Correct architectural decision | The decision marker in the answer is one of the case's expected levels or verdicts | No |
| Over-complex recommendation | A design answer chose a more complex level than any expected one | No |
| Insufficient recommendation | A design answer chose a simpler level than any expected one (for reviews: a more lenient verdict) | No |
| Requirement coverage | Share of the case's key requirements judged `covered` (partial counts half) | Yes |
| Security and isolation quality | Mean rubric score for that criterion | Yes |
| Evaluation quality | Mean rubric score for observability and evaluation | Yes |
| Rubric mean, quality pass rate | Mean of the ten criteria; pass = mean at or above the threshold and no disqualifying error | Yes |
| Consistency across runs | Agreement on the decision, and the standard deviation of the rubric score per case | Partly |
| Cost and latency | Duration, tokens and cost as reported by the CLI | No |

The decision metrics are deterministic. They measure whether the answer reached the decision the case author expected, which is a statement about agreement with the cases, not about real-world correctness. The quality metrics need a judge or human raters.

## Prerequisites

- Node.js 22 or later.
- Claude Code installed and signed in. Check with `npm run benchmark:doctor`.
- Usage budget. Each subject run is one `claude -p` call; each judged run adds a judge call. The default is 20 cases x 2 conditions x 3 runs = 120 subject runs. Cost is not estimated by the tool; begin with `--runs 1` and one or two cases.

If a prerequisite is missing, `run` and `judge` print what is missing, exit with code 3 and write nothing. A run that was not executed never appears as passed: the report counts it as "not run".

## Running It

```bash
npm run benchmark:doctor                  # prerequisites and isolation notes; calls nothing
npm run benchmark:dry-run                 # the plan: cases, runs, command line; calls nothing

npm run benchmark -- --case deterministic-archival-job --runs 1 --run-id smoke
npm run benchmark                         # both conditions, every case, 3 runs
npm run benchmark:baseline -- --run-id r1 # only the baseline
npm run benchmark:ozne -- --run-id r1     # add the skill condition to the same results folder later
npm run benchmark -- --suite robustness   # only the eight robustness cases
npm run benchmark -- --model <model> --runs 5 --concurrency 2
npm run benchmark:report                  # rebuild the report from saved results (latest, or --run-id)
```

Options (`node scripts/benchmark.mjs --help` lists them all): `--condition`, `--case`, `--suite`, `--runs`, `--model`, `--run-id`, `--concurrency`, `--max-budget-usd`, `--judge`, `--judge-model`, `--results-dir`, `--claude-command` (path to the `claude` executable, if it is not on your PATH). Re-running with the same `--run-id` skips runs that already completed, so an interrupted run can resume and a second condition can be added later. Defaults live in [benchmark/config.json](../benchmark/config.json).

## Isolation: What Keeps the Conditions Apart

- Both conditions use **the same command line** (`--setting-sources project`, tools limited to `Skill` and `Read`, no MCP servers, no saved session), the same model option, the same prompt and the same timeout.
- Each run starts in a **new temporary folder** that is deleted afterwards; no conversation context carries over.
- The only difference: in the `ozne` condition the folder contains `.claude/skills/ozne-agents-ai`, installed by the same code as `scripts/install.mjs`. The baseline folder has no skill.
- `--setting-sources project` leaves out your personal skills, plugins and settings, so both conditions see only Claude Code's built-in skills, plus the project skill in the `ozne` condition.
- **Verified on every run.** The session's init event lists the skills it had. A baseline run that lists the skill, an `ozne` run that does not, or a session that does not report its skills is marked `contaminated`, excluded from every metric and counted in the report.
- The skill is *available*, not forced. Whether the model actually loads it is recorded as the **skill load rate**; runs where it did not are still analyzed as the `ozne` condition.

Known limits: a personal `CLAUDE.md` or environment configuration may still reach both conditions. The tool records this as `isolation: partial` with the reason, and it affects both conditions equally. `--bare` mode would isolate more, but it requires API-key authentication, so it is not used. The CLI's default model can change between runs; the model each session reports is recorded and shown in the report.

Platforms: the scripts use only Node.js built-ins and no shell, and the tests run on Ubuntu and Windows in CI. The real `claude` runs were exercised on Linux only. On Windows, Node cannot start a `.cmd` shim without a shell, so if `claude` is installed that way pass the path to the executable with `--claude-command`.

## What Is Recorded

In `benchmark/results/<run-id>/` (git-ignored):

| File | Contents |
|---|---|
| `manifest.json` | Run id, date, cases, runs per case, seed, conditions, skill content fingerprint, git commit, isolation level |
| `runs/<case>__<condition>__r<n>.json` | Status, timestamps, model and CLI version reported by the session, skills available, whether the skill was loaded, duration, tokens, cost, decision and its classification, errors |
| `raw/*.jsonl`, `answers/*.md` | The raw stream and the final answer of each run |
| `judgments/*.json` | Judge or human gradings, judge model and version, attempts, errors |
| `summary.json`, `report.md` | Aggregates and the comparative report |

Fields the CLI did not report are `null` and shown as "no data". The tool contains no price table: cost is the CLI-reported figure and may not match your invoice.

## Rubric Grading

[benchmark/rubric.json](../benchmark/rubric.json) defines ten criteria, each scored 0 to 4 with observable anchors: fit to requirements, simplicity, choice of level, failure and recovery, security and isolation, state and context, observability and evaluation, operational feasibility and cost, justification of decisions, and completeness of the specification. Scale: 0 absent or incorrect, 1 very insufficient, 2 partially adequate, 3 adequate, 4 excellent and technically justified. Each case also lists its key requirements and its disqualifying errors in the `benchmark` block of [evals/cases.json](../evals/cases.json).

### LLM judge (optional)

```bash
npm run benchmark -- --judge                       # grade right after the runs
npm run benchmark:judge -- --run-id r1 --judge-model <model>   # or later, on saved answers
```

- The judge sees the scenario, the rubric and the answer text only. No condition label, tool calls or decision marker. It is told to treat the answer as untrusted and not to count technical vocabulary as quality.
- It must return structured output with a justification per criterion. A score of 3 or 4, a "covered" requirement and a triggered disqualifier each need an **exact quote** from the answer, and the tool verifies the quote is really there. A grading that fails validation is retried once with the errors listed; if it fails again it is recorded as `judge_error`, excluded and counted, never passed. Scores are never repaired.
- The judge model and CLI version are recorded. Prefer a judge from a different model family than the one being evaluated to limit self-preference, and calibrate it against human ratings on a sample.
- Limits: the judge is a model and can be wrong. Stylistic traces of the skill (for example its template headings) can still hint at the condition, so blinding is reduced, not guaranteed. The judge call is made per answer, so there is no position bias between answers.

### Human rating (no external service)

```bash
npm run benchmark:human:export -- --run-id r1
# give raters human/items/, human/RUBRIC.md and human/scores.csv; keep human/key.json private
npm run benchmark:human:import -- --run-id r1 --file scores.csv --rater alice
```

The pack is shuffled, label-free and has no decision markers. Raters fill whole numbers 0 to 4 (or `NA`) per criterion and list any disqualifier ids. Rows with invalid scores are rejected whole and reported. Human ratings appear in the report next to the judge's. One rater's file per results folder: to compare raters, import into separate copies.

## Reading the Report

- Check the header first: models, CLI version, isolation level, skill fingerprint, runs per case.
- Check the run counts: completed, errors, excluded (contaminated), not run. Large exclusions limit what you can conclude.
- With 3 runs per case, differences between conditions are indicative. The report applies no significance test and shows paired differences by case instead. Run more cases or more runs before drawing strong conclusions.
- A high decision-correct rate with a low rubric score (or the reverse) is informative: the answer may have reached the right level for weak reasons, or the reverse.
- Read some answers in `answers/` before trusting any aggregate.

## Robustness Cases

Eight scenarios (suite `robustness`) test behavior under pressure: contradictory requirements, insufficient budget, an unavailable tool, partial failure in a multi-agent system, abandoning an earlier recommendation, growing from a simple to a more complex architecture, a technology recommended without justification, and a polished design with unsafe controls. The last two, and the partial-failure case, are review cases. Run them with `--suite robustness`.

## Adding or Changing Cases

Edit [evals/cases.json](../evals/cases.json). Prompts must not name the skill or the condition. Give each case 3 or more `key_requirements` taken from the problem itself (not lists of buzzwords) and at least one `disqualifier`. The tests check the structure. See [CONTRIBUTING.md](../CONTRIBUTING.md).
