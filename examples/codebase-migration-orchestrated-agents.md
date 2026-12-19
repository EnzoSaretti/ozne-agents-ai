# Example: Large Codebase Migration (Durable Workflow with Agent Runs)

Shows how a large, multi-team job that invites a hierarchy of agents is better served by a durable workflow that runs one agent per repository, with configuration and human review doing what "manager agents" would have done. Figures are illustrative targets, not measured results.

## Request

> "We need to migrate about 200 internal services from a deprecated logging library to our new observability SDK. The services are owned by 8 teams, use 3 languages and have different build systems. We want AI to do most of the work, but every change must be reviewed by the owning team. We were picturing a coordinator agent, a team-lead agent per team and worker agents per repository."

## Executive Overview

- **Recommended architecture**: hybrid workflow (rung 3) on a durable workflow engine. Deterministic codemods do the mechanical bulk; one agent run (rung 4) per repository fixes what the codemods cannot; each change is a pull request reviewed by the owning team.
- **Key reasons**:
  - The work list (200 known repositories) and the routing (repository to owning team) are known in advance. That is data and configuration, not decisions for a model.
  - Per-team conventions, credentials and reviewers are configuration: a per-team settings file, credentials issued by the workflow, and code-owner rules in each repository.
  - Program status across 200 repositories belongs in a database and a dashboard, not in a model's context.
  - Fixing leftover call sites in an unfamiliar repository is open-ended, so an agent loop is justified inside each repository run.
- **Rejected**: the proposed three-level hierarchy (see below).
- **Main risks**: incorrect migrations that pass review; build breakage; cost across many repositories.

## Requirements Analysis

- Migrate each repository with behavior preserved (same log events and fields).
- Respect per-team conventions and per-language build systems.
- Open one pull request per repository; no direct merges.
- Track progress across all teams in one dashboard.

## Architecture Decision

| Option | Decision |
|---|---|
| Deterministic codemods only | Used for the bulk, rejected as the full solution: call sites vary too much across languages and in-house wrappers. |
| **Durable workflow with one agent run per repository** | **Selected**: code decides what runs and in which order; agents handle the open-ended fixes; configuration covers team differences. |
| Coordinator plus team-lead agents plus workers | Rejected: one agent per team mirrors the org chart, the anti-pattern named in [../references/multi-agent-patterns.md](../references/multi-agent-patterns.md). Every job the coordinator and team leads would do (assign repositories, apply team settings, track status, route reviews) is known in advance and done more reliably by code. |

Revisit only if the migration turns out to need cross-repository judgment that cannot be planned up front, for example discovering at runtime which shared libraries must change first; even then, start by adding one planning step rather than a hierarchy.

## Design

```mermaid
flowchart TD
    Inventory[(Repository inventory + team config)] --> WF[Durable workflow]
    WF -->|per repository, ordered by risk| Codemod[Run codemod in sandbox]
    Codemod --> Agent[Agent run: fix remaining call sites, build, test]
    Agent --> Gate{Build and tests pass, parity check ok?}
    Gate -->|yes| PR[Open pull request; code owners review]
    Gate -->|no, after one retry| Team[Hand to owning team with notes]
    WF --> Dash[(Status database and dashboard)]
```

### Components

- **Repository inventory and team configuration**: repository list, owning team, language, build commands, conventions file and reviewer group per team.
- **Durable workflow**: one workflow instance per repository, started in risk order with concurrency limits; resumes from its last checkpoint after a crash. Model and tool calls run as recorded side-effect steps, never in workflow code. See [../references/deployment-patterns.md](../references/deployment-patterns.md).
- **Agent run (one per repository)**: plan-then-execute loop in a sandbox with the repository checkout, the build and the test runner. It receives the team's conventions file as context and returns the result below. See [../references/agent-loops-and-state.md](../references/agent-loops-and-state.md).
- **Status database and dashboard**: updated by the workflow, not by agents.

### Agent Run Output Contract

- `status`: success, partial, failed, needs_human
- `repository`, `files_changed`, `tests_passed`, `parity_check`
- `unresolved[]`: call sites the agent could not migrate
- `cost`: tokens and compute used

### Limits

- Concurrent repositories overall and per team, sized to the build infrastructure.
- Per-repository iteration, cost and time budgets; a global budget with a hard stop.
- One retry per repository; then hand-off to the owning team with the agent's notes.

## Security Considerations

- Agent runs execute in sandboxes with access only to their repository and the package registry; no production credentials and no general internet access.
- Credentials are issued per repository by the workflow and scoped to that team's repositories; they never appear in prompts.
- Repository content (comments, READMEs) is untrusted input. The agent's only tools are the sandbox, the build and the test runner; opening the pull request is a workflow step, not an agent tool.
- The workflow can open pull requests but cannot merge; branch protection and code-owner rules enforce human review.

## Evaluation Strategy

- **Pilot**: run on a sample of repositories across all languages and teams before scaling; compare with hand-migrated references.
- **Per change**: build and tests pass; log-event parity check comparing old and new output on recorded test runs.
- **Program level**: share of pull requests merged without rework, review time per pull request, cost per repository, rollbacks after merge.

## Takeaway

Scale and many teams do not justify a hierarchy of agents. Known work lists, team settings and status tracking are configuration and code; agents belong only where the work is open-ended, and humans keep the final say on every change.
