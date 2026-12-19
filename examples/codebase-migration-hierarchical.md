# Example: Large Codebase Migration (Hierarchical Multi-Agent)

Shows when a two-level hierarchy is justified, and how human review gates and execution limits keep it controlled. Figures are illustrative targets, not measured results.

## Request

> "We need to migrate about 200 internal services from a deprecated logging library to our new observability SDK. The services are owned by 8 teams, use 3 languages and have different build systems. We want AI to do most of the work, but every change must be reviewed by the owning team."

## Executive Overview

- **Recommended architecture**: two-level hierarchy (rung 5): a migration coordinator, one team lead agent per owning team, and per-repository worker agents. Each change is delivered as a pull request reviewed by humans.
- **Key reasons**:
  - **Context isolation**: one coordinator cannot hold migration plans and status for 200 repositories; each team lead holds only its team's repositories and conventions.
  - **Permission isolation**: each team lead and its workers get credentials only for that team's repositories.
  - **Parallelism**: repositories are independent; teams' work can proceed concurrently.
- **Main risks**: incorrect migrations that pass review; build breakage; runaway cost across many repositories.

## Requirements Analysis

- Migrate each repository with behavior preserved (same log events and fields).
- Respect per-team conventions and per-language build systems.
- Open one pull request per repository; no direct merges.
- Track progress across all teams in one dashboard.

## Architecture Decision

| Option | Decision |
|---|---|
| Deterministic codemods only | Partly used: codemods handle the mechanical bulk. Rejected as the full solution because call sites vary too much across languages and wrappers. |
| Single agent run per repository, driven by a script | Considered. It works for the per-repository work but leaves per-team conventions, credentials and review routing to ad hoc scripting. Kept as the fallback if the hierarchy proves too complex. |
| Flat supervisor-worker | Rejected: one supervisor would have to hold every team's conventions and 200 repositories of status. |
| **Two-level hierarchy** | **Selected**: coordinator plus team leads plus repository workers. |

## Design

```mermaid
flowchart TD
    C[Migration coordinator] --> L1[Team lead agent: team A]
    C --> L2[Team lead agent: team B]
    C --> Ln[Team lead agent: ...]
    L1 --> W1[Repository worker]
    L1 --> W2[Repository worker]
    W1 --> PR1[Pull request]
    W2 --> PR2[Pull request]
    PR1 --> H[Owning team review]
    PR2 --> H
```

### Agents

- **Migration coordinator**: holds the global plan, migration guide and progress; assigns teams; never touches code.
- **Team lead agent**: loads its team's conventions, orders repositories by risk, starts workers, summarizes results for the coordinator.
- **Repository worker**: runs the codemod, fixes remaining call sites, runs the build and tests in a sandbox, opens a pull request with a change summary. Uses a plan-then-execute loop (see [../references/agent-loops-and-state.md](../references/agent-loops-and-state.md)).

### Communication Contract (worker to team lead)

- `status`: success, partial, failed, needs_human
- `repository`, `pull_request_url`, `files_changed`, `tests_passed`
- `unresolved[]`: call sites the worker could not migrate
- `cost`: tokens and compute used

### Limits

- Delegation depth of two; workers cannot start agents.
- Concurrent workers per team and overall, sized to the build infrastructure.
- Per-repository iteration, cost and time budgets; a global budget with a hard stop.
- Workers that fail twice on a repository hand it to the owning team with their notes.

### Deployment

Long-running, resumable work: a durable workflow (or run table plus queue) per repository, so a crashed worker resumes from its last checkpoint. See [../references/deployment-patterns.md](../references/deployment-patterns.md).

## Security Considerations

- Workers run in sandboxes with access only to their repository and the package registry; no production credentials.
- Repository content (comments, READMEs) is untrusted input; workers have no tools beyond the sandbox, the build and opening a pull request.
- Agents can open pull requests but cannot merge; branch protection enforces human review.
- Credentials are scoped per team and held by the tool layer, never placed in prompts.

## Evaluation Strategy

- **Pilot**: run on a sample of repositories across all languages before scaling; compare with hand-migrated references.
- **Per change**: build and tests pass; log-event parity check comparing old and new output on recorded test runs.
- **Program level**: share of pull requests merged without rework, review time per pull request, cost per repository, rollback count after merge.

## Takeaway

Hierarchy is justified here by scale, team-scoped permissions and parallel work, not by mirroring the org chart for its own sake. Codemods still do the mechanical bulk, and humans keep the final say on every change.
