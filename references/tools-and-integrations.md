# Tools and Integrations

How to design the tools an agent calls and how to connect agents to APIs, databases and external knowledge sources.

## Tool Design Principles

- **One purpose per tool.** Prefer `search_orders` and `refund_order` over a generic `orders_api` tool.
- **Clear names and descriptions.** The model selects tools from their descriptions; write them as you would for a new engineer, including when not to use the tool.
- **Typed, validated inputs.** Define a schema; validate every argument in code before execution. Never trust the model to respect constraints described only in prose.
- **Compact, structured outputs.** Return what the next step needs. Paginate or summarize large results.
- **Actionable errors.** Error messages should tell the model what went wrong and what it can try next.
- **Idempotency.** Write operations should be safe to retry, for example through idempotency keys.
- **Small tool sets.** Providers report that tool-selection accuracy degrades as the number of available tools grows, and tool definitions consume context. Group or route tools, or load them on demand, when the set grows.

## Tool Risk Classification

Classify every tool and apply controls by class.

| Class | Examples | Default control |
|---|---|---|
| Read-only, public | Web search, public docs lookup | Allowed; also has the egress trait (see below) |
| Read-only, private | CRM lookup, internal search | Allowed within user's permissions |
| Reversible write | Create draft, add label | Allowed with logging |
| Irreversible or external write | Send email, issue refund, delete record, deploy | Human approval, or a code-enforced policy envelope approved by an accountable owner |
| Privileged | Change permissions, access credentials, run arbitrary code | Avoid; if required, sandbox and require approval |

**Egress trait.** Independently of its class, mark every tool that can send data outside the system: URL fetch, web search (the query leaves the system), webhooks, email, and any output rendered with external links or images. A tool with the egress trait must not share a context with private data and untrusted content unless the controls in [security.md](security.md) (Outbound Requests) are in place.

## Integration Types

### APIs

- Wrap each external API in a tool layer that handles authentication, rate limits, retries and response trimming.
- Never pass raw credentials to the model. The tool layer holds them.
- Respect provider rate limits with backoff and queueing.

### Databases

- Prefer purpose-built query tools (parameterized queries for known questions) over free-form SQL.
- If free-form querying is required: read-only role, row-level security, query timeouts, result-size limits, and an allow-list of tables.
- Never allow the model to issue schema changes or bulk deletes without approval.

### External Knowledge Sources

- Document stores, wikis and file systems are usually exposed through retrieval. See [memory-and-context.md](memory-and-context.md).
- Record the source of every retrieved item so answers can cite it and access can be audited.

### Code Execution

- Run in an isolated sandbox with no default network access, resource limits and a timeout.
- Treat output as untrusted.

## Model Context Protocol (MCP)

MCP is an open protocol for exposing tools, resources and prompts to AI applications through a standard client-server interface. Consider it when:

- The same tools should be reusable across several agents, applications or providers.
- Third-party systems already offer MCP servers that meet your security requirements.

Evaluate each MCP server before adoption: who maintains it, what permissions it requests, what data it can reach, and how its authentication works. An MCP server is part of your attack surface.

MCP-specific controls:

- **Treat server metadata as untrusted.** Tool names, descriptions and annotations enter the model's context; a malicious or compromised server can use them to inject instructions. The specification tells clients to treat annotations as untrusted unless the server is trusted.
- **Pin reviewed tool definitions.** A server can change its tool list after review; detect changes and re-review before the new definitions reach the agent.
- **Get authorization right.** Where a remote (HTTP) server uses authorization, follow the specification's OAuth-based flow (authorization is optional in the specification; Dynamic Client Registration is deprecated in version 2026-07-28 in favor of client ID metadata documents); validate that tokens were issued for your server, and never pass a client's token through to downstream APIs, which the specification forbids.
- Read the security best-practices page of the current MCP specification before deployment; the specification is revised periodically, so check for the latest version.

## Provider Tool-Calling

Major model providers document structured tool or function calling. Keep tool definitions in a provider-neutral form (name, description, JSON Schema for inputs) and adapt them per provider, so the architecture is not locked to one vendor. Verify current provider capabilities in their official documentation before relying on a specific feature.

## Tool Execution Monitoring

Log for every call: tool name, validated arguments (with sensitive fields redacted), result status, latency and the agent or run that called it. Track tool success rate as an evaluation metric. See [production-readiness.md](production-readiness.md).

## Sources

Last verified: December 2026.

- [MCP specification, Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools): tool definitions, list changes, error handling, untrusted annotations and human-in-the-loop guidance.
- [MCP specification, Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization): OAuth-based authorization for HTTP transports.
- [MCP specification, Security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices): audience validation and the prohibition of token passthrough.
- [Anthropic, Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents): clear descriptions, consolidated tools, compact outputs and actionable errors.
- [Anthropic, Tool search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool): tool-selection accuracy and context cost with large tool sets.
