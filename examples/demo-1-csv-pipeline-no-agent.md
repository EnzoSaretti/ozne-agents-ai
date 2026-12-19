# Demo 1: Do Not Build an Agent (Daily CSV Validation and Load)

Shows the skill rejecting an agent. The task is rule-based end to end, so the right answer is deterministic automation with no model in the main flow. Figures are illustrative targets, not measured results.

## Request

> "Every day suppliers drop CSV files in a storage bucket. We need to process them, validate each record, flag inconsistencies and update our database. Someone suggested an AI agent for this."

## Requirements Analysis

- **Inputs**: CSV files with a fixed, documented column layout; several files per day; files can arrive late or twice.
- **Validation**: type and format checks, required fields, value ranges, duplicate keys within a file, and references to existing master data (for example product and supplier IDs).
- **Inconsistencies**: invalid records are set aside with a machine-readable reason, never silently dropped or "fixed".
- **Output**: valid records update the database; a daily report gives counts and the rejected records.
- **Non-functional**: finish before the business day starts (illustrative: 06:00); re-running a file must not change the result; every record is accounted for; an auditor can see why any record was rejected.
- **Unknowns, assumed**: file layouts are stable and versioned by the supplier agreement; a change in layout is a coordinated change, not a daily surprise.

## Architecture Decision

| Rung | Decision |
|---|---|
| 1. Deterministic automation | **Selected.** Every step and every decision can be written as an explicit rule. |
| 2. Single LLM call | Rejected: there is no transformation that needs language understanding. |
| 3. Hybrid workflow | Rejected: no step needs a model, so a hybrid would add a model only to have one. |
| 4. Single agent | Rejected: the path is known in advance; nothing needs a model to choose the next step. |
| 5. Multi-agent | Rejected: no context, permission or parallelism need. |

### Why an agent is unnecessary

- **The rules are the specification.** A validation rule such as "quantity is an integer between 1 and 10,000" has one correct answer. A model would make it probabilistic where it must be exact.
- **Determinism is a requirement.** The same file must give the same result on every run, and a rejection must be explainable by pointing to a rule. A model's variability works against both.
- **Cost and latency.** The job is cheap and fast as code; a model per record would add cost and run time for no gain in accuracy.
- **Smaller attack surface.** With no model there is no prompt injection path through free-text columns. Cell values are data and nothing interprets them as instructions.

What would change the decision (evidence, not preference): files that arrive as free text, scanned documents or inconsistent layouts that rules cannot parse (consider rung 2 or 3 for that step only); or a rejected-records queue so large that categorizing the rejections needs judgment (consider a model step off the main path, after measuring the manual effort).

## Design

```mermaid
flowchart TD
    Sched["Scheduler: daily window"] --> List["List new files in the bucket"]
    List --> Ledger{"File hash already in the ingest ledger?"}
    Ledger -->|yes| Skip["Skip and log duplicate delivery"]
    Ledger -->|no| Schema{"Header and layout match the contract?"}
    Schema -->|no| Reject["Reject whole file to quarantine and alert owner"]
    Schema -->|yes| Parse["Parse rows into staging table"]
    Parse --> Rules["Apply validation rules per record"]
    Rules --> Valid["Valid records"]
    Rules --> Bad["Invalid records with rule id and reason"]
    Bad --> Quarantine["Quarantine table"]
    Valid --> Threshold{"Reject rate under the file threshold?"}
    Threshold -->|no| Hold["Hold file for human review, no load"]
    Threshold -->|yes| Load["Upsert into target tables in one transaction"]
    Load --> Reconcile{"read = loaded + quarantined?"}
    Reconcile -->|no| Rollback["Roll back and alert"]
    Reconcile -->|yes| Commit["Commit and record file in the ledger"]
    Commit --> Report["Daily report: counts and rejects"]
    Quarantine --> Report
```

### Components

- **Scheduler and file lister**: triggers the run and lists files; the only integration with the bucket is read access.
- **Ingest ledger**: a table of file name, content hash, status and counts. It makes re-delivery and re-runs harmless.
- **Contract check**: validates header, column count and file-level metadata against the versioned layout.
- **Staging table**: raw parsed rows, so validation and the load run in the database with set-based operations.
- **Rule set**: validation rules as versioned code or configuration, each with an ID that appears in every rejection.
- **Loader**: an idempotent upsert keyed on the business key, in one transaction per file.
- **Reconciliation and reporting**: checks the counts add up, then produces the daily report and metrics.

### Error handling

- **Bad file** (layout mismatch, unreadable): quarantine the whole file, alert the supplier owner, load nothing from it.
- **Bad records**: quarantine with rule ID and reason; the rest of the file proceeds if the reject rate is under the threshold.
- **High reject rate**: hold the file for human review; a threshold breach usually means a systemic problem, not many independent errors.
- **Database or network failure**: the transaction rolls back; the file stays unrecorded in the ledger, so the next run retries it. Retries are bounded and use backoff.
- **Late or duplicate files**: the ledger hash makes a duplicate a no-op; a late file is processed when it arrives and reported separately.
- **Run exceeds the window**: alert before the deadline using the previous runs' duration as the baseline.

## Risks

| Risk | Mitigation |
|---|---|
| A supplier changes the layout without notice | Contract check rejects the file; the alert names the supplier and the mismatch. |
| A rule is wrong or incomplete | Rules are versioned and tested against fixtures; a rule change goes through review and a replay of recent files. |
| Silent data loss | The reconciliation step makes "read = loaded + quarantined" a hard gate. |
| Over-trusting file contents | Values are validated, and typed parameters are used for all database writes, so cell values are never concatenated into SQL. |
| Duplicate loading after a crash | Ledger plus idempotent upsert; the crash test is part of the evaluation. |

## Security Considerations

- Treat file contents as untrusted input: validate type, length and encoding; use parameterized statements only; reject files over a size limit.
- Least privilege: the job's service account reads the bucket, writes to staging, quarantine and the target tables it owns, and nothing else. It cannot delete bucket objects or alter schemas.
- Credentials come from a secret store, never from the files or the repository.
- Keep the quarantine and report access-controlled; rejected records can contain personal or commercial data.
- No model is involved, so no prompt injection or model-data-exposure controls are needed for this flow. If a model step is ever added, treat its input as untrusted and re-run the security review.

## Evaluation Strategy

Acceptance criteria for calling the pipeline done (all measured with tests and drills, not assumed):

- **Correctness**: every validation rule has passing and failing fixtures; a golden-file test per supplier layout reproduces the expected loaded and quarantined sets exactly.
- **Accounting**: on every test file, read = loaded + quarantined, and no record appears in both.
- **Idempotency**: loading the same file twice, and re-running after an injected crash mid-load, leaves the database identical to a single clean run.
- **Failure drills**: bad layout, empty file, oversized file, database outage and high reject rate each produce the documented behavior and an alert.
- **Timeliness**: p95 run time over a replay of recent files stays inside the window with a stated margin (for example 50 percent, illustrative).
- **Operability**: a person who did not write the pipeline can explain from the report and the ledger why a given record was rejected.

Cost per run is infrastructure only; track it, but it is not a decision driver here.

## Takeaway

The skill's job here is to say no. The request named an agent; the requirements describe a reliable data pipeline. Keeping the model out of the main flow makes the system exact, auditable, cheap and free of an injection path, and the decision records what evidence would justify revisiting it. Compare with [invoice-processing-hybrid-workflow.md](invoice-processing-hybrid-workflow.md), where one step does need a model.
