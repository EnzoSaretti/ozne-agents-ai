# Example: Production Incident Investigation (Supervisor-Worker Multi-Agent)

Shows a case where a multi-agent system is justified: the sub-tasks are only known at runtime, each needs its own context and credentials, and a simpler design was tried and measurably failed. Figures in the request are part of the illustrative scenario, not measured results.

## Request

> "When an alert fires, our on-call engineers spend the first 30 to 60 minutes gathering evidence from logs, metrics, traces, recent deploys, feature flags and the database before they even have a hypothesis. We want AI to run that investigation and hand the on-call engineer a ranked list of likely causes with evidence. Each data source has its own read-only credentials owned by a different platform team. Last quarter we piloted a single agent with all these tools on 40 replayed past incidents: on incidents spanning several services it ran out of context after a few large log queries, it mixed up evidence between services, it needed every team's credentials in one place, and it averaged 25 minutes because it queried sources one after another."

## Executive Overview

- **Recommended architecture**: supervisor-worker multi-agent system (rung 5), preceded by a deterministic evidence-gathering step and followed by human decision-making. Agents investigate and propose; humans mitigate.
- **Key reasons**, each a requirement a simpler rung failed:
  - **Sub-tasks only known at runtime**: which sources to query, and what to ask next, depends on the symptoms and on what earlier queries found (for example, database lock contention prompts a search for schema migrations deployed in the last hour). Code cannot list the investigation steps in advance.
  - **Context isolation**: raw log and trace results are large; investigators digest them in their own context and return compact findings, so the lead's context holds evidence summaries, not raw data. The pilot's single agent failed exactly here.
  - **Permission isolation**: each investigator holds only its own data source's read-only credentials, matching how the platform teams own them. The pilot needed all credentials in one context.
  - **Parallelism**: independent queries run concurrently; time to first hypothesis matters during an incident.
- **Main risks**: wrong root cause presented confidently; prompt injection through attacker-controllable log content; cost spikes during incident storms.

## Requirements Analysis

- Start automatically when a paging alert fires; deliver a first ranked hypothesis list within minutes.
- Every hypothesis cites concrete evidence (queries and results) that the engineer can open.
- Read-only access to observability and operational data; no changes to production.
- Respect each platform team's credential boundaries.
- Work during incident storms (many alerts at once) within a budget.

## Architecture Decision

| Option | Decision |
|---|---|
| Deterministic runbook automation | Used as the first step (alert context, service map, recent deploys). Rejected as the full solution: follow-up questions depend on findings. |
| Single agent with all tools | Rejected on evidence: the pilot overflowed its context on multi-service incidents, mixed evidence across services, required every credential in one place and ran sequentially. Context-engineering measures (summarizing tool results, structured state) were tried in the pilot and did not fix the multi-service cases. |
| Code-orchestrated fan-out to every source | Rejected: querying every source up front is slow and expensive, still floods the merge step with raw results, and cannot ask the follow-up questions that findings raise. |
| **Supervisor-worker** | **Selected**: a lead investigator decides at runtime which investigators to dispatch and what to ask them, in bounded rounds. |
| Hierarchical | Rejected: one lead can manage six investigator types; another level would add latency during incidents. |

## Design

```mermaid
flowchart TD
    Alert[Paging alert] --> Gather[Deterministic step: alert context, service map, recent deploys]
    Gather --> Lead[Lead investigator]
    Lead -->|round 1..n, chosen at runtime| Logs[Logs investigator]
    Lead --> Metrics[Metrics and traces investigator]
    Lead --> Deploys[Deploys and feature flags investigator]
    Lead --> DB[Database investigator]
    Logs --> Lead
    Metrics --> Lead
    Deploys --> Lead
    DB --> Lead
    Lead --> Report[Ranked hypotheses with evidence]
    Report --> OnCall[On-call engineer decides and mitigates]
```

### Agents

- **Lead investigator**: receives the alert context; forms hypotheses; dispatches investigators with specific questions; updates hypotheses from findings; stops when a hypothesis is well supported, the round limit is reached or the budget runs out. Has no data-source credentials of its own and never sees raw query results.
- **Investigators (logs, metrics and traces, deploys and feature flags, database)**: each has read-only query tools for one data source and that source's credentials only. Each runs a bounded reason-act loop, digests raw results in its own context and returns findings. See [../references/agent-loops-and-state.md](../references/agent-loops-and-state.md).

### Communication Contract (investigator to lead)

- **Input**: question, time window, services in scope, budget.
- **Output**:
  - `status`: success, partial, failed, needs_human
  - `findings[]`: claim, confidence, evidence (query text and result excerpt, redacted)
  - `queries_run[]`, `cost`
- Findings are validated against the schema by code before the lead sees them, and treated as data, never as instructions.

### Limits

- Delegation depth of one; investigators cannot dispatch others.
- At most four investigation rounds and a fixed number of investigator runs per incident.
- Per-incident token and cost budget with a hard stop; a separate budget cap across concurrent incidents during alert storms, with lower-severity alerts queued.
- Query limits per investigator: time range, result size and query timeout.

### Memory

- Per-incident state (hypotheses, findings, queries run) is persisted so the engineer can follow it live and the run can resume.
- Long-term: closed incidents with confirmed root causes are indexed for retrieval as "similar past incidents", written only after a human confirms the post-incident review.

### Deployment

Runs as a durable workflow triggered by alerts, with progress streamed to the incident channel. See [../references/deployment-patterns.md](../references/deployment-patterns.md).

## Security Considerations

- **Prompt injection through logs**: log lines contain attacker-controllable strings (request paths, headers, user input). Investigators treat them as data; the lead only ever sees schema-validated findings, so raw log text never reaches the component that steers the investigation.
- **No egress**: investigators can query only internal observability and data APIs; no web access, messaging or arbitrary URLs. The report posted to the incident channel restricts links to internal observability tools.
- **Least privilege**: read-only credentials per data source, issued by the owning platform team and held by the tool layer; database access uses a read-only role with query timeouts and row limits.
- **No production changes**: no agent has write tools. Mitigation is proposed as a runbook step for the engineer to execute.
- **Data protection**: investigators redact personal data from evidence excerpts before returning them; full results stay in the source systems, linked by query.

## Evaluation Strategy

- **Replay set**: past incidents with confirmed root causes, replayed against archived data; include multi-service incidents and incidents with injected malicious log lines.
- **Baseline comparison**: run the single-agent pilot design on the same replay set; adopt the multi-agent design only if it beats the baseline on root-cause accuracy and time to first hypothesis at an acceptable cost.
- **Metrics**: root cause in the top three hypotheses; evidence correctness (every cited query reproduces its claim); time to first hypothesis; cost per incident; investigator runs per incident.
- **Production**: on-call engineers rate each report; post-incident reviews record whether the system helped, misled or was ignored.

## Takeaway

This system earns its multi-agent design because each reason is concrete and was tested: runtime-decided sub-tasks, context and credential isolation, and parallel time pressure, with a failed single-agent pilot as evidence. Even so, the agents only investigate; deterministic steps start the work and humans make the changes.
