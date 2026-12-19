# Agent Interoperability

How agents and tools from different systems talk to each other: when a protocol is needed, how MCP and A2A differ, and the security controls that apply at each boundary.

## Decide First: Is a Protocol Needed?

- **Inside one system you own**, use plain function calls, queues or a workflow engine. A protocol adds a network boundary, authentication and failure modes you do not need.
- **Connecting an agent to tools and data**, use direct APIs or MCP (see [tools-and-integrations.md](tools-and-integrations.md)).
- **Connecting to an agent run by another team or vendor**, with its own lifecycle and its own context, an agent-to-agent protocol such as A2A can be justified. In this project's recommendation, this is the only case where the extra layer pays for itself.

A protocol does not change the architecture level. If code decides when to call the remote agent, it is a tool-like integration (rung 3 or 4). If the local agent decides at runtime whether and what to delegate, it is a multi-agent design (rung 5) and needs the justification required in [architecture-selection.md](architecture-selection.md).

A "remote agent" boundary is also a trust boundary: the other side is a separate system with its own prompts, tools and failure modes. Treat what it returns as untrusted data.

## MCP and A2A Compared

| | MCP | A2A |
|---|---|---|
| Connects | An agent to tools, resources and prompts | An agent to another agent, as peers |
| Typical interaction | Request and response, often stateless | Stateful tasks, possibly multi-turn |
| Unit of work | Tool call | Task with a lifecycle (including states such as working, input-required, auth-required, completed, failed) |
| Discovery | Server connection and capability negotiation | Agent Card, published at a well-known URI, in a registry or configured directly |
| Relationship | Vertical: agent uses a capability | Horizontal: agents collaborate |

A2A's own documentation describes the two as complementary: an agent uses MCP to reach its tools and A2A to reach other agents. Check the current specification versions before building; both protocols are evolving.

## A2A Concepts

- **Agent Card**: JSON describing the remote agent's identity, endpoint, capabilities, skills and the authentication schemes it requires.
- **Task**: a stateful unit of work the client creates and follows to completion.
- **Message and Part**: a turn with a role (user or agent), made of parts such as text, files or structured data.
- **Artifact**: the output of a task.
- **Transports**: JSON-RPC, gRPC and HTTP+JSON bindings exist.

## Design Rules

- **Treat the remote agent as an untrusted tool.** Validate its output against a schema, and never let it supply instructions to your agent or arguments to sensitive tools without validation.
- **Verify agent identity.** Prefer signed Agent Cards and verify the signature before trusting one. Do not pick a remote agent from a card's self-description alone.
- **Authenticate every request, over encrypted transport.** Obtain credentials out of band; do not pass credentials through the message channel, where every agent in a chain could see them.
- **Pass the least context.** Send only the data the remote agent needs for the task, not the whole conversation. Everything sent leaves your trust boundary.
- **Bound the delegation.** Set a timeout, a cost cap and a maximum delegation depth, and decide what happens when the remote task stays in an "input required" or "auth required" state with nobody to answer.
- **Keep approval in your system.** A remote agent saying an action was approved is not an approval. Sensitive actions still need your own gate, enforced in code (see [security.md](security.md)).
- **Version and test the contract.** Pin the protocol version, record the remote agent's card version in traces, and include the remote agent in your evaluation suite with injection cases.

## MCP Security Points

- Tool descriptions and annotations from a server you do not control are untrusted input; they can carry injected instructions.
- Hosts should obtain user consent before invoking tools, and show what will be sent.
- Servers must not accept tokens that were not issued for them (no token passthrough). A proxy server needs per-client consent to avoid acting as a confused deputy.
- The MCP security guidance places server-side request forgery risk on clients and authorization servers that fetch URLs a malicious server supplies (such as OAuth discovery URLs): block private and metadata address ranges and consider an egress proxy. The same controls are this project's recommendation for any server tool that fetches URLs on a model's behalf.
- Run local servers with the minimum privileges and ask for consent before starting commands.
- Request the narrowest scopes that work.

## Failure Modes

| Failure | Control |
|---|---|
| Remote agent never finishes | Timeout, cancellation and a defined fallback |
| Remote agent returns injected instructions | Schema validation; treat as data; no sensitive tools in the consuming context |
| Spoofed or swapped Agent Card | Signature verification; allow-list of known endpoints |
| Delegation loops between agents | Depth limit and a run identifier carried through every hop |
| Credential leaked through the message channel | Out-of-band credentials; redaction in logs |
| Protocol version drift | Pin versions; contract tests against the remote agent |

OWASP's Top 10 for Agentic Applications lists insecure inter-agent communication and agentic supply-chain vulnerabilities as distinct risks; review both when an architecture crosses a system boundary.

## Sources

Last verified: December 2026.

- [A2A Protocol specification](https://a2a-protocol.org/latest/specification/): concepts, transports, authentication, Agent Card signing and task states.
- [A2A agent discovery](https://a2a-protocol.org/latest/topics/agent-discovery/): well-known URI, registries, direct configuration and card security.
- [A2A and MCP](https://a2a-protocol.org/latest/topics/a2a-and-mcp/): how the two protocols relate.
- [Model Context Protocol specification](https://modelcontextprotocol.io/specification/latest): features, consent and tool-safety principles. This reference was checked against version 2026-07-28; [tools-and-integrations.md](tools-and-integrations.md) and [security.md](security.md) cite version 2025-11-25 for the points they make, so check the current version before building.
- [MCP security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices): confused deputy, token passthrough, SSRF and scope minimization.
- [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/): insecure inter-agent communication and agentic supply chain.
