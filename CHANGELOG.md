# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- Sources: five Anthropic articles (eight citations in the references) moved permanently from `/engineering/` to `/research/`; the links now point to the new addresses. Found by `npm run check:links`. The "Last verified" dates are unchanged because not every source in those files was rechecked.

## [0.3.0] - 2026-12-19

Prepared locally; not tagged or published.

### Added

- Baseline-versus-skill benchmark (`scripts/benchmark.mjs`, `benchmark/`, `docs/benchmark.md`): the same cases run without the skill (baseline) and with it (ozne) through `claude -p`, each in a fresh temporary folder with identical arguments, prompt, model option and limits. The skill is the only difference; isolation is checked on every run from the session's init event, and runs that fail the check are excluded and counted. Records the model and CLI version the session reports, duration, tokens and CLI-reported cost; fields that are not reported stay empty. A missing prerequisite (the `claude` command or sign-in) stops the run with exit code 3 and writes nothing; runs that were not executed are reported as "not run", never as passed. Includes `doctor`, `--dry-run`, resume and later addition of a condition with the same `--run-id`, and `--concurrency`.
- Multiple runs per case (default 3, `--runs`), with a run id per execution and statistics per condition and per case: mean, median, sample standard deviation, rates, agreement on the decision, and paired differences by case. No significance test is applied.
- Comparative report (`report.md`, `summary.json`): correct-decision rate, over-complex and insufficient recommendation rates, requirement coverage, security and evaluation quality, consistency across runs, cost and latency, and the limits of interpretation.
- Rubric (`benchmark/rubric.json`): ten criteria scored 0 to 4 with observable anchors, plus scoring rules that say naming a term is not evidence of quality.
- Optional LLM judge (`benchmark:judge`, `--judge`): structured output through `--json-schema`; blind to the condition and the decision marker; every high score, "covered" requirement and triggered disqualifier needs an exact quote that the tool verifies in the answer; invalid output is retried once, then recorded as `judge_error` (never passed); the judge model and CLI version are recorded. Not needed for any basic test.
- Blind human rating without external services (`human-export`, `human-import`): shuffled, label-free items, a CSV to fill in, and import into the same results format.
- Eight robustness cases (suite `robustness`): contradictory requirements, insufficient budget, unavailable tool, partial failure in a multi-agent system, abandoning an earlier recommendation, growth from a simple to a more complex architecture, a technology recommended without justification, and a polished design with unsafe controls. All cases now carry a `suite` field and a `benchmark` block with key requirements and disqualifying errors (20 cases in total).
- Three demonstrations in `examples/` and the README: `demo-1-csv-pipeline-no-agent.md` (deterministic automation, no model in the main flow), `demo-2-docs-assistant-single-agent.md` (a single agent with code-enforced access control and handoff) and `demo-3-investigation-supervisor-worker.md` (a justified supervisor-worker system). Each has requirements, decision and justification, a Mermaid diagram, components, risks and evaluation criteria.
- Source verification: `npm run check:sources` (offline structure, date, https and duplicate checks of every Sources section) and `npm run check:links` (HEAD with GET confirmation, timeouts, bounded retries, manual redirects; 404 and 410 are broken, 403, 429, 5xx and timeouts are inconclusive, permanent redirects are reported as moved; refuses non-https and private addresses; never downloads bodies or edits files). Writes a report with source file, URL, status, result and date. Documented in `docs/sources-maintenance.md`.
- `package.json` with npm scripts only (private, no dependencies, Node.js 22 or later).
- `.github/workflows/links.yml`: a separate, non-blocking weekly link check with a job summary and an uploaded report.
- Tests (offline, no Claude): statistics, rubric and judgment validation, benchmark planning, isolation, execution with a fake process, judge retries and failures, aggregation and reports on synthetic data, human rating, the benchmark command line, Sources parsing, and the link checker against a local server. Structural tests for version consistency, documented commands, README structure, qualified positioning language, the demonstrations and CI configuration.

### Changed

- Positioning is more precise: the skill and the README now describe production-oriented recommendations backed by requirements, security controls, evaluation criteria and operational readiness checks, and say that readiness depends on implementation, testing, the environment, security review and real operation. "Production-ready" and "Production-Grade" were removed from SKILL.md, CLAUDE.md and the README, and a test guards against unqualified absolute claims.
- The README separates content neutrality from runtime compatibility: the guidance is written to be provider- and framework-neutral, while the skill itself is a Claude Code skill and is not claimed to work in other coding agents or inside the frameworks it discusses.
- README restructured into overview, rationale, core principle, decision ladder, demonstrations, capabilities, quick start, installation, Review Mode, evaluation and benchmarking, technologies, neutrality, security, structure, contributing, sources and license.
- `scripts/run-evals.mjs`: shared code moved to `scripts/lib/`; command line, output and grading are unchanged. `parseStream` additionally returns the session's init data, usage and duration.
- CI test workflow also checks that the benchmark plan loads and that Sources are well formed; the matrix of Ubuntu and Windows with Node.js 22, 24 and 26 is unchanged.
- CONTRIBUTING.md, SECURITY.md and CLAUDE.md describe the new scripts, directories and commands.

### Notes

- This release includes no benchmark results. Run `npm run benchmark` with your own Claude Code to produce them; see `docs/benchmark.md` for what the comparison can and cannot show.

## [0.2.1] - 2026-12-19

### Added

- Eval `remote-partner-agent-integration`, covering `references/agent-interoperability.md`.

### Changed

- MCP citations in `security.md` and `tools-and-integrations.md` now point to specification version 2026-07-28 (their claims were rechecked against it), and `tools-and-integrations.md` notes that Dynamic Client Registration is deprecated in favor of client ID metadata documents.
- Eval `browser-agent-supplier-portal` accepts "hidden instructions" wording.
- README: Quick Start section and the new topics in "What It Covers".

## [0.2.0] - 2026-12-19

### Added

- `references/agent-interoperability.md`: when a protocol is needed, MCP and A2A compared, design rules for remote agents and security points for both, with sources.
- `references/computer-and-browser-agents.md`: when to use agents that operate a browser or graphical interface, threat model, containment controls, reliability practices and evaluation, with sources.
- `references/voice-agents.md`: pipeline versus speech-to-speech, latency measurement, turn-taking and barge-in, sessions, safety and human handoff, with sources.
- Examples `voice-appointment-agent.md` (single agent on a voice pipeline) and `browser-agent-legacy-portal.md` (contained browser agent with code-enforced approval).
- Evals `voice-clinic-appointments` and `browser-agent-supplier-portal`.

## [0.1.2] - 2026-12-19

### Changed

- Discovery now asks for volume and deadlines, and deployment patterns explain how to size concurrency against a deadline and what to do when it is at risk.
- Eval `pushback-onboarding-agents` also accepts "don't build" and "rejected" as pushback wording.

## [0.1.1] - 2026-12-19

### Added

- A dated "Sources" section at the end of every reference, citing papers, specifications and official documentation for its factual claims (39 sources, last verified December 2026). A test enforces the section, and CONTRIBUTING.md documents the format.

### Changed

- Technology selection: AutoGen's repository is now archived and no longer maintained, with no security fixes (0.1.0 described it as in maintenance mode); LangGraph and Microsoft Agent Framework descriptions match their current READMEs.
- Claims that could not be sourced were hedged or labeled as the project's recommendations, including tool-count effects on selection accuracy, hybrid retrieval, multi-agent token cost (now attributed to Anthropic's reported measurements), LLM-judge biases (position, verbosity, self-enhancement) and OpenTelemetry's GenAI conventions.
- Deployment patterns name only workflow engines whose determinism rules were checked (Temporal, Azure Durable Functions).

## [0.1.0] - 2026-12-19

First public release.

### Added

- `SKILL.md` for AI Agents Architect (skill name `ozne-agents-ai`): identity, core principles, seven-stage architecture workflow, Review Mode, multi-agent engineering rules, security requirements and output standards.
- `references/`: architecture selection, agent loops and state, multi-agent patterns, memory and context, tools and integrations, technology selection, security, evaluation, deployment patterns and production readiness.
- `templates/`: architecture specification, agent specification, evaluation plan and architecture review.
- `examples/`: hybrid invoice-processing workflow, RAG policy assistant, single-agent customer support assistant, research reports with agent runs orchestrated by code, codebase migration on a durable workflow, and a justified supervisor-worker incident investigation system.
- `tests/`: structural tests for frontmatter, skill name, required files, internal links, template sections and consistency between `CLAUDE.md` and `SKILL.md`.
- `README.md` with installation steps for macOS, Linux and Windows; `LICENSE` (MIT); `.gitignore`; `.gitattributes`; this changelog.
- `CONTRIBUTING.md`, `SECURITY.md` (private reporting through GitHub) and `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1, adopted by reference).
- `scripts/install.mjs`: cross-platform installer with `--check` (sync verification), `--dry-run`, `--prune` and `--target`; refuses targets not named `ozne-agents-ai`.
- `evals/cases.json` and `scripts/run-evals.mjs`: nine behaviour evals run through `claude -p`, graded on skill use, architecture level or review verdict, and required or forbidden content.
- `tests/install.test.mjs` and `tests/evals.test.mjs`: tests for the installer and the eval grader (no calls to Claude).
- `.github/workflows/test.yml`: CI running the tests on Ubuntu and Windows with Node.js 22, 24 and 26.

### Changed during pre-release development

- Skill name changed from `ai-agents-architect` to `ozne-agents-ai` to match the repository and installed folder name.
- `CLAUDE.md` now points to `SKILL.md` for the output structure instead of keeping a separate, diverging list.
- Content fixes from an independent review:
  - Architecture selection: the decision questions stop at the first "yes"; orchestrator-workers added; agent runs orchestrated by code are now rung 3/4, and rung 5 requires model-directed delegation; SKILL.md stage 2 lists the five rungs in ladder order.
  - Security: new threats for data exfiltration through outbound requests and approver deception; egress controls and an "egress" tool trait; risk-based approval with code-enforced policy envelopes; output safety; MCP-specific controls.
  - Examples: prompt-injection claims in the invoice and policy examples corrected; the research example splits web research from internal notes; the support example's refund rule matches the approval policy.
  - Multi-agent examples redesigned: the research example (renamed `research-report-parallel-agents.md`) and the codebase migration example (renamed `codebase-migration-orchestrated-agents.md`) now use agent runs orchestrated by code, because their sub-tasks are known in advance; a new `incident-investigation-multi-agent.md` shows a justified supervisor-worker system. The price-monitoring eval now expects a hybrid workflow, and a new eval covers a justified multi-agent case.
  - Technology selection notes AutoGen's maintenance mode and adds Microsoft Agent Framework; production readiness adds kill switches, an incident runbook, a per-call cost model and OpenTelemetry GenAI conventions; deployment patterns state the determinism rule for replay-based workflow engines.
- Evals: two required-content patterns widened after the first real run showed false negatives; eval runs now load no MCP servers from the user's environment.
