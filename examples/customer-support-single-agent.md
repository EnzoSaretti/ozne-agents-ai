# Example: Customer Support Assistant (Single Agent with Tools)

Shows a case where a single agent is justified and a multi-agent design is explicitly rejected. Figures are illustrative targets, not measured results.

## Request

> "Build a support agent for our online store. It should answer questions about orders, shipping and returns, look up order status and start returns. We were thinking of separate agents for orders, shipping and returns, plus a manager agent."

## Executive Overview

- **Recommended architecture**: single agent with tools (rung 4), with retrieval over the help center and human approval for refunds.
- **Key reasons**: conversations move between topics unpredictably, so the next step cannot be fixed in advance; all topics share the same customer context and fit in one agent's context.
- **Rejected**: the proposed four-agent design adds hand-offs, latency and cost without context, permission or parallelism benefits.
- **Main risks**: prompt injection through customer messages; unauthorized access to other customers' orders.

## Requirements Analysis

- Answer policy questions from the help center.
- Look up order and shipment status for the authenticated customer.
- Start returns within policy; refunds above a threshold need staff approval.
- Hand off to a human on request, on repeated failure or for complaints.

## Architecture Decision

| Option | Decision |
|---|---|
| Hybrid workflow with routing | Considered; rejected because multi-topic conversations need flexible tool use across turns. |
| **Single agent with tools** | **Selected.** |
| Multi-agent (topic agents + manager) | Rejected: topic split mirrors the org chart, not a technical need; it would duplicate customer context across agents. |

Revisit multi-agent only if evaluation shows a single agent failing because of context size or tool-selection accuracy as the tool set grows.

## Agent Specification (summary)

- **Tools**: `search_help_center` (read-only), `get_orders` (read-only, scoped to the authenticated customer), `get_shipment` (read-only), `create_return` (reversible write), `request_refund` (irreversible; runs automatically only inside a refund policy envelope enforced in code and approved by the support lead, such as an amount cap, eligible order states and a per-customer rate limit; anything outside it needs staff approval), `handoff_to_human`.
- **Limits**: bounded tool calls per turn and cost per conversation.
- **Memory**: conversation history with summarization for long chats; no long-term memory of customers beyond the existing CRM.

## Security Considerations

- Customer identity comes from the authenticated session, never from the conversation. Every order tool filters by that identity in code.
- Customer messages and help-center content are treated as data.
- Refund amounts and eligibility are validated in code against policy, regardless of what the model requests.

## Evaluation Strategy

- Resolution rate on a labeled set of historical conversations.
- Tool selection and argument accuracy from traces.
- Adversarial set: attempts to access other customers' orders, to obtain refunds outside policy and to override instructions.
- Escalation rate and customer satisfaction sampled in production.

## Takeaway

The decisive question was not "how many topics are there?" but "does any component need separate context, permissions or parallel execution?" Here, none did.
