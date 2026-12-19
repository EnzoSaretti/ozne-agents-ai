# Memory and Context Engineering

How agents hold, retrieve and forget information. Covers short-term memory, long-term memory, retrieval-augmented generation (RAG) and context engineering.

## Context Engineering First

The context window is the agent's only working memory during a step. Most quality problems attributed to "memory" are context problems.

- Put stable instructions first and dynamic content later; this helps both clarity and prompt caching where providers support it.
- Include only what the current step needs. Irrelevant or distracting context can reduce accuracy, and every extra token adds cost.
- Give tools concise, structured results. Summarize or truncate large payloads before returning them to the model.
- Make the source of every piece of context explicit (user, tool, retrieved document, other agent) so trust can be applied correctly.
- Measure context size per step; set a budget and a strategy for when it is exceeded.

## Short-Term Memory

Scope: one task or conversation.

| Strategy | How it works | Trade-off |
|---|---|---|
| Full history | Keep every message | Simple; grows without bound |
| Sliding window | Keep the last N turns | Loses early decisions |
| Rolling summary | Periodically summarize older turns | Summaries can drop details; test them |
| Structured state | Keep a typed state object (plan, facts, open questions) updated each step | More engineering; usually the most robust option for long tasks |

For long-running agents, prefer structured state plus a short recent window.

## Long-Term Memory

Scope: across tasks, sessions or users.

Types:

- **Semantic**: facts and knowledge (product data, documentation, user preferences).
- **Episodic**: records of past runs and their outcomes.
- **Procedural**: learned instructions or playbooks.

Design questions to answer:

- What is written, by whom, and when? Writes should be deliberate, not automatic for every message.
- How is it retrieved: by key, by search, by recency?
- How is stale or wrong memory corrected or deleted?
- What personal or sensitive data is stored, for how long, and who may read it?
- How is memory isolated between users or tenants?

## Retrieval-Augmented Generation

Use RAG when the agent needs knowledge that is too large, too private or too fresh for the model.

### Pipeline

1. **Ingestion**: parse, clean and split documents. Keep metadata (source, date, owner, access level).
2. **Indexing**: lexical index, vector index or both. Combining both (hybrid retrieval) often retrieves better than either alone; one provider reported fewer retrieval failures from combining embeddings with lexical search (BM25) and fewer still after adding re-ranking. Measure on your own data.
3. **Retrieval**: query rewriting where useful, metadata filters (including access control), top-k selection.
4. **Re-ranking**: optional second-stage ranking to improve precision.
5. **Generation**: answer grounded in retrieved passages, with citations.

### Design Decisions

- **Chunking**: by document structure (headings, sections) before falling back to fixed sizes.
- **Access control**: filter by the requesting user's permissions at retrieval time, not after generation.
- **Freshness**: define re-indexing frequency and how deletions propagate.
- **Grounding**: instruct the model to say when retrieved content does not answer the question.

### Agentic Retrieval

Instead of one retrieval per query, expose search as a tool so the agent can reformulate queries and search iteratively. Bound the number of searches per task.

### RAG Evaluation

Evaluate retrieval and generation separately:

- Retrieval: recall and precision of relevant passages against a labeled set.
- Generation: faithfulness to retrieved content, answer correctness, citation accuracy.

See [evaluation.md](evaluation.md).

## Memory in Multi-Agent Systems

Define which memory is private and which is shared, and who may write to shared memory. See the memory boundaries table in [multi-agent-patterns.md](multi-agent-patterns.md).

## Security Notes

Retrieved documents and stored memories are untrusted input: they can contain injected instructions. Treat them as data. See [security.md](security.md).

## Sources

Last verified: December 2026.

- [Anthropic, Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents): context as a limited resource, just-in-time retrieval, compaction and note-taking.
- [Liu et al., Lost in the Middle (arXiv:2307.03172)](https://arxiv.org/abs/2307.03172): accuracy depends on where relevant information sits in long contexts.
- [Shi et al., Large Language Models Can Be Easily Distracted by Irrelevant Context (arXiv:2302.00093)](https://arxiv.org/abs/2302.00093): irrelevant information lowers accuracy.
- [Anthropic, Contextual Retrieval](https://www.anthropic.com/engineering/contextual-retrieval): hybrid lexical and embedding retrieval with re-ranking, evaluated on one provider's data.
- [Anthropic, Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching): caching matches identical prompt prefixes, so stable content goes first.
