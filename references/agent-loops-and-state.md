# Agent Loops and State

How a single agent runs: its execution loop, lifecycle, decision strategies, state management and human-in-the-loop interrupts. Use this during system design for every agent, including each agent inside a multi-agent system.

## The Basic Agent Loop

Every tool-using agent is a variation of this loop:

1. Build the context: instructions, task, relevant state, tool definitions.
2. Call the model.
3. If the model requests tool calls: validate, authorize and execute them in code, then append the results to state.
4. If the model returns a final answer: validate it against the output schema.
5. Check stopping conditions; repeat or stop.

The loop runs in application code. The model proposes actions; code decides whether they execute.

## Loop Strategies

| Strategy | How it works | Use when | Watch out for |
|---|---|---|---|
| Reason-act loop | The model alternates between thinking, calling a tool and reading the result, one step at a time. Often called ReAct. | Exploratory tasks where each step depends on the last result. | Wandering; repeated tool calls. Needs iteration limits. |
| Plan then execute | The model writes a plan first; steps run in order, with re-planning only on failure. | Longer tasks with a predictable shape; plans can be reviewed or approved. | Stale plans when early steps reveal new facts. Allow bounded re-planning. |
| Reflection | After producing output, the agent (or a separate grader) critiques it against explicit criteria and revises. | Quality matters more than latency, and criteria can be written down. | Endless revision; self-preference bias (models tend to rate their own outputs higher). Cap rounds; prefer deterministic or external checks, since models often fail to correct their own reasoning without external feedback. |
| Router plus specialists | A first step classifies the request and hands it to a specialized prompt or sub-flow. | Distinct request types with different tools or instructions. | Misrouting. Evaluate routing accuracy separately. |

Combine strategies only when evaluation shows the extra steps pay off.

## Decision Strategies

How the agent picks its next action:

- **Model-chosen**: the model selects tools freely from a small, well-described set. Most flexible; needs the strongest guardrails.
- **Constrained choice**: code narrows the allowed tools by state (for example, `issue_refund` only becomes available after `verify_order` succeeds).
- **Rule-first**: deterministic rules decide whenever they can; the model handles only the cases rules cannot.
- **Confidence-gated**: low-confidence or out-of-policy decisions go to a human or a fallback path instead of executing.

Prefer constrained or rule-first decisions for any step with side effects.

## Stopping Conditions

Define all of these, enforced in code:

- **Success**: the output passes schema and business validation.
- **Iteration limit**: maximum loop turns.
- **Budget limit**: maximum tokens or cost per run.
- **Time limit**: wall-clock timeout.
- **No progress**: the same tool called with the same arguments repeatedly, or no new information for N steps.
- **Escalation trigger**: policy violation, repeated tool failure, or explicit user request for a human.

On any non-success stop, return a structured result with a status (`partial`, `failed`, `needs_human`) and what was completed.

## Lifecycle

| State | Meaning | Allowed transitions |
|---|---|---|
| `created` | Run accepted; inputs validated | `running`, `cancelled` |
| `running` | Loop executing | `waiting_for_human`, `completed`, `failed`, `cancelled` |
| `waiting_for_human` | Paused for approval or input | `running`, `cancelled`, `expired` |
| `completed` | Output validated and delivered | — |
| `failed` | Stopped by error or limit | — |
| `cancelled` | Stopped by user or system | — |
| `expired` | Human response did not arrive in time | — |

Model the lifecycle explicitly as a state machine. Record every transition with a timestamp and reason; this makes runs observable, resumable and auditable.

## State Management

### What to Store

- **Run metadata**: ID, user identity, versions of prompt, model and tools.
- **Task state**: goal, plan, completed steps, open questions, intermediate results.
- **Conversation or message history**, or a summary of it. See [memory-and-context.md](memory-and-context.md).
- **Side-effect log**: every write action executed, with idempotency keys.
- **Budget consumed**.

### Where to Store It

- In-memory state is acceptable only for short, synchronous runs that can simply be retried.
- Anything that pauses, runs long or performs side effects needs persistent state: a database row per run, or a durable workflow engine. See [deployment-patterns.md](deployment-patterns.md).

### Checkpointing and Resume

- Checkpoint after each completed step, especially after side effects.
- On resume, reload state and continue from the last checkpoint; never repeat a recorded side effect.
- Keep state schema versioned so runs started under an old version can still be resumed or safely failed.

## Human-in-the-Loop Patterns

| Pattern | Flow | Use for |
|---|---|---|
| Approval gate | Agent proposes an action; run pauses in `waiting_for_human`; approver accepts, edits or rejects; run resumes. | Irreversible or sensitive actions. |
| Review before delivery | Agent completes the work; a human reviews the output before it reaches users or systems. | Published content, reports, code changes. |
| Clarification request | Agent pauses to ask the user a question when required input is missing. | Ambiguous requests where guessing is costly. |
| Escalation hand-off | Agent hands the whole task to a human queue with context and a summary. | Failures, complaints, out-of-scope requests. |

Design requirements:

- The approval request shows the exact action and arguments, not a paraphrase.
- Approval is bound to that action; changed arguments require new approval.
- Define timeouts and what happens on expiry (cancel, escalate, remind).
- The paused run holds no open connections or locks; it is resumed from persisted state.
- Log who approved what and when.

## Checklist per Agent

- [ ] Loop strategy chosen and justified.
- [ ] Tools constrained by state where side effects are involved.
- [ ] All stopping conditions defined and enforced in code.
- [ ] Lifecycle states and transitions defined.
- [ ] State persisted wherever runs pause, run long or have side effects.
- [ ] Resume never repeats a side effect.
- [ ] Human-in-the-loop points, timeouts and expiry behavior defined.

## Sources

Last verified: December 2026.

- [Yao et al., ReAct: Synergizing Reasoning and Acting in Language Models (arXiv:2210.03629)](https://arxiv.org/abs/2210.03629): the reason-act loop.
- [Wang et al., Plan-and-Solve Prompting (arXiv:2305.04091)](https://arxiv.org/abs/2305.04091): planning before executing sub-tasks.
- [Shinn et al., Reflexion (arXiv:2303.11366)](https://arxiv.org/abs/2303.11366) and [Madaan et al., Self-Refine (arXiv:2303.17651)](https://arxiv.org/abs/2303.17651): reflection and self-critique loops.
- [Huang et al., Large Language Models Cannot Self-Correct Reasoning Yet (arXiv:2310.01798)](https://arxiv.org/abs/2310.01798): limits of self-correction without external feedback.
- [Panickssery et al., LLM Evaluators Recognize and Favor Their Own Generations (arXiv:2404.13076)](https://arxiv.org/abs/2404.13076): self-preference bias.
- [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents): routing and the difference between workflows and agents.
