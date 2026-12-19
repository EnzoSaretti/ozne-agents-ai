# Architecture Specification: {System Name}

> Template for substantial architecture requests. Remove sections that do not apply and say why. Replace every `{placeholder}`.

## 1. Executive Overview

- **Problem**: {one or two sentences}
- **Recommended architecture**: {rung from the complexity ladder, for example "single agent with tools"}
- **Key reasons**: {two or three bullets}
- **Main risks**: {two or three bullets}

## 2. Requirements Analysis

### Business Objectives

- {objective with a measurable target}

### Functional Requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-1 | {requirement} | {must / should / could} |

### Non-Functional Requirements

| Attribute | Target |
|---|---|
| Latency | {for example p95 under N seconds} |
| Volume | {tasks per day} |
| Cost | {maximum cost per task or per month} |
| Availability | {target} |
| Compliance | {applicable rules} |

### Users and Stakeholders

- {role}: {needs}

### Data Sources and Existing Infrastructure

- {source or system}: {access method, owner, sensitivity}

### Constraints and Assumptions

- **Constraint**: {constraint}
- **Assumption**: {assumption, and how to validate it}

## 3. Recommended Architecture

### Decision

{Selected rung and justification.}

### Alternatives Considered

| Option | Rejected because |
|---|---|
| {simpler option} | {specific requirement it fails} |

## 4. Architecture Diagram

```mermaid
flowchart LR
    User --> Entry[Entry point]
    Entry --> Agent[Agent or workflow]
    Agent --> Tools[Tools]
    Agent --> Memory[(Memory / retrieval)]
```

## 5. Technology Stack

| Layer | Recommendation | Alternative | Trade-off |
|---|---|---|---|
| Model(s) | {option} | {option} | {trade-off} |
| Orchestration | {option} | {option} | {trade-off} |
| Storage | {option} | {option} | {trade-off} |
| Observability | {option} | {option} | {trade-off} |

Items to verify: {pricing, limits, compliance terms}.

## 6. Agent Specifications

One block per agent, using [agent-spec.md](agent-spec.md). For workflows, describe each model step instead.

## 7. Data and Tool Integrations

| Tool / Integration | Purpose | Risk class | Control |
|---|---|---|---|
| {tool} | {purpose} | {read-only / reversible / irreversible / privileged} | {control} |

### Data Flow

{Describe how data moves from input to output, including where it is stored.}

### Memory Architecture

{Short-term strategy, long-term memory, retrieval design.}

### Failure Handling

| Failure | Handling |
|---|---|
| {failure} | {handling} |

## 8. Security Considerations

- **Prompt injection**: {sources of untrusted content and controls}
- **Tool authorization**: {how enforced}
- **Data exposure**: {controls}
- **Credentials**: {storage and access}
- **Least privilege**: {scopes per component}
- **Human oversight**: {actions requiring approval}
- **Resource limits**: {budgets and limits}

## 9. Implementation Roadmap

| Phase | Scope | Dependencies | Acceptance criteria |
|---|---|---|---|
| 1 | {minimal working slice} | {dependencies} | {criteria} |
| 2 | {next increment} | {dependencies} | {criteria} |

## 10. Evaluation Strategy

Summary of metrics and targets. Full plan in [evaluation-plan.md](evaluation-plan.md).

| Metric | Target | Method |
|---|---|---|
| Task completion rate | {target} | {method} |
| Cost per task | {target} | {method} |
| p95 latency | {target} | {method} |

## Production Readiness

{Monitoring, logging, alerts, rate limits, scalability, rollback and recovery. See references/production-readiness.md in the skill.}

## Open Questions

- {question, owner}
