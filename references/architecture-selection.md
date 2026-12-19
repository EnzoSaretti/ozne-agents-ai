# Architecture Selection

How to choose the least complex architecture that meets the requirements. Use this during stage 2 of the workflow in [SKILL.md](../SKILL.md).

## The Complexity Ladder

Start at the bottom. Move up one rung only when a concrete requirement cannot be met at the current one.

| Rung | Architecture | Use when | Avoid when |
|---|---|---|---|
| 1 | Deterministic automation | Steps, inputs and branches are known in advance; rules can express every decision. | Inputs are unstructured natural language, or decisions need judgment. |
| 2 | Single LLM call (no loop) | One transformation: classify, extract, summarize, draft. Output can be validated. | The task needs several dependent steps or external data at runtime. |
| 3 | Hybrid workflow | The process is mostly fixed, but some steps need language understanding or judgment. | The order of steps depends on what the model discovers. |
| 4 | Single agent with tools | The path to the goal is not known in advance; the model must decide which tools to call and when to stop. | Context still overflows after context-engineering measures (structured state, summaries, retrieval) have been tried and measured, or roles need hard isolation. |
| 5 | Multi-agent system | Agents delegate to or communicate with each other under model control, because sub-tasks are only known at runtime and need separate context, permissions or models, and a simpler rung measurably fails. | The only argument is "it mirrors a human team" or "it seems more powerful", or the sub-tasks are known in advance (use code-orchestrated agent runs instead). |

## Decision Questions

Answer these in order. The first "yes" marks the rung; stop there.

1. Can every decision be written as explicit rules? If yes, use deterministic automation.
2. Is the work a single input-to-output transformation? If yes, use a single LLM call with output validation.
3. Is the sequence of steps fixed, with only some steps needing a model? If yes, use a hybrid workflow.
4. Can one agent hold the necessary context and tools without degrading quality? If yes, use a single agent.
5. Only if the answer to 4 is no, and the failure is demonstrated or strongly evidenced, consider multiple agents.

## Common Workflow Patterns (Rungs 2 and 3)

- **Prompt chaining**: fixed sequence of model calls, each with a validation gate between steps.
- **Routing**: a classifier (model or rules) sends input to one of several specialized handlers.
- **Parallelization**: independent sub-tasks run concurrently and are merged deterministically.
- **Evaluator-optimizer**: one call produces output, another critiques it against explicit criteria, bounded by a maximum number of iterations.
- **Orchestrator-workers**: a model breaks the task into sub-tasks decided at runtime and delegates them to workers. Use it only when the sub-tasks cannot be known in advance; when they can, use parallelization driven by code.

Start with the simplest pattern that works and add agentic complexity only when it measurably improves results: agents trade higher latency and cost for flexibility.

## Agents Under Deterministic Control

Running several agent instances from code is not a multi-agent system. A workflow that loops over a known list (one agent run per repository, per company, per document) and merges results deterministically sits at rung 3 or 4: code decides what runs, the agents never delegate to or talk to each other.

Call a design multi-agent (rung 5) only when a model decides at runtime which agents run and what they receive, or when agents exchange messages. Prefer code-orchestrated agent runs whenever the sub-tasks are known in advance: they are cheaper, easier to test and easier to secure.

## Single-Agent Design Checklist (Rung 4)

- Clear goal and explicit stopping condition.
- Small, well-described tool set; each tool does one thing.
- Maximum number of iterations and a token or cost budget per run.
- Structured final output that the caller can validate.
- Defined behavior on tool failure: retry, alternative tool, or escalation.
- Human approval step for any irreversible or sensitive action.

## Justifying Multi-Agent Architectures (Rung 5)

Valid reasons, each of which should be stated explicitly in the architecture document:

- **Context isolation**: sub-tasks would overflow or pollute a single context window.
- **Permission isolation**: one component must not have access to another's tools or data.
- **Parallelism**: independent sub-tasks benefit from concurrent execution and the latency gain matters.
- **Model specialization**: sub-tasks need different models for cost or capability reasons.
- **Independent verification**: a reviewer must not share the producer's context or bias.

Costs to weigh against those reasons: more tokens (Anthropic reported that its multi-agent research system used about 15 times the tokens of a chat interaction), more latency per hop, harder debugging, coordination failures (one study catalogued 14 failure modes of multi-agent LLM systems, many caused by system design rather than model limits) and more places where injected content can spread between agents.

See [multi-agent-patterns.md](multi-agent-patterns.md) for topologies and contracts.

## Documenting the Decision

Every recommendation states:

- The selected rung and why.
- Which lower rungs were considered and the specific requirement each failed.
- What evidence would justify moving up or down a rung later.

## Sources

Last verified: December 2026.

- [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents): definitions of prompt chaining, routing, parallelization, orchestrator-workers and evaluator-optimizer; the distinction between workflows and agents; starting simple.
- [Anthropic, How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system): when multi-agent systems help (parallel work, information beyond one context window) and their token cost.
- [Cemri et al., Why Do Multi-Agent LLM Systems Fail? (arXiv:2503.13657)](https://arxiv.org/abs/2503.13657): taxonomy of multi-agent failure modes.
