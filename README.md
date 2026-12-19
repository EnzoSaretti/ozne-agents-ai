# OZNE Agents AI — AI Agents Architect

An open-source skill that helps developers and AI engineers design, build, evaluate, review and optimize AI agents and multi-agent systems.

AI Agents Architect turns business requirements and technical problems into architectures that are reliable, secure, maintainable and ready for production. It starts from the simplest option that works and recommends agents, or several agents, only when the requirements justify them. It can also review an existing agent design and report findings by severity.

The skill's identifier is `ozne-agents-ai`; its product title is AI Agents Architect.

## What It Covers

- Choosing between deterministic automation, hybrid workflows, single agents and multi-agent systems.
- Agent execution loops, lifecycle, decision strategies, state management and human-in-the-loop patterns.
- Multi-agent topologies, communication contracts, delegation and execution limits.
- Memory, retrieval-augmented generation (RAG) and context engineering.
- Tool design and integrations with APIs, databases, MCP servers and knowledge sources.
- Security: prompt injection, tool authorization, least privilege, credentials and human oversight.
- Evaluation, benchmarking and cost and latency optimization.
- Deployment topologies (serverless, workers, durable workflows, streaming) and production readiness.
- Review Mode: structured audits of existing agent architectures.

It is provider- and framework-neutral: it compares options such as Anthropic Claude, OpenAI, Google Gemini, LangGraph, CrewAI, AutoGen and LlamaIndex against each project's requirements.

## Repository Structure

```text
ozne-agents-ai/
├── SKILL.md          # Skill entry point: identity, principles, workflow, review mode, output standards
├── references/       # Specialized knowledge, loaded on demand
├── templates/        # Architecture, agent, evaluation and review templates
├── examples/         # Worked scenarios, from a hybrid workflow to a hierarchical multi-agent system
├── tests/            # Structural tests for the skill
├── CLAUDE.md         # Instructions for contributors working with Claude Code
├── CHANGELOG.md
└── LICENSE
```

Only `SKILL.md`, `references/`, `templates/`, `examples/` and `LICENSE` are needed at runtime.

## Installation

The skill follows the Agent Skills format: a folder containing a `SKILL.md` file with `name` and `description` frontmatter. The folder must be named `ozne-agents-ai` to match the `name` field.

Claude Code looks for skills in:

- Personal (all projects): `~/.claude/skills/ozne-agents-ai/`
- Project (one repository): `.claude/skills/ozne-agents-ai/`

Replace `<repository-url>` below with this repository's URL.

**macOS / Linux**

```bash
git clone <repository-url> ozne-agents-ai-src
mkdir -p ~/.claude/skills/ozne-agents-ai
cp -r ozne-agents-ai-src/{SKILL.md,LICENSE,references,templates,examples} ~/.claude/skills/ozne-agents-ai/
```

**Windows (PowerShell)**

```powershell
git clone <repository-url> ozne-agents-ai-src
$dest = "$HOME\.claude\skills\ozne-agents-ai"
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item -Recurse -Force ozne-agents-ai-src\SKILL.md, ozne-agents-ai-src\LICENSE, ozne-agents-ai-src\references, ozne-agents-ai-src\templates, ozne-agents-ai-src\examples $dest
```

To update, pull the repository and run the copy step again. Start a new Claude Code session afterwards so the updated skill is loaded.

Claude uses the skill when a request matches its description, or when you ask for it by name.

## Usage

Example prompts:

- "Design an agent architecture for triaging our support tickets."
- "We want five agents for our onboarding process. Is that the right architecture?"
- "Write an evaluation plan for our RAG assistant."
- "Review this agent design for security issues."

For new designs, the skill produces a document following [templates/architecture-spec.md](templates/architecture-spec.md). For reviews, it follows [templates/architecture-review.md](templates/architecture-review.md).

## Running the Tests

The tests check the skill's structure: frontmatter, name, required files, internal links, template sections and documentation consistency. They use only Node.js built-in modules (tested on Node.js 24).

```bash
node --test
```

Run it from the repository root; Node discovers `tests/*.test.mjs` automatically.

## Contributing

- `SKILL.md` is the single source of truth for the workflow and output structure; other files link to it instead of restating it.
- Keep `SKILL.md` focused on workflow and essential instructions; put specialized knowledge in `references/`.
- Do not state provider prices, limits or capabilities as fixed facts; direct readers to verify current documentation.
- Run the tests before submitting changes and record notable changes in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
