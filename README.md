# OZNE Agents AI — AI Agents Architect

Production-oriented AI agent architecture, from a skill for [Claude Code](https://claude.com/claude-code). It helps developers and AI engineers design, review and evaluate AI agents and multi-agent systems, starting from one rule: **start with the simplest architecture that works.**

The skill's identifier is `ozne-agents-ai`; its product title is AI Agents Architect. The current release is 0.3.0 (see [CHANGELOG.md](CHANGELOG.md)).

## Project Overview

AI Agents Architect turns a business requirement or a technical problem into architecture recommendations backed by explicit requirements, security controls, evaluation criteria and operational readiness checks. It also reviews an existing agent design and reports findings by severity.

It produces recommendations. It does not make a system production-ready: that depends on implementation, testing, the target environment, security review and real operation.

## Why OZNE Exists

Teams often reach for an agent, or several agents, before checking whether a script, a workflow or one model call would do. Each step up adds cost, latency, failure modes and attack surface. OZNE encodes the engineering judgment to decide, and to explain the decision, so that complexity is added only when a requirement demands it. [references/architecture-selection.md](references/architecture-selection.md) holds the reasoning and its sources.

## Core Principle

> Start with the simplest architecture that works.

Move up only when a concrete requirement cannot be met at the current level, and write down which requirement that was and what evidence would justify moving again.

## Architecture Decision Ladder

| Rung | Architecture | Choose it when |
|---|---|---|
| 1 | Deterministic automation | Every step and decision can be written as rules. |
| 2 | Single LLM call | One transformation (classify, extract, summarize) with validated output. |
| 3 | Hybrid workflow | The process is fixed, but some steps need language understanding. |
| 4 | Single agent with tools | The path is not known in advance and one context and permission scope suffice. |
| 5 | Multi-agent system | Sub-tasks emerge at runtime and need separate context, permissions or models, and a simpler rung demonstrably fails. |

## Three Practical Demonstrations

Three worked scenarios, each with requirements, the decision and its justification, a Mermaid diagram, components, risks and evaluation criteria. They are meant to differ: the first rejects an agent, the second shows an agent adding value, the third justifies several.

| Demo | Scenario | Decision | Why |
|---|---|---|---|
| [1. Do not build an agent](examples/demo-1-csv-pipeline-no-agent.md) | Daily CSV files are validated and loaded into a database. | Deterministic automation, no model in the main flow. | Rules are explicit, results must be exact and repeatable, and a model adds cost and an injection path for nothing. |
| [2. A single agent](examples/demo-2-docs-assistant-single-agent.md) | An internal assistant answers questions about company documentation and hands off to a human. | One agent with read-only tools. | The number of steps and the stop and escalate decisions depend on what retrieval returns; access control, citations and handoff rules are enforced in code. |
| [3. A multi-agent system](examples/demo-3-investigation-supervisor-worker.md) | Procurement-fraud investigations with runtime-discovered sub-tasks. | Supervisor-worker with a verifier. | A single-agent pilot ran out of context, the work parallelizes, and internal data, untrusted web content and outbound reach must not share one agent. |

More worked examples are in [examples/](examples/).

## Key Capabilities

- Choosing between deterministic automation, hybrid workflows, single agents and multi-agent systems.
- Agent execution loops, lifecycle, state management and human-in-the-loop patterns.
- Multi-agent topologies, communication contracts, delegation and execution limits.
- Memory, retrieval-augmented generation (RAG) and context engineering.
- Tool design and integrations with APIs, databases, MCP servers and knowledge sources.
- Security: prompt injection, tool authorization, least privilege, credentials and human oversight.
- Evaluation, benchmarking, and cost and latency optimization.
- Agent protocols (MCP, A2A), browser and computer-use agents, and voice agents.
- Deployment topologies and operational readiness checks.
- Review Mode: structured audits of existing agent architectures.

## Quick Start

Requires [Claude Code](https://claude.com/claude-code) and Node.js 22 or later.

```bash
git clone https://github.com/EnzoSaretti/ozne-agents-ai.git
cd ozne-agents-ai
node scripts/install.mjs
```

Start a new Claude Code session and ask, for example: *"Design an agent architecture for triaging our support tickets."* Claude loads the skill on its own when the request matches. See [examples/](examples/) for worked answers.

## Installation

The skill follows the Agent Skills format: a folder containing a `SKILL.md` file with `name` and `description` frontmatter. The folder must be named `ozne-agents-ai` to match the `name` field.

Claude Code looks for skills in:

- Personal (all projects): `~/.claude/skills/ozne-agents-ai/`
- Project (one repository): `.claude/skills/ozne-agents-ai/`

### With the install script (recommended)

Works on macOS, Linux and Windows:

```bash
git clone https://github.com/EnzoSaretti/ozne-agents-ai.git ozne-agents-ai-src
cd ozne-agents-ai-src
node scripts/install.mjs
```

The script copies only the runtime files to `~/.claude/skills/ozne-agents-ai`. Options:

| Option | Effect |
|---|---|
| `--target <dir>` | Install somewhere else, for example `.claude/skills/ozne-agents-ai` inside a project. The folder must be named `ozne-agents-ai`. |
| `--check` | Compare the installed copy with the repository; exits with code 1 and lists differences if they drift. |
| `--dry-run` | Show what would change without writing anything. |
| `--prune` | Also delete installed files that no longer exist in the repository. Without it, such files are listed but kept. |

To update, run `git pull` and the script again, then start a new Claude Code session.

### Manually

**macOS / Linux**

```bash
git clone https://github.com/EnzoSaretti/ozne-agents-ai.git ozne-agents-ai-src
mkdir -p ~/.claude/skills/ozne-agents-ai
cp -r ozne-agents-ai-src/{SKILL.md,LICENSE,references,templates,examples} ~/.claude/skills/ozne-agents-ai/
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/EnzoSaretti/ozne-agents-ai.git ozne-agents-ai-src
$dest = "$HOME\.claude\skills\ozne-agents-ai"
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item -Recurse -Force ozne-agents-ai-src\SKILL.md, ozne-agents-ai-src\LICENSE, ozne-agents-ai-src\references, ozne-agents-ai-src\templates, ozne-agents-ai-src\examples $dest
```

To update manually, pull the repository and run the copy step again, then start a new Claude Code session. Claude uses the skill when a request matches its description, or when you ask for it by name.

Example prompts:

- "Design an agent architecture for triaging our support tickets."
- "We want five agents for our onboarding process. Is that the right architecture?"
- "Write an evaluation plan for our RAG assistant."
- "Review this agent design for security issues."

New designs follow [templates/architecture-spec.md](templates/architecture-spec.md); reviews follow [templates/architecture-review.md](templates/architecture-review.md).

## Review Mode

Ask the skill to review, audit or critique an existing design and it switches to Review Mode: it reconstructs the architecture, tests whether each agent is justified against the ladder, checks each area against the references, and reports findings with a severity, the evidence behind each and a concrete change, ending in a verdict (`sound`, `sound-with-changes` or `needs-redesign`). It separates verified findings from assumptions and does not change the reviewed system unless asked. The method is in [SKILL.md](SKILL.md) and the report format in [templates/architecture-review.md](templates/architecture-review.md).

## Evaluation and Benchmarking

Three layers, from free to costly:

| Layer | What it checks | Needs Claude? | Command |
|---|---|---|---|
| Structural tests | Frontmatter, links, template sections, installer, grader, benchmark and link-checker logic | No | `node --test` |
| Behaviour evals | Whether the skill is used and reaches the expected decision, on 20 cases | Yes (`claude -p`) | `node scripts/run-evals.mjs` |
| Benchmark | Whether answers are better **with** the skill than **without** it, over repeated runs, with rubric grading | Yes | `npm run benchmark` |

```bash
node --test                              # structural tests, no Claude, no network
npm run benchmark:doctor                 # check prerequisites without calling anything
npm run benchmark:dry-run                # show the plan and the number of calls
npm run benchmark -- --case deterministic-archival-job --runs 1   # small first run
npm run benchmark                        # every case, both conditions, 3 runs each
npm run benchmark:report                 # rebuild the comparative report from saved results
```

Requirements: Node.js 22+, Claude Code installed and signed in. A real benchmark consumes your Claude usage; the default (20 cases, 2 conditions, 3 runs) is 120 model runs, so start small. Nothing in this repository is a benchmark result, and no result is invented: if a prerequisite is missing the command says so and writes nothing.

The benchmark compares a baseline (no skill) with the skill, in isolated temporary folders, with the same model, prompt and settings, and grades quality with a 0 to 4 rubric by an optional LLM judge or by blind human raters. It reports decision correctness, over- and under-engineering, requirement coverage, security and evaluation quality, consistency across runs, cost and latency. Details, limits and how to read the report: [docs/benchmark.md](docs/benchmark.md). The rubric is [benchmark/rubric.json](benchmark/rubric.json).

Behaviour evals call `claude -p` once per case, in an empty folder with only the `Skill` and `Read` tools. Use `--dry-run` to preview, `--case <id>` for one case and `--grade <results-dir>` to re-grade saved outputs. The checks are a coarse signal; read the saved answers in `evals/results/` before drawing conclusions.

## Supported Technologies

The skill compares options against each project's requirements rather than favoring one. Content covers, among others, Anthropic Claude, OpenAI and Google Gemini models; LangGraph, CrewAI, LlamaIndex, Microsoft Agent Framework and AutoGen (archived, with its successor noted); the Model Context Protocol (MCP) and A2A; durable workflow engines; and serverless, worker and streaming topologies. Being covered in the recommendations does not mean a technology is right for a given project.

## Provider Neutrality vs Runtime Compatibility

These are different claims.

- **Content neutrality.** The architectural knowledge, decision criteria and recommendations are written to avoid favoring Claude, OpenAI, Gemini or any one framework. Technology choices are framed as trade-offs against requirements.
- **Runtime and integration.** The skill itself is a Claude Code skill. It runs where Claude Code loads skills, and it is installed with the mechanism described above. It is not tested with other coding agents, and this repository makes no claim that it works in them.

LangGraph, CrewAI, LlamaIndex, AutoGen and Microsoft Agent Framework appear as options the skill can recommend for the systems you build. That does not mean the skill runs inside them.

## Security Considerations

- The skill is Markdown guidance; it executes nothing. The Node.js scripts use no dependencies and only built-in modules.
- `scripts/install.mjs` writes only inside the target skills folder and refuses a target not named `ozne-agents-ai`.
- `scripts/run-evals.mjs` and `scripts/benchmark.mjs` start `claude -p` in temporary folders with a restricted tool set (no shell, file-editing, web or MCP tools for subject runs), and delete the folders afterwards.
- `scripts/check-links.mjs` requests only `https` URLs taken from the Sources sections, refuses private and local addresses, never downloads response bodies and never edits files.
- Benchmark results can contain model answers and are git-ignored; do not commit them if your scenarios are confidential.
- Architectures the skill recommends still need your own security review. Report vulnerabilities in this project privately; see [SECURITY.md](SECURITY.md).

## Project Structure

```text
ozne-agents-ai/
├── SKILL.md          # Skill entry point: identity, principles, workflow, review mode, output standards
├── references/       # Specialized knowledge with dated sources, loaded on demand
├── templates/        # Architecture, agent, evaluation and review templates
├── examples/         # Worked scenarios, including the three demonstrations
├── benchmark/        # Rubric, judge prompt and defaults for the benchmark; results are git-ignored
├── evals/            # Behaviour and benchmark cases (cases.json)
├── scripts/          # install, evals, benchmark, source and link checks (and lib/)
├── tests/            # Structural, installer, grader, benchmark and link-checker tests
├── docs/             # Benchmark and source-maintenance guides
├── .github/          # CI workflows: tests, and a separate link check
├── package.json      # npm scripts only; no dependencies
├── CLAUDE.md         # Instructions for contributors working with Claude Code
├── CONTRIBUTING.md, SECURITY.md, CODE_OF_CONDUCT.md, CHANGELOG.md, LICENSE
```

Only `SKILL.md`, `references/`, `templates/`, `examples/` and `LICENSE` are installed.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the content guidelines, development setup and pull request checklist. Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md). Run `node --test` before opening a pull request.

## Sources and Maintenance

Every reference ends with a dated `## Sources` section. Two commands keep them healthy:

```bash
npm run check:sources    # offline: structure, dates, https, duplicates
npm run check:links      # network: finds broken (404/410) and moved links; never edits files
```

`check:links` treats 403, 429, timeouts and server errors as inconclusive, not broken. CI runs it as a separate, non-blocking job. How to read results and update a source: [docs/sources-maintenance.md](docs/sources-maintenance.md).

## License

[MIT](LICENSE)
