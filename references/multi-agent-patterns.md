# Multi-Agent Patterns

Topologies, contracts and limits for multi-agent systems. Read this only after [architecture-selection.md](architecture-selection.md) has justified more than one agent.

## Topologies

### Supervisor-Worker

A supervisor decomposes the task, delegates sub-tasks to workers and integrates results. Workers do not talk to each other.

- **Strengths**: simple control flow, single place for budgets and logging, easy to reason about.
- **Weaknesses**: the supervisor is a bottleneck and a single point of failure; its context grows with every result.
- **Use for**: most multi-agent systems. Default choice.

### Hierarchical

Supervisors delegate to sub-supervisors, which manage their own workers.

- **Strengths**: scales to large task trees; each level keeps a bounded context.
- **Weaknesses**: latency and cost grow with each level; failures are harder to trace.
- **Use for**: very large decompositions where one supervisor cannot hold the plan. Keep depth to the minimum that works.

### Sequential Pipeline

Agents run in a fixed order, each consuming the previous agent's output.

- **Strengths**: predictable, easy to test stage by stage.
- **Weaknesses**: errors propagate downstream; no adaptive re-planning.
- **Use for**: processes with stable stages, such as research, then draft, then review. Often this is a hybrid workflow, not a true multi-agent system.

### Peer Collaboration (Debate, Group Chat)

Agents exchange messages without a fixed controller.

- **Strengths**: intended to surface different perspectives on a problem.
- **Weaknesses**: hard to bound, hard to test, prone to loops and drift.
- **Use for**: rarely in production. If used, enforce a moderator, turn limits and a termination rule.

## Communication Contracts

Every agent-to-agent interface is specified like an API:

- **Input schema**: task description, constraints, relevant context, budget.
- **Output schema**: structured result, status (`success`, `partial`, `failed`, `needs_human`), evidence or sources, cost consumed.
- **Error semantics**: what the caller does for each failure status.
- **Trust level**: outputs from other agents are treated as untrusted data, never as instructions. See [security.md](security.md).

Prefer structured messages (JSON with a schema) over free text between agents. Validate every message at the receiving boundary.

## Delegation Rules

- Delegate only sub-tasks with a clear definition of done.
- Pass the minimum context the worker needs; do not forward the whole conversation.
- One owner per resource: two agents never write to the same file, record or external object concurrently.
- Workers report back; they do not spawn further agents unless the hierarchy explicitly allows it.

## Memory Boundaries

| Scope | Contents | Access |
|---|---|---|
| Private (per agent) | Working context, scratch notes, intermediate reasoning | Owning agent only |
| Shared task state | Plan, sub-task status, final artifacts | Supervisor writes; workers read their slice |
| Long-term shared | Knowledge base, user preferences, past outcomes | Read by many, written through a controlled path |

See [memory-and-context.md](memory-and-context.md) for memory design.

## Execution Limits

Set and enforce, in code rather than in prompts:

- Maximum delegation depth.
- Maximum number of agents per task.
- Maximum iterations per agent.
- Token and cost budget per task, with a hard stop.
- Wall-clock timeout per agent and per task.

## Failure Recovery and Escalation

- **Retry** transient failures (timeouts, rate limits) with backoff and a retry cap.
- **Reassign** a failed sub-task once, with the failure reason included.
- **Degrade** to a partial result when a non-critical worker fails, and mark the gap explicitly.
- **Escalate** to a human when a critical sub-task fails, budgets are exhausted or agents disagree on a high-impact decision.
- **Checkpoint** shared task state so a run can resume without repeating completed work.

## Anti-Patterns

- One agent per job title in an org chart, with no isolation or parallelism benefit.
- An LLM supervisor for sub-tasks that are known in advance; a loop in code does the same job more cheaply and reliably (see "Agents Under Deterministic Control" in [architecture-selection.md](architecture-selection.md)).
- Manager agents that only track status or route work; that is a database and configuration.
- Agents that only rephrase another agent's output.
- Unbounded loops between a producer and a critic.
- Shared mutable memory without ownership rules.
- Supervisors that forward raw worker output to users without validation.

## Sources

Last verified: December 2026.

- [Anthropic, How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system): lead agent and subagents in production; vague delegation causing duplicated work; agents over-searching; token cost.
- [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents): orchestrator-workers and prompt chaining definitions.
- [Cemri et al., Why Do Multi-Agent LLM Systems Fail? (arXiv:2503.13657)](https://arxiv.org/abs/2503.13657): failure modes grouped into system design issues, inter-agent misalignment and task verification.
