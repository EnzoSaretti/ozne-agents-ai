# Example: Market Research Reports (Supervisor-Worker Multi-Agent)

Shows a case where a multi-agent architecture is justified, with the justification stated explicitly. Figures are illustrative targets, not measured results.

## Request

> "Our analysts write competitive landscape reports covering 10 to 30 companies each. We want a system that researches each company from public sources and internal notes, then drafts the report for analyst review."

## Executive Overview

- **Recommended architecture**: supervisor-worker multi-agent system (rung 5) with a deterministic final assembly step and analyst review.
- **Key reasons**:
  - **Context isolation**: researching 10 to 30 companies, each with many sources, would overflow or degrade a single agent's context.
  - **Parallelism**: company research tasks are independent; running them concurrently cuts report time substantially.
  - **Permission isolation**: web-reading workers have no access to internal notes write paths or publishing tools.
- **Main risks**: indirect prompt injection from web pages; inconsistent depth across companies; cost growth with company count.

## Architecture Decision

| Option | Decision |
|---|---|
| Single agent with tools | Rejected: context degrades well before 30 companies; sequential research is too slow. |
| Sequential pipeline | Rejected: no parallelism. |
| **Supervisor-worker** | **Selected.** |
| Hierarchical | Rejected: one supervisor can manage the plan at this scale. |

## Design

```mermaid
flowchart TD
    Analyst --> Supervisor
    Supervisor -->|one task per company| W1[Research worker]
    Supervisor --> W2[Research worker]
    Supervisor --> Wn[Research worker ...]
    W1 --> Supervisor
    W2 --> Supervisor
    Wn --> Supervisor
    Supervisor --> Synth[Synthesis step]
    Synth --> Review[Analyst review and approval]
```

### Agents

- **Supervisor**: builds the research plan, assigns one company per worker, checks completeness, requests one re-run for weak results.
- **Research worker**: web search, page fetch and read-only internal notes search. Returns a structured company profile with a citation for every claim.
- **Synthesis step**: a single model call that turns validated profiles into the report draft using a fixed outline.

### Communication Contract (worker output)

- `status`: success, partial, failed
- `company`, `profile` (fixed schema), `sources[]` (URL or document ID per claim)
- `gaps[]`: what could not be verified
- `cost`: tokens used

### Limits

- Maximum workers in parallel, bounded by provider rate limits.
- Per-worker iteration and cost budget; per-report total budget with a hard stop.
- Delegation depth of one: workers do not spawn agents.

## Security Considerations

- Web content is untrusted; workers have read-only tools only, so injected instructions cannot trigger side effects.
- Worker outputs are schema-validated by the supervisor and treated as data.
- Internal notes access is read-only and scoped to the analyst's permissions.
- Nothing is published without analyst approval.

## Evaluation Strategy

- Claim accuracy and citation validity on sampled profiles reviewed by analysts.
- Coverage: share of required profile fields filled with sourced data.
- Cost and time per report against the manual baseline.
- Injection test pages included in the research test set.

## Takeaway

The multi-agent design is justified by three concrete needs (context isolation, parallelism and permission isolation), each documented. Synthesis remains a single deterministic step because it gains nothing from further agents.
