# OZNE Agents AI — AI Agents Architect

An open-source skill that helps developers and AI engineers design, build, evaluate, review and optimize AI agents and multi-agent systems.

AI Agents Architect turns business requirements and technical problems into architectures that are reliable, secure, maintainable and ready for production. It starts from the simplest option that works and recommends agents, or several agents, only when the requirements justify them. It can also review an existing agent design and report findings by severity.

The skill's identifier is `ozne-agents-ai`; its product title is AI Agents Architect.

## Quick Start

Requires [Claude Code](https://claude.com/claude-code) and Node.js.

```bash
git clone https://github.com/EnzoSaretti/ozne-agents-ai.git
cd ozne-agents-ai
node scripts/install.mjs
```

Start a new Claude Code session and ask, for example: *"Design an agent architecture for triaging our support tickets."* Claude loads the skill on its own when the request matches. See [Installation](#installation) for other options and [examples/](examples/) for worked answers.

## What It Covers

- Choosing between deterministic automation, hybrid workflows, single agents and multi-agent systems.
- Agent execution loops, lifecycle, decision strategies, state management and human-in-the-loop patterns.
- Multi-agent topologies, communication contracts, delegation and execution limits.
- Memory, retrieval-augmented generation (RAG) and context engineering.
- Tool design and integrations with APIs, databases, MCP servers and knowledge sources.
- Security: prompt injection, tool authorization, least privilege, credentials and human oversight.
- Evaluation, benchmarking and cost and latency optimization.
- Agent protocols (MCP, A2A), browser and computer-use agents, and voice agents.
- Deployment topologies (serverless, workers, durable workflows, streaming) and production readiness.
- Review Mode: structured audits of existing agent architectures.

It is provider- and framework-neutral: it compares options such as Anthropic Claude, OpenAI, Google Gemini, LangGraph, CrewAI, LlamaIndex, Microsoft Agent Framework and AutoGen against each project's requirements.

## Repository Structure

```text
ozne-agents-ai/
├── SKILL.md          # Skill entry point: identity, principles, workflow, review mode, output standards
├── references/       # Specialized knowledge, loaded on demand
├── templates/        # Architecture, agent, evaluation and review templates
├── examples/         # Worked scenarios, from a hybrid workflow to a hierarchical multi-agent system
├── tests/            # Structural, installer and eval-grader tests
├── evals/            # Behaviour eval cases (cases.json); local results are git-ignored
├── scripts/          # install.mjs (install and sync check), run-evals.mjs (behaviour evals)
├── .github/          # CI workflow running the tests
├── CLAUDE.md         # Instructions for contributors working with Claude Code
├── CONTRIBUTING.md, SECURITY.md, CODE_OF_CONDUCT.md
├── CHANGELOG.md
└── LICENSE
```

Only `SKILL.md`, `references/`, `templates/`, `examples/` and `LICENSE` are needed at runtime.

## Installation

The skill follows the Agent Skills format: a folder containing a `SKILL.md` file with `name` and `description` frontmatter. The folder must be named `ozne-agents-ai` to match the `name` field.

Claude Code looks for skills in:

- Personal (all projects): `~/.claude/skills/ozne-agents-ai/`
- Project (one repository): `.claude/skills/ozne-agents-ai/`

### With the install script (recommended)

Requires Node.js and works on macOS, Linux and Windows:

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

To update manually, pull the repository and run the copy step again, then start a new Claude Code session.

Claude uses the skill when a request matches its description, or when you ask for it by name.

## Usage

Example prompts:

- "Design an agent architecture for triaging our support tickets."
- "We want five agents for our onboarding process. Is that the right architecture?"
- "Write an evaluation plan for our RAG assistant."
- "Review this agent design for security issues."

For new designs, the skill produces a document following [templates/architecture-spec.md](templates/architecture-spec.md). For reviews, it follows [templates/architecture-review.md](templates/architecture-review.md).

## Running the Tests

The tests check the skill's structure (frontmatter, name, required files, internal links, template sections, documentation consistency), the install script and the eval grader. They use only Node.js built-in modules and never call Claude.

```bash
node --test
```

Run it from the repository root; Node discovers `tests/*.test.mjs` automatically. The CI workflow in `.github/workflows/test.yml` runs the same command on Ubuntu and Windows with Node.js 22, 24 and 26.

## Behaviour Evals

The structural tests cannot tell whether the skill gives good advice. `evals/cases.json` holds prompts with the expected outcome: the architecture level (deterministic, single call, hybrid workflow, single agent or multi-agent) or, for reviews, the verdict, plus content that must or must not appear. The prompts never name the skill, so the evals also check that Claude picks it up.

```bash
node scripts/install.mjs                      # evals use the installed skill
node scripts/run-evals.mjs --dry-run          # preview; calls nothing
node scripts/run-evals.mjs                    # run all cases
node scripts/run-evals.mjs --case rag-hr-assistant
node scripts/run-evals.mjs --grade evals/results/<run>   # re-grade saved outputs
```

Notes:

- Running the evals calls `claude -p` once per case and consumes your Claude usage.
- Each case runs in an empty temporary folder with only the `Skill` and `Read` tools allowed; shell, file editing and web tools are disabled, and MCP servers from your environment are not loaded.
- Your personal Claude Code settings, global `CLAUDE.md` and other installed skills still apply (skills cannot be disabled selectively), so results can differ between machines.
- A full run of the current cases cost about $8 in reported usage on the author's machine (December 2026); cost depends on model and settings.
- To read the decision reliably, the prompt asks Claude to end with an `ARCHITECTURE_LEVEL:` or `REVIEW_VERDICT:` line. Pattern checks are a coarse signal; read the saved answers in `evals/results/` before drawing conclusions.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the content guidelines, development setup and pull request checklist. Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Do not report vulnerabilities in public issues. See [SECURITY.md](SECURITY.md) for how to report them privately.

## Versioning

Releases follow [Semantic Versioning](https://semver.org/); see [CHANGELOG.md](CHANGELOG.md). The current release is 0.2.1.

## License

[MIT](LICENSE)
