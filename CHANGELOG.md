# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
