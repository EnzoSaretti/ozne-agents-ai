# Example: Invoice Processing (Hybrid Workflow)

Shows a request that sounds like it needs "an AI agent" but is best served by a mostly deterministic workflow with one model step. Figures are illustrative targets, not measured results.

## Request

> "We receive about 2,000 supplier invoices a month as PDFs by email. We want an AI agent that reads them, checks them against purchase orders and enters them into our ERP."

## Executive Overview

- **Recommended architecture**: hybrid workflow (rung 3). Deterministic pipeline with one model step for data extraction.
- **Key reasons**: the process order is fixed; matching against purchase orders is rule-based; only reading varied PDF layouts needs a model.
- **Main risks**: extraction errors on unusual layouts; duplicate entries in the ERP.

## Requirements Analysis

- Extract supplier, invoice number, dates, line items, totals and PO number.
- Match invoice to PO within tolerance rules defined by finance.
- Create a draft entry in the ERP; finance approves posting.
- Target: most invoices processed without manual data entry; zero duplicate postings.

## Architecture Decision

| Option | Decision |
|---|---|
| Deterministic only | Rejected: invoice layouts vary too much for templates. |
| Single LLM call | Used for extraction only. |
| **Hybrid workflow** | **Selected**: fixed steps, one model step, rules for matching. |
| Single agent with tools | Rejected: no step requires the model to choose what to do next. |
| Multi-agent | Rejected: no context, permission or parallelism need. |

## Design

```mermaid
flowchart LR
    Mail[Mailbox] --> Fetch[Fetch PDF]
    Fetch --> Extract[Model: extract fields to schema]
    Extract --> Validate[Validate schema and totals]
    Validate -->|valid| Match[Rule-based PO match]
    Validate -->|invalid| Review[Human review queue]
    Match -->|matched| Draft[Create ERP draft]
    Match -->|mismatch| Review
    Draft --> Approve[Finance approves posting]
```

- **Model step**: one call with a strict output schema. Totals are recomputed in code and compared with the extracted total.
- **Idempotency**: supplier ID plus invoice number is the deduplication key checked before draft creation.
- **Human oversight**: posting to the ledger always requires finance approval.

## Security Considerations

- PDFs are untrusted input. Because the model calls no tools, injected text cannot trigger actions, but it can still change the extracted values, and a schema only checks their shape, not their truth.
- Extracted values are treated as claims: totals are recomputed, PO numbers and amounts are matched against the PO, and payee and bank details always come from the vendor master record, never from the invoice. Any mismatch goes to the review queue.
- ERP integration uses a service account limited to creating drafts.

## Evaluation Strategy

- Field-level extraction accuracy on a labeled set of past invoices across many suppliers.
- Match accuracy against finance's historical decisions.
- Review-queue rate and cost per invoice tracked in production.

## Takeaway

Calling this an "agent" would add cost and unpredictability without benefit. The model is used exactly where language understanding is needed and nowhere else.
