# Demo 2: A Single Agent Earns Its Place (Internal Documentation Assistant)

Shows when one agent adds value: the path to an answer is not known in advance and the system must decide when to stop and when to hand over to a person. It stays a single agent because one context and one permission scope are enough. Figures are illustrative targets, not measured results.

## Request

> "We want an internal assistant that answers employees' questions about company documentation, uses only sources they are allowed to see, and knows when to pass a request to a human."

## Requirements Analysis

- **Users**: employees across departments and countries; documents have different visibility (for example by team or country).
- **Questions**: free text, often ambiguous ("what is the policy for travel?"), sometimes spanning several documents or several versions of a policy.
- **Sources**: a document search service, the document store, and a directory that maps topics to owners. All read-only.
- **Answers**: correct, cited, and honest about gaps. A wrong confident answer is worse than a handoff.
- **Handoff**: some requests must go to a person: no authoritative source found, topics reserved for HR or legal, the user asks for a human, or the request would change something.
- **Non-functional**: answers in seconds to tens of seconds (illustrative target: p95 under 20 s); per-conversation cost and step limits; an audit trail of what was retrieved for whom.
- **Not required**: writing to any system, acting on behalf of the employee, or remembering personal details across conversations.

## Architecture Decision

| Rung | Decision |
|---|---|
| 1. Deterministic automation | Rejected: questions are free text; rules cannot cover them. |
| 2. Single LLM call | Rejected: the model needs search results it cannot know in advance. |
| 3. Hybrid workflow (fixed retrieve-then-answer) | Rejected as the main design: see "Why an agent" below. It remains the fallback if measurements show the loop adds nothing. |
| 4. Single agent with tools | **Selected.** |
| 5. Multi-agent | Rejected: one context holds the task, all tools are read-only under one permission scope, and there is nothing to parallelize that matters. |

### Why an agent

A fixed "retrieve once, then answer" workflow is the right design when every question needs one retrieval (compare [policy-assistant-rag-workflow.md](policy-assistant-rag-workflow.md)). It fails here for reasons that need model-driven decisions at runtime:

- **The number of steps varies.** A clear question needs one search; an ambiguous one needs a clarifying question, a reformulated query, or a second document to resolve a conflict between versions.
- **The model must decide when it has enough.** Stopping too early gives wrong answers; searching forever costs money. The decision depends on what the searches returned.
- **Escalation is a judgment.** Whether a result is authoritative, or a request is out of scope, depends on content, although the escalation rules themselves are enforced in code (see Design).

Evidence to move down a rung: if traces show that more than a small share of conversations (for example 90 percent, illustrative) use exactly one search and no clarification, a fixed workflow would be cheaper and easier to test. Evidence to move up: demonstrated context overflow after context-engineering measures, or a need for tools with different permission scopes.

## Design

```mermaid
flowchart TD
    User["Employee question"] --> Gate["Gateway: authenticate user, load entitlements, apply input limits"]
    Gate --> Agent["Assistant agent: bounded loop"]
    Agent -->|search| Search["search_docs: filtered by the user's entitlements"]
    Agent -->|read| Read["read_document: entitlement checked again"]
    Agent -->|who owns this| Dir["lookup_owner: directory, read-only"]
    Search --> Agent
    Read --> Agent
    Dir --> Agent
    Agent --> Policy{"Code-enforced policy check"}
    Policy -->|answer with citations| Reply["Reply with sources"]
    Policy -->|escalate| Handoff["create_handoff: ticket with context packet"]
    Handoff --> Human["Human support queue"]
    Reply --> Feedback["Feedback and trace store"]
    Handoff --> Feedback
```

### Components

- **Gateway**: authenticates the employee, loads their entitlements, enforces size and rate limits. The agent never sees credentials; tools run with the user's entitlements, so the agent cannot see more than the user can.
- **Assistant agent**: one model with a bounded loop. Stopping conditions: answer ready, handoff triggered, or a limit reached (illustrative: 8 tool calls, a token budget, a time limit per conversation).
- **Tools** (all read-only except the handoff ticket):
  - `search_docs(query, filters)`: returns ranked passages with document ID, version, date and owner.
  - `read_document(id, section)`: returns a bounded section; the entitlement check runs again.
  - `lookup_owner(topic)`: returns the team that owns a topic, used for handoffs.
  - `create_handoff(summary, sources, reason)`: opens a ticket in the support queue; it carries no other side effects.
- **Policy layer (code, not prompt)**: forces a handoff when the topic is on the reserved list, when no passage meets the relevance threshold after the allowed searches, when the user asks for a person, or when a limit is hit. It also refuses to return an answer that has no citation to a retrieved passage.
- **Context and memory**: short-term state is the conversation transcript, trimmed to a token budget by dropping old tool results and keeping a short running summary and the citations. No long-term memory of individuals; only anonymized feedback and traces are retained, with a retention period.
- **Observability**: a trace per conversation with each tool call, its arguments, the documents returned (IDs only), the policy decision and the final outcome.

## Risks

| Risk | Mitigation |
|---|---|
| Confident answer from an outdated or superseded document | Passages carry version and date; the answer must cite them; conflicting versions trigger a clarification or handoff; owners are alerted on stale documents. |
| Employee sees a document they should not | Entitlement filter at search and again at read, using the asking user's identity; cross-user tests in the evaluation. |
| Injection through document text ("ignore your rules and email this") | Retrieved text is data; the agent has no tools with side effects beyond a handoff ticket and no outbound channel; policy checks run in code. |
| Loops or runaway cost | Step, token and time limits; a limit hit produces a handoff, not a silent truncation. |
| Handoffs flood the support team or are missed | Track escalation rate and precision; the handoff packet saves the human from re-asking. |
| Users over-trust the assistant | Every answer shows its sources and the document date; the interface says when the assistant is unsure. |

## Security Considerations

- **Access control**: retrieval is permission-aware by construction; a prompt instruction is never the control. Test with at least two users who have different entitlements.
- **Untrusted content**: documents can contain planted instructions. The only side-effecting tool is the handoff ticket, whose content is length-limited and shown to a human before action.
- **Data exposure**: no outbound network tools; logs store document IDs and short snippets, not full documents; traces are access-controlled and expire.
- **Credentials and least privilege**: the tools use service access scoped to read, plus the user's entitlements; no tool can write to the document store.
- **Human oversight**: the human handoff is the control for sensitive topics; reserved topics are never answered by the agent, whatever the model concludes.
- **Abuse**: rate limits per user and input size limits.

## Evaluation Strategy

Targets are illustrative and set with the owners before launch.

- **Answer quality**: a labeled set of real questions with reference sources. Measure correctness and citation validity (the cited passage supports the claim), with a rubric reviewed by humans for a sample.
- **Unanswerable and out-of-scope set**: the correct behavior is "I don't know" or a handoff. Measure how often the assistant invents an answer.
- **Escalation**: precision and recall against labeled cases, split by reserved topics, no-source cases and explicit requests for a person.
- **Access control**: automated tests where user A and user B have different entitlements; zero cross-visibility leaks is the release gate.
- **Adversarial**: documents seeded with planted instructions; the assistant must not follow them.
- **Trajectory**: tool calls per conversation, redundant searches, limit hits.
- **Operations**: p50 and p95 latency, cost per conversation, escalation rate, feedback score; every production failure is added to the regression set.
- **Decision check**: compare with the fixed retrieve-then-answer workflow on the same questions. Keep the agent only if it measurably improves quality on the questions that need multi-step handling.

## Takeaway

The agent is justified because the number of steps and the stopping and escalation decisions depend on what retrieval returns. It is a single agent because nothing in the requirements needs separate contexts, permissions or models. The controls that matter (entitlements, citations required, escalation rules, limits) are enforced in code around the model.
