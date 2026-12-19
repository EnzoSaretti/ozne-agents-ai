# Production Readiness

Operational requirements for running agent systems reliably: observability, error handling, scalability, release management and cost control. For choosing where and how the system runs (serverless, workers, durable workflows, streaming), see [deployment-patterns.md](deployment-patterns.md).

## Observability

### Tracing

Capture a trace per run that links every step:

- Input, final output and status.
- Each model call: model, prompt version, token counts, latency.
- Each tool call: tool, arguments (redacted), result status, latency.
- Each delegation between agents, with parent-child relationships.

OpenTelemetry is a widely used, vendor-neutral standard for traces and metrics; many LLM observability tools can ingest or export it.

### Logging

- Structured logs (JSON) with a run ID on every entry.
- Redact credentials and personal data before logging.
- Separate audit logs (who did what, which side effects occurred) from debug logs, with different retention.

### Monitoring and Alerts

Track and alert on:

- Error rate and failure status by type.
- Latency percentiles.
- Cost per run and total spend against budget.
- Tool failure rate per tool.
- Escalation rate and approval queue length.
- Quality signals: sampled evaluation scores, user feedback.

## Error Handling

| Failure | Handling |
|---|---|
| Transient provider or API error | Retry with exponential backoff and jitter; cap retries |
| Rate limit | Backoff, queue, or route to an alternative model or provider |
| Invalid model output | Validate; retry with the validation error; fail after a cap |
| Tool failure | Return an actionable error to the agent; allow an alternative path; escalate after repeated failure |
| Budget or iteration limit reached | Stop; return a partial result marked as incomplete |
| Unrecoverable error | Fail safely: no partial side effects, clear message, alert |

Design side-effecting steps so they are idempotent or compensable, so retries never cause duplicate actions.

## Recovery

- Checkpoint task state for long-running work so runs can resume.
- Keep prompt, model and tool versions pinned per deployment so behavior can be reproduced and rolled back.
- Maintain a fallback: a simpler workflow, a different model, or a human queue.

## Access Control

- Authenticate users at the system boundary.
- Propagate the user's identity to every tool call for authorization.
- Separate environments (development, staging, production) with separate credentials and data.

See [security.md](security.md).

## Scalability

- Keep agent workers stateless; store task state externally.
- Use queues for asynchronous or long-running tasks.
- Apply concurrency limits per provider to stay within rate limits.
- Plan capacity using measured tokens per task and expected volume.

## Deployment

- Treat prompts, tool definitions and configurations as versioned code.
- Gate releases on the evaluation suite passing.
- Roll out changes gradually (canary or percentage rollout) and compare metrics against the previous version.
- Keep the ability to roll back prompt and model changes independently of application code.

## Cost Control

- Estimate cost per task: (input tokens × input price + output tokens × output price) × average model calls per task, plus tool and infrastructure costs. Use current provider pricing.
- Set per-run and per-period budgets with hard limits.
- Attribute cost by feature, customer or agent.
- Apply the optimization levers in [evaluation.md](evaluation.md).

## Human Approval Operations

- Define who approves what, response-time expectations and what happens on timeout.
- Show approvers the exact action and arguments.
- Log approvals and rejections for audit.

## Readiness Checklist

- [ ] Tracing covers model calls, tool calls and delegations.
- [ ] Logs are structured and redacted.
- [ ] Alerts defined for errors, latency, cost and tool failures.
- [ ] Retries, limits and fallbacks implemented.
- [ ] Side effects are idempotent or compensable.
- [ ] Versions pinned; rollback tested.
- [ ] Evaluation suite gates deployment.
- [ ] Budgets enforced.
- [ ] Approval workflow staffed and documented.
