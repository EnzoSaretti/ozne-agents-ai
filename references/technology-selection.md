# Technology Selection

How to choose models, providers and frameworks without defaulting to a single vendor. Capabilities, prices and limits change often: verify current details in official documentation before making a recommendation, and say when you have not.

## Selection Criteria

Evaluate each option against the project's actual requirements:

| Criterion | Questions |
|---|---|
| Capability | Does it meet quality targets on this project's evaluation set? |
| Tool calling and structured output | Does it support the required tool-use and output formats reliably? |
| Context size | Does the context window fit the task's working set with margin? |
| Latency | Does it meet latency targets at expected load? |
| Cost | What is the cost per task at expected volume? |
| Data handling | Where is data processed and stored? What retention and training policies apply? |
| Deployment options | Public API, cloud marketplace, private deployment, self-hosting? |
| Operational maturity | Rate limits, availability commitments, support, observability integrations? |
| Lock-in | How hard is it to switch later? |

## Model Providers

Commonly evaluated options include Anthropic Claude, OpenAI, Google Gemini and open-weight models served by the team or a hosting provider. Choose by measured results on the project's own test set, not by general reputation.

Patterns that reduce provider risk:

- Keep a thin provider-adapter layer so models can be swapped.
- Keep tool definitions in a provider-neutral schema.
- Route by task: smaller models for simple steps, larger models for hard reasoning.
- Maintain a fallback provider for critical paths where the cost of an outage justifies it.

## Orchestration Frameworks

Last reviewed: December 2026. Frameworks change quickly and most now cover several of these uses; the "known for" column is a starting point, not a limit. Check each project's current documentation and maintenance status.

| Option | Known for |
|---|---|
| Plain code with a provider SDK | Workflows and single agents; maximum control and transparency. Often the right default. |
| LangGraph | Low-level orchestration for stateful, long-running agents with durable execution. |
| CrewAI | Role-based multi-agent setups with a high-level abstraction. |
| LlamaIndex | Retrieval-heavy applications and data connectors. |
| Microsoft Agent Framework | Microsoft's agent framework for Python and .NET, which its maintainers describe as the successor to AutoGen and which provides migration guides from AutoGen and Semantic Kernel. |
| AutoGen | Conversational multi-agent patterns. The repository is archived: its README states the project is no longer maintained and will receive no security fixes, and points new users to Microsoft Agent Framework. Do not use it for new systems; plan a migration for existing ones. |
| Provider agent SDKs | Agents built closely around one provider's tooling, such as the agent SDKs offered by model providers. |

Questions before adopting a framework:

- Does it remove real work, or only hide simple code behind abstractions?
- Can you see and control the exact prompts and tool calls it produces?
- Does it support the required observability, state persistence and limits?
- How active is its maintenance, and how stable is its API?

Frameworks are optional. A clear loop over a provider SDK is often easier to test, debug and secure.

## Protocols

- **Model Context Protocol (MCP)**: standard interface for exposing tools and resources to AI applications. See [tools-and-integrations.md](tools-and-integrations.md).
- **Agent-to-agent protocols**: emerging standards for communication between agents from different systems. Evaluate maturity and adoption before depending on them.

## Storage

| Need | Options to evaluate |
|---|---|
| Task state and checkpoints | Relational database, key-value store |
| Vector search | Dedicated vector database, or vector extensions to an existing database |
| Lexical search | Search engine or database full-text search |
| Long-term memory | Same stores as above, with per-user isolation |
| Traces and logs | Observability platform, log store |

Prefer extending infrastructure the team already operates over adding new systems.

## Presenting a Recommendation

For each layer (model, orchestration, storage, observability):

1. Recommended option and the requirement it satisfies.
2. One or two alternatives and the trade-off that separates them.
3. Assumptions and items that must be verified (pricing, limits, compliance).

## Sources

Last verified: December 2026.

- [microsoft/autogen README](https://github.com/microsoft/autogen): archived status and Microsoft Agent Framework as successor.
- [microsoft/agent-framework README](https://github.com/microsoft/agent-framework): supported languages and migration guides.
- [langchain-ai/langgraph README](https://github.com/langchain-ai/langgraph): stateful agents and durable execution.
- [crewAIInc/crewAI README](https://github.com/crewAIInc/crewAI): role-based agent crews and event-driven flows.
- [run-llama/llama_index README](https://github.com/run-llama/llama_index): data connectors, indexes and retrieval.
