# Example: Internal Policy Assistant (RAG Workflow)

Shows a retrieval-augmented generation system built as a fixed workflow, with permission-aware retrieval and no agent loop. Figures are illustrative targets, not measured results.

## Request

> "Employees keep asking HR and Legal the same questions about leave, expenses and compliance. We have about 3,000 policy documents, some restricted to managers or to specific countries. We want an AI agent that answers questions with sources."

## Executive Overview

- **Recommended architecture**: RAG workflow (rung 3): retrieve, then generate, with one optional query-rewrite step.
- **Key reasons**: every question follows the same path (find relevant policy text, answer from it); no step needs the model to choose tools or plan.
- **Main risks**: answers drawn from documents the employee may not see; confident answers when no policy covers the question; stale documents.

## Requirements Analysis

- Answer in natural language with citations to the exact policy sections.
- Respect document permissions by role, country and employment type.
- Say clearly when no policy answers the question, and point to the right HR or Legal contact.
- Reflect policy updates within one business day.

## Architecture Decision

| Option | Decision |
|---|---|
| Search engine only | Rejected: employees want direct answers, not a list of documents. |
| **RAG workflow** | **Selected**: fixed retrieve-then-generate path, easy to test and audit. |
| Single agent with agentic retrieval | Not needed now. Revisit if evaluation shows multi-hop questions failing (answers that need several documents combined across searches). |
| Multi-agent | Rejected: no context, permission or parallelism need. |

## Design

```mermaid
flowchart LR
    Q[Employee question] --> Auth[Resolve identity and entitlements]
    Auth --> Rewrite[Optional: rewrite query]
    Rewrite --> Retrieve[Hybrid search filtered by entitlements]
    Retrieve --> Rerank[Re-rank top passages]
    Rerank --> Generate[Model: answer only from passages, with citations]
    Generate --> Check[Validate citations exist in retrieved set]
    Check --> A[Answer or 'no policy found' with contact]
```

- **Ingestion**: documents split by heading structure; each chunk keeps document ID, section, effective date, owner and access tags.
- **Retrieval**: lexical plus vector search; access filters applied inside the query, so restricted chunks are never retrieved for unauthorized users.
- **Generation**: the model must answer only from supplied passages and return citations as structured data; code checks every citation refers to a retrieved chunk.
- **Freshness**: the document system's change events trigger re-indexing; deleted documents are removed from the index.
- **Memory**: none beyond the current question and a short follow-up window.

## Security Considerations

- Entitlements come from the identity provider, never from the question text.
- Filtering happens at retrieval time, not by asking the model to ignore restricted content.
- Policy documents are treated as data. The generation step has no tools, so injected text cannot trigger actions, but it can still distort an answer; citations let employees check the source.
- Links and images in rendered answers are limited to the intranet's domains, so injected text cannot leak data through URLs the employee's client loads.
- Questions and answers are logged with identity for audit, with retention agreed with Legal.

## Evaluation Strategy

- **Retrieval**: recall of the correct policy sections on a labeled question set built with HR and Legal.
- **Generation**: faithfulness to passages, answer correctness and citation accuracy, graded by rubric and calibrated against expert labels.
- **Access control**: test users with different entitlements must never receive restricted content; any leak fails the release.
- **Abstention**: questions with no policy answer must produce "no policy found", not a guess.

## Takeaway

RAG does not imply an agent. A fixed pipeline with strict access filters and citation checks meets the requirements and is far easier to audit than an agent that searches freely.
