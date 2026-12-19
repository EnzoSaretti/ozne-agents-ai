# Agent Specification: {Agent Name}

> One per agent. Keep it short enough that an engineer can implement the agent from it.

## Purpose

{One sentence: what this agent is responsible for.}

## Scope

- **In scope**: {tasks this agent handles}
- **Out of scope**: {tasks it must refuse, return or escalate}

## Inputs

| Field | Type | Source | Trusted? |
|---|---|---|---|
| {field} | {type} | {user / system / tool / other agent} | {yes / no} |

## Outputs

| Field | Type | Description |
|---|---|---|
| status | enum: success, partial, failed, needs_human | Result status |
| {field} | {type} | {description} |

## Model

- **Model**: {model and provider}
- **Why**: {capability, cost or latency reason}
- **Fallback**: {alternative model or behavior}

## Tools

| Tool | Purpose | Risk class | Requires approval |
|---|---|---|---|
| {tool} | {purpose} | {class} | {yes / no} |

## Memory

- **Short-term**: {strategy}
- **Long-term**: {read / write access, scope}
- **Shared with**: {agents, and which data}

## Decision Logic

{How the agent decides what to do next, when it stops, and when it escalates.}

## Limits

| Limit | Value |
|---|---|
| Max iterations | {n} |
| Max tokens or cost per run | {n} |
| Timeout | {duration} |
| Max delegation depth (if it delegates) | {n} |

## Failure Handling

| Failure | Behavior |
|---|---|
| {failure} | {behavior} |

## Security

- **Permissions**: {scopes}
- **Untrusted inputs**: {sources and handling}
- **Approval gates**: {actions}

## Evaluation

| Metric | Target |
|---|---|
| {metric} | {target} |
