# OZNE Agents AI

## Project Overview

OZNE Agents AI is an open-source project focused on developing AI agent architecture capabilities through specialized, modular, and reusable skills.

The flagship product is **AI Agents Architect**, an advanced engineering skill designed to help developers design, build, evaluate, and optimize autonomous AI agents and multi-agent systems.

The project aims to establish professional engineering standards for modern agentic systems.

## Core Mission

Transform business requirements and technical problems into reliable, secure, scalable, maintainable, and production-oriented AI agent architectures. Recommendations are backed by explicit requirements, security controls, evaluation criteria and operational readiness checks; whether a system is production-ready depends on implementation, testing, the environment, security review and real operation, so never claim it is.

The project combines three disciplines:

1. Universal Agent Architecture.
2. Production-Oriented Agent Engineering.
3. Autonomous Multi-Agent Systems.

## Development Philosophy

All development must follow these principles:

- Architecture before implementation.
- Simplicity over unnecessary complexity.
- Reliability over unnecessary autonomy.
- Modular and reusable components.
- Technology-agnostic design whenever possible.
- Security by design.
- Measurable performance and quality.
- Production-oriented engineering.
- Clear technical documentation.
- No unsupported technical claims.

Never recommend multi-agent systems when a single agent or deterministic workflow is sufficient.

## Technical Scope

The skill must support the following areas:

### 1. Agent Architecture
- Single-agent systems.
- Agent lifecycle.
- Agent design patterns.
- Decision-making strategies.
- Execution loops.
- State management.

### 2. Multi-Agent Systems
- Supervisor-worker architectures.
- Hierarchical agent structures.
- Agent orchestration.
- Task delegation.
- Inter-agent communication.
- Coordination strategies.

### 3. Advanced Agent Engineering
- Short-term and long-term memory.
- Retrieval-Augmented Generation (RAG).
- Context engineering.
- Tool calling.
- API integrations.
- Database integrations.
- External knowledge sources.

### 4. Production Engineering
- Security and permissions.
- Error handling.
- Observability.
- Logging and monitoring.
- Scalability.
- Deployment.
- Cost optimization.

### 5. Evaluation and Optimization
- Automated testing.
- Agent evaluation.
- Benchmarking.
- Reliability measurement.
- Latency optimization.
- Token and infrastructure cost analysis.

## Project Structure

Maintain the following modular structure. The repository and the installed skill folder are both named `ozne-agents-ai`, matching the `name` field in SKILL.md; a local working copy may sit in a folder with a different name.

```text
ozne-agents-ai/
│
├── CLAUDE.md
├── SKILL.md
├── README.md
├── LICENSE
├── CHANGELOG.md
├── CONTRIBUTING.md
├── SECURITY.md
├── CODE_OF_CONDUCT.md
├── .gitignore
├── .gitattributes
│
├── references/
│
├── templates/
│
├── examples/
│
├── package.json    # npm scripts only; no dependencies
├── tests/          # node --test
├── evals/          # behaviour and benchmark cases (cases.json)
├── benchmark/      # rubric, judge prompt, defaults; results are git-ignored
├── scripts/        # install.mjs, run-evals.mjs, benchmark.mjs, check-sources.mjs, check-links.mjs, lib/
├── docs/           # benchmark and source-maintenance guides
└── .github/        # CI workflows (tests; separate link check)
```

New directories and files may be introduced when technically justified.

After changing runtime files (SKILL.md, LICENSE, references/, templates/, examples/), run `node --test` and, if the skill is installed locally, `node scripts/install.mjs --check`. After changing a reference's Sources section also run `npm run check:sources`. Running `scripts/run-evals.mjs` or `scripts/benchmark.mjs` (without `--dry-run`) calls Claude and consumes usage: do it only when the user asks. `npm run check:links` uses the network and only reports; never edit source URLs automatically.

Keep the architecture modular. Avoid unnecessarily large files and duplicated documentation.

## Engineering Standards

### Code Quality
- Write clean, readable, maintainable code.
- Follow established industry conventions.
- Avoid unnecessary dependencies.
- Prefer well-maintained technologies.
- Explain important architectural decisions.

### Documentation
- Write documentation in English.
- Use consistent terminology.
- Include practical examples.
- Document assumptions and limitations.
- Keep references synchronized with the core skill.

### Architecture
- Separate responsibilities clearly.
- Define explicit component interfaces.
- Consider failure scenarios.
- Evaluate operational costs.
- Document architectural trade-offs.

### Security
- Apply least-privilege principles.
- Never expose API keys or credentials.
- Consider prompt injection attacks.
- Validate external inputs.
- Define human approval requirements for sensitive operations.
- Never execute destructive operations without authorization.

## Skill Development Rules

When creating or modifying AI Agents Architect:

1. Inspect the existing project structure before making changes.
2. Read relevant documentation before implementing new functionality.
3. Avoid duplicating existing capabilities.
4. Keep SKILL.md focused on orchestration and essential instructions.
5. Place specialized technical knowledge in references/.
6. Place reusable specifications in templates/.
7. Place practical implementation scenarios in examples/.
8. Create tests for important behaviors and structural requirements.
9. Validate references and internal links.
10. Review changes before considering a task complete.

## Technology Independence

AI Agents Architect must not be restricted to a single AI provider or framework.

Consider technologies such as:

- Anthropic Claude.
- OpenAI.
- Google Gemini.
- LangGraph.
- CrewAI.
- AutoGen.
- LlamaIndex.
- Model Context Protocol (MCP).
- Other relevant agent frameworks and protocols.

Technology recommendations must consider the actual requirements of each project.

Do not assume that every technology listed is appropriate for every architecture.

## Output Requirements

SKILL.md is the single source of truth for the skill's output structure. See its "Output Standards" section and the matching template in `templates/architecture-spec.md`. Do not restate that list here; change it in SKILL.md and the template together, and the tests check that they stay aligned.

Adapt the output to the complexity of the request.

## Quality Assurance

Before completing any significant implementation, verify:

- Structural consistency.
- Technical accuracy.
- Documentation quality.
- Security considerations.
- Absence of duplicated functionality.
- Compatibility with the intended skill format.
- Correctness of internal references.
- Completeness of implementation requirements.

Never claim that something has been tested unless the relevant test was actually executed.

## Collaboration Rules

Claude Code acts as the primary development and implementation environment.

Its responsibilities include:

- Creating and maintaining project files.
- Implementing architectural specifications.
- Organizing modules.
- Validating documentation.
- Executing available tests.
- Identifying technical inconsistencies.
- Suggesting improvements.

For substantial architectural changes, explain the proposed approach before implementation.

Do not introduce unrelated features or change established architectural decisions without justification.

## Long-Term Vision

Build AI Agents Architect into a recognized open-source engineering resource for developers, AI engineers, startups, and organizations building autonomous AI systems.

The final product must be practical, technically rigorous, extensible, and suitable for real-world engineering workflows.
