# Deployment Patterns

Where and how agent systems run: request handling, background execution, durable workflows, streaming and multi-tenancy. Use this to choose a runtime topology; see [production-readiness.md](production-readiness.md) for observability, release management and cost control.

## Choosing a Runtime Topology

| Pattern | How it works | Fits | Limits |
|---|---|---|---|
| Synchronous request-response | Client calls an API; the agent runs within the request and returns the result. | Short runs (seconds), interactive features, no pauses. | Client and gateway timeouts; work is lost if the process dies mid-run. |
| Streaming response | Same as above, but tokens and progress events stream to the client. | Chat and interactive agents where perceived latency matters. | Same durability limits as synchronous; needs reconnect handling. |
| Queue plus workers | API enqueues a job; workers run the agent; the client polls or receives a notification. | Runs of minutes, bursty load, retries, rate-limit smoothing. | Needs job state storage and a way to report progress. |
| Durable workflow engine | Each step is recorded by a workflow engine that resumes runs after crashes and can wait for external events. | Long runs, human approvals, multi-step side effects, multi-agent coordination. | Added infrastructure and a programming model to learn. |
| Scheduled or batch | Runs triggered on a schedule over a set of items. | Reports, monitoring, back-office processing. | Must handle partial batch failure and re-runs. |
| Event-driven | Runs triggered by external events (new email, ticket, webhook). | Automations reacting to business events. | Duplicate and out-of-order events; needs idempotency. |

Rule of thumb: if a run can pause for a human, last longer than a client timeout, or perform several side effects, it needs a queue with persisted state or a durable workflow engine, not a single request.

## Hosting Options

| Option | Strengths | Watch out for |
|---|---|---|
| Serverless functions | Scale to zero, simple operations, pay per use. | Execution time limits per invocation; cold starts; keep runs short or split them into steps. |
| Long-running containers or VMs | No execution time limit; persistent connections; full control. | Capacity planning; idle cost; you operate scaling and updates. |
| Managed agent or workflow services | Built-in state, retries and tooling from a cloud or model provider. | Lock-in; check data residency, limits and pricing in current documentation. |

Check the current limits of the chosen platform (execution time, memory, concurrency) in its official documentation before committing to it.

## Durable Execution

Use a durable approach when runs must survive restarts or wait for external input:

- Workflow engines (for example Temporal or Azure Durable Functions) record each step and replay or resume after failure. Cloud providers offer similar managed services; check how each one persists and resumes state.
- A simpler alternative is a run table plus a queue: each step reads state, does one unit of work, writes a checkpoint and enqueues the next step.

Either way:

- Make each step idempotent; retries are normal.
- Keep model calls and tool calls as separate recorded steps so a retry does not repeat a completed side effect.
- Engines that resume by replaying history require deterministic workflow code. Model calls, tool calls and other I/O must run in the engine's side-effect steps (often called activities), and clocks and random values must come from activities or the engine's replay-safe APIs, never directly from workflow code. Check the chosen engine's documentation for its exact rules.
- Model human approvals as waiting for an external event, not as a blocked thread. See [agent-loops-and-state.md](agent-loops-and-state.md).

## Streaming to Users

- Stream model output and progress events (step started, tool called, waiting for approval) so users see activity during long runs.
- Common transports are Server-Sent Events for one-way streams and WebSockets for two-way interaction.
- Decouple the stream from execution: the run continues if the client disconnects, and the client can reconnect and fetch current state.
- Do not stream unvalidated output into places where it takes effect (for example, executing code or rendering HTML) before validation.

## Concurrency and Rate Limits

- Put a concurrency limit per model provider and per external API in front of workers.
- Queue excess work instead of failing it.
- Prioritize interactive traffic over batch traffic when both share provider quotas.
- For batch work with a deadline, estimate the required parallelism: items to process, divided by per-worker throughput and the time window. Run independent items concurrently, cap concurrency per target site or API, and leave a buffer for retries and stragglers (this is the project's recommendation, not a sourced figure).
- Decide in advance what happens when the deadline is at risk: publish a partial result with its coverage stated, rather than waiting for the slowest item.

## Multi-Tenancy

- Carry tenant and user identity through every run, tool call and storage access.
- Isolate memory, retrieval indexes or index partitions, and logs per tenant.
- Apply per-tenant budgets and rate limits so one tenant cannot exhaust shared capacity.

## Environments

- Separate development, staging and production, each with its own credentials, data and provider keys.
- Use test doubles or sandbox accounts for tools with side effects outside production.
- Run the evaluation suite in staging against production-like data before promotion.

## Selection Checklist

- [ ] Expected run duration and whether runs pause for humans.
- [ ] Number and type of side effects per run.
- [ ] Interactive, background or both.
- [ ] Peak volume and provider rate limits.
- [ ] Durability requirement: what happens if the process dies mid-run.
- [ ] Data residency and tenant isolation requirements.
- [ ] Existing infrastructure the team already operates.

## Sources

Last verified: December 2026.

- [Temporal, Workflow Definition](https://docs.temporal.io/workflow-definition): deterministic workflow code, with external calls in activities.
- [Microsoft, Durable orchestrator code constraints](https://learn.microsoft.com/en-us/azure/azure-functions/durable/durable-functions-code-constraints): replay and determinism rules for Azure Durable Functions.
- [AWS Lambda, Lambda execution environment lifecycle](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html) and [Configure Lambda function timeout](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html): cold starts and per-invocation time limits on one serverless platform.
- [MDN, Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events) and [MDN, The WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API): one-way and two-way streaming transports.
- [AWS Prescriptive Guidance, Retry with backoff pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/retry-backoff.html): idempotency for retried steps.
