# Example: Market Research Reports (Agent Runs Orchestrated by Code)

Shows a request that sounds like a multi-agent system but is best served by a workflow that runs one research agent per company from code. Figures are illustrative targets, not measured results.

## Request

> "Our analysts write competitive landscape reports covering 10 to 30 companies each. We want a system that researches each company from public sources and internal notes, then drafts the report for analyst review. We were thinking of a supervisor agent that plans the research and delegates to researcher agents."

## Executive Overview

- **Recommended architecture**: hybrid workflow (rung 3) that runs one research agent (rung 4) per company in parallel from code, followed by a single synthesis call and analyst review.
- **Key reasons**:
  - The analyst supplies the company list, so the sub-tasks are known before any model runs. Deciding what to run is deterministic work; an LLM supervisor would add cost, latency and a failure point without making a real decision.
  - Each company needs open-ended web research, which does justify an agent loop inside each run.
  - Parallel runs keep report time low; code handles the fan-out and merge.
- **Rejected**: the proposed supervisor-worker multi-agent design (see below).
- **Main risks**: indirect prompt injection from web pages, including data exfiltration through outbound requests; inconsistent depth across companies; cost growth with company count.

## Architecture Decision

| Option | Decision |
|---|---|
| Single agent researching every company | Rejected: one context would accumulate sources for up to 30 companies, and sequential research is slow. Running one agent per company avoids both. |
| **Code-orchestrated parallel agent runs** | **Selected**: the company list is an input, so code fans out one research run per company and merges the results deterministically. |
| Supervisor-worker multi-agent | Rejected: the supervisor's only jobs, splitting by company and checking completeness, are known in advance and are done more reliably by code and schema validation. Revisit only if analysts start asking open questions ("who are our competitors in X?") where the set of sub-tasks must be discovered at runtime. |

## Design

```mermaid
flowchart TD
    Analyst[Analyst: topic and company list] --> Orchestrator[Workflow code]
    Orchestrator -->|one run per company| R1[Research agent run]
    Orchestrator --> R2[Research agent run]
    Orchestrator --> Rn[Research agent run ...]
    Orchestrator -->|per company, separate step| Notes[Internal notes lookup]
    R1 --> Validate[Schema and citation checks]
    R2 --> Validate
    Rn --> Validate
    Validate -->|weak or failed| Retry[One retry with failure reason]
    Validate --> Synth[Synthesis call, no tools]
    Notes --> Synth
    Synth --> Review[Analyst review and approval]
```

### Components

- **Workflow code**: validates the company list, starts research runs with a concurrency limit, retries a failed or weak run once, records progress, then calls synthesis. No model decides what runs.
- **Research agent run (one per company)**: reason-act loop with web search and page fetch limited to URLs returned by search. No access to internal notes. Returns a structured company profile with a citation for every claim. See [../references/agent-loops-and-state.md](../references/agent-loops-and-state.md).
- **Internal notes lookup**: a deterministic search over internal notes per company, with the analyst's permissions. It never sees web content.
- **Synthesis call**: a single model call with no tools that turns validated profiles and internal notes into the report draft using a fixed outline.

### Research Run Output Contract

- `status`: success, partial, failed, needs_human
- `company`, `profile` (fixed schema), `sources[]` (URL per claim)
- `gaps[]`: what could not be verified
- `cost`: tokens used

### Limits

- Concurrent research runs bounded by provider rate limits.
- Per-run iteration, cost and time budgets; a per-report total budget with a hard stop.
- One retry per company; after that the gap is reported to the analyst instead of hidden.

## Security Considerations

- Web content is untrusted. Read-only tools are not enough on their own: a fetch or a search query can carry data out. Research runs therefore hold no private data, and fetches are limited to URLs returned by search, so the model cannot build URLs that smuggle data.
- Internal notes and web findings meet only in the synthesis call, which has no tools; links in the draft are limited to the cited sources.
- Research outputs are schema-validated by code and treated as data.
- Nothing is published without analyst approval.

## Evaluation Strategy

- Claim accuracy and citation validity on sampled profiles reviewed by analysts.
- Coverage: share of required profile fields filled with sourced data.
- Cost and time per report against the manual baseline.
- Injection test pages in the research test set, including pages that try to make the agent fetch attacker URLs.

## Takeaway

Many agent runs do not make a multi-agent system. When the sub-tasks are known in advance, let code decide what runs and keep the agents for the open-ended part of the work.
