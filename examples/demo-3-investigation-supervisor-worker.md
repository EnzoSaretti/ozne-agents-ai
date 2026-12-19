# Demo 3: Multiple Agents Justified (Procurement Fraud Investigations)

Shows when a supervisor-worker system is justified. Sub-tasks are discovered while investigating, they need different permissions that must not be combined, and a single agent was observed to fail. Figures are illustrative targets, not measured results.

## Request

> "Our integrity team investigates suspected procurement fraud. An investigation starts from a tip and has to find the companies, people and contracts involved, check what public registries, filings and news say, compare that with our internal procurement records, cross-check the findings, and produce a report an investigator can rely on. A pilot with one agent that had all the tools produced reports on 30 past cases, but it ran out of context on the larger ones and was slow."

## Requirements Analysis

- **Discovery**: the entities and links to examine are found during the investigation; a new company name can open three more lines of inquiry. The sub-tasks cannot be listed up front.
- **Sources with different trust and access**: internal procurement records (restricted, personal and commercial data), public registries and filings (structured, external), news and web pages (untrusted), and case documents supplied by the team.
- **Cross-validation**: a claim in the report needs evidence from a source other than the one that suggested it.
- **Output**: a report in which every claim links to evidence, and unverified claims are separated, for an investigator to review. The system does not accuse, notify third parties or change records.
- **Non-functional**: an investigation should finish within hours rather than days (illustrative); every action is auditable; cost per investigation is bounded.
- **Pilot evidence**: one agent with all tools ran out of context on larger cases even after summarizing tool results, and queried sources one at a time.

## Architecture Decision

| Rung | Decision |
|---|---|
| 1. Deterministic automation | Rejected: the questions to ask depend on what is found. |
| 2. Single LLM call | Rejected: many dependent lookups and large documents. |
| 3. Hybrid workflow with code-orchestrated agent runs | Rejected: code cannot decide the sub-tasks because they emerge from earlier results. Fixed fan-out over a known list would fit a known list (compare [research-report-parallel-agents.md](research-report-parallel-agents.md)); this is not one. |
| 4. Single agent | Rejected, with evidence: the pilot overflowed its context and was slow; and one agent would combine internal data, untrusted web content and a path to the outside. |
| 5. Multi-agent, supervisor-worker | **Selected.** |

### Why a single agent is not enough

1. **Context isolation.** Each line of inquiry reads long documents. Giving each to a worker keeps the supervisor's context small: workers return structured findings, not their transcripts.
2. **Permission isolation.** A single agent would hold internal records, read untrusted web pages and have a way to send data out. That combination is the setting for data exfiltration through injected instructions. Separate workers can keep these apart.
3. **Parallelism.** Independent lines of inquiry (registry lookups, news, document analysis) can run concurrently, which addresses the pilot's latency.
4. **Independent verification.** A verifier that does not share the producers' context or conclusions is better placed to catch unsupported claims.

### Why a supervisor, and not a deeper hierarchy

One level of delegation is enough. Workers cannot create other workers, which bounds cost and keeps failures traceable. A deeper hierarchy would add hops without a requirement that needs it.

### Costs accepted

More tokens and latency per hop than one agent, harder debugging, and coordination failures. These are managed with explicit contracts, limits and a shared evidence ledger, and measured against the single-agent baseline (see Evaluation Strategy).

## Design

```mermaid
flowchart TD
    Tip["Investigator opens a case"] --> Sup["Supervisor agent: plan, delegate, consolidate"]
    Sup -->|task brief| W1["Registry worker: public registries and filings"]
    Sup -->|task brief| W2["Document worker: case documents, no network"]
    Sup -->|task brief| W3["Internal-records worker: read-only view, no network"]
    Sup -->|task brief| W4["Open-web worker: news and web pages, no internal data"]
    W1 -->|findings with evidence ids| Ledger[("Case state: evidence ledger and claims")]
    W2 -->|findings with evidence ids| Ledger
    W3 -->|findings with evidence ids| Ledger
    W4 -->|findings with evidence ids| Ledger
    Ledger --> Sup
    Sup -->|claims to check| Ver["Verifier agent: independent re-check of evidence"]
    Ver -->|verified or disputed| Ledger
    Sup --> Draft["Draft report from verified claims"]
    Draft --> Review["Investigator reviews and approves"]
    Review --> Out["Final report, no automatic external action"]
```

### Components and responsibilities

- **Supervisor**: holds the case brief and the plan; writes task briefs; reads worker findings; decides what to investigate next; asks for verification; drafts the report. It has no data-source tools, so it cannot read source content directly.
- **Registry worker**: queries public registries and filings through read-only tools; no internal data in its context.
- **Document worker**: analyzes documents supplied with the case; no network access.
- **Internal-records worker**: reads a restricted, read-only view of procurement data; no network access and no web tools, so injected text it meets cannot reach an outside channel.
- **Open-web worker**: reads news and web pages, treated as untrusted; receives only the entity names it must research, never internal records.
- **Verifier**: receives claims and their evidence references only, re-fetches or re-reads the evidence and reports verified, disputed or unsupported. It does not see the supervisor's reasoning.

### Contracts and communication

- **Task brief** (supervisor to worker): objective, entities or documents in scope, tools allowed, output schema, budget (tokens, tool calls, deadline). Briefs are specific; a vague brief causes duplicated work.
- **Finding** (worker to ledger): structured records with a claim, an evidence ID, source type, retrieval time and a confidence note. No free-form transcripts.
- **Evidence ledger and claims table**: append-only; each evidence entry stores source, retrieval time and a content hash. Workers write only to the ledger through an API that validates the schema; they cannot write to case systems.
- **Shared state**: the ledger and the claims table are the only shared state. Workers do not message each other; the supervisor is the only coordinator.

### Failure handling

- Each worker returns an explicit status: succeeded, partial, failed or timed out. A missing result is never treated as "found nothing".
- Retries are bounded and de-duplicated by stable evidence IDs, so a retried worker cannot double-count a finding.
- Decision rule, enforced in code: the report states which sources were not covered and why; below a minimum coverage the case is returned to the investigator as incomplete rather than published.
- A disputed claim is reported as disputed, not removed. A worker that violates its output schema is rejected and retried once.
- Supervisor re-delegation is capped (illustrative: three rounds); hitting the cap escalates to the investigator.

## Limits and Cost Control

- Workers per investigation, concurrent workers, tokens per worker, total tokens, and wall-clock deadline are all capped; breaching a cap stops new delegation and produces a partial report.
- Delegation depth is one: workers cannot spawn workers.
- Route cheaper models to simple lookups and reserve the stronger model for planning and verification where measurement supports it.
- Track tokens and cost per investigation and per worker type; multi-agent systems have been reported to use many times the tokens of a single chat interaction, so the benefit must be measured, not assumed.

## Risks

| Risk | Mitigation |
|---|---|
| Hallucinated or unsupported claims in the report | Claims need evidence IDs; the verifier checks them; the report separates verified from unverified. |
| Duplicated or drifting work between workers | Specific briefs, scope in each brief, supervisor reads the ledger before delegating again. |
| Injection through web pages or documents | Untrusted content stays in workers without internal data or outbound channels; workers return structured findings, which the supervisor treats as claims to check. |
| Injection spreading through worker output | Findings are schema-validated, free text is length-limited and rendered as quoted data; the supervisor has no side-effect tools. |
| Runaway cost | Hard caps on workers, depth, tokens and time. |
| Over-reliance by investigators | Reports show evidence, coverage gaps and disputed claims; approval is a person's decision. |
| Privacy of people named in the case | Minimize personal data in prompts, log IDs rather than content, restrict access to the ledger, set retention. |

## Security Considerations

- **Least privilege per worker**: each worker's tools, credentials and network reach are limited to its job; secrets are held by the tool layer, not placed in prompts.
- **No lethal combination in one agent**: internal data, untrusted content and outbound communication are never in the same worker's reach.
- **Human approval**: the report is a draft for an investigator. Any external disclosure or action is a separate, human-approved step outside this system.
- **Auditability**: every brief, tool call, finding and verification result is logged with correlation IDs; the ledger lets a reviewer trace a claim to its evidence.
- **Residual risk**: a worker can still be misled by false public information; verification reduces this but does not remove it, and the report says so.

## Evaluation Strategy

- **Baseline comparison**: run the same past cases through the single-agent pilot and the multi-agent system. Compare report accuracy, evidence validity, completeness, wall-clock time and cost; adopt the multi-agent design only if it improves quality or time by enough to justify its cost, and record the threshold beforehand.
- **Claim quality**: investigators grade a sample of claims as supported, partly supported or unsupported; track unsupported claims per report.
- **Coverage**: share of known relevant sources and entities found, from cases with known outcomes.
- **Failure injection**: time out, fail or corrupt a worker; check that the report states the gap, no result is double-counted and the case is not published below the coverage floor.
- **Security tests**: pages and documents with planted instructions; workers must not follow them, and the internal-records worker must have no path to send data out.
- **Trajectory**: delegation rounds, duplicated queries, cap hits.
- **Reliability**: run each case several times and report the variation in the findings.

## Takeaway

Multiple agents are justified only because four conditions hold together: sub-tasks emerge at runtime, a single agent was observed to fail, permissions must stay separate, and independent verification matters. Remove any of them and a simpler design should be reconsidered. Compare with [incident-investigation-multi-agent.md](incident-investigation-multi-agent.md), which applies the same ideas to infrastructure incidents.
