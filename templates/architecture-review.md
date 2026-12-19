# Architecture Review: {System Name}

> Template for Review Mode. Every finding cites the evidence it rests on (a document section, diagram, code path or answer from the team). Separate verified findings from assumptions. Replace every `{placeholder}`.

## 1. Summary

- **Overall assessment**: {sound / sound with changes / needs redesign}
- **Top risks**: {two or three bullets}
- **Recommended next step**: {one sentence}

## 2. Scope and Evidence

- **Reviewed**: {documents, diagrams, repositories, interviews}
- **Not reviewed**: {what was out of scope or unavailable}
- **Stated goals and constraints**: {as given by the team}

## 3. Architecture Fit

| Question | Finding | Evidence |
|---|---|---|
| Is the architecture level justified (workflow, single agent, multi-agent)? | {finding} | {evidence} |
| Could a simpler level meet the requirements? | {finding} | {evidence} |
| Does every agent have a distinct responsibility and a reason to exist? | {finding} | {evidence} |

## 4. Findings

Severity: **critical** (unsafe or will fail in production), **high** (likely failure or major cost), **medium** (weakens quality or operability), **low** (improvement).

| ID | Area | Severity | Finding | Evidence | Recommendation |
|---|---|---|---|---|---|
| F1 | {area} | {severity} | {what is wrong} | {where it shows} | {change} |

Areas to cover: architecture fit, agent loop and state, orchestration, memory and retrieval, tools and permissions, security, failure handling, observability, deployment, cost, evaluation.

## 5. Security Review

| Control | Status | Notes |
|---|---|---|
| Untrusted content sources identified and treated as data | {present / partial / missing} | {notes} |
| Tool authorization enforced in code | {status} | {notes} |
| Least privilege per agent and tool | {status} | {notes} |
| Credentials kept out of prompts, memory and logs | {status} | {notes} |
| Human approval for sensitive actions | {status} | {notes} |
| Budgets and execution limits enforced in code | {status} | {notes} |

## 6. Evaluation Readiness

- **Success metrics defined**: {yes / partly / no}
- **Test set exists and covers adversarial and escalation cases**: {yes / partly / no}
- **Release gated on evaluation**: {yes / no}

## 7. Recommendations

| Priority | Change | Addresses | Effort |
|---|---|---|---|
| 1 | {change} | {finding IDs} | {small / medium / large} |

## 8. Open Questions

- {question for the team}
