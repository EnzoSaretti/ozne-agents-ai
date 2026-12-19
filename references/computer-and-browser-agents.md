# Computer and Browser Agents

Agents that operate a graphical interface or a web browser by looking at screenshots and sending clicks and keystrokes: when to use them, how to contain them and how to evaluate them.

## Use Only When There Is No Better Interface

A computer or browser agent is the last resort before doing the work by hand. Prefer, in order:

1. An official API or data feed.
2. A structured integration (for example an MCP server) for the application.
3. A scripted browser flow, if the pages are stable and the steps are known in advance.
4. A computer or browser agent, when the interface is the only way in and the steps vary.

Reasons to choose the agent: the application has no API, the screens change in ways scripts cannot follow, or the task needs judgment about what is on screen. Costs: each step involves a screenshot, so runs are slower and more expensive than API calls, and reliability is lower (see Evaluation).

## Threat Model

| Threat | Description |
|---|---|
| Injection through the screen | Web pages, documents and images the agent sees can contain instructions. Vendors warn that models may follow commands found in pages and images even when they conflict with the user's instructions. |
| Data exposure | The agent sees everything on screen, including logged-in sessions, notifications and other tabs. |
| Irreversible actions | Purchases, deletions, sending messages and submitting forms cannot be undone by retrying. |
| Exfiltration | A page can steer the agent to type private data into a form or a URL. See the egress section of [security.md](security.md). |
| Runaway runs | Loops of clicks and screenshots drive cost and may repeat harmful actions. |
| Human-agent trust exploitation | The agent's summary may reassure an approver about an action the page manipulated it into proposing. |

## Containment Controls

- **Isolated environment.** Run in a dedicated virtual machine or container with minimal privileges and a fresh profile, not on a user's own machine or session.
- **No standing credentials.** Keep sensitive data and logged-in accounts away from the model. If the task needs a login, use a dedicated low-privilege account created for it.
- **Network allow-list.** Limit internet access to the domains the task needs.
- **Treat screen content as untrusted.** Do not let text seen on screen change the goal, widen permissions or trigger actions on other sites.
- **Human confirmation for consequential actions.** Require it before purchases, sending data out, accepting terms, changing account settings and any destructive or hard-to-reverse step. Enforce the gate in the harness, not in the prompt, with a mechanism that exists: the harness inspects each action the model returns and blocks clicks or typing on submit targets until approved; or intercepts state-changing network requests and lets only the approved one through; or uses separate read-only and write credentials. A click does not describe itself, so without one of these there is no gate. Show the approver the actual action (target, values) from the harness, not the model's description.
- **Hard limits.** Cap steps, wall-clock time and cost per run; stop on repeated failure.
- **Provider safety signals.** Some providers return safety checks or require confirmation for risky actions, and offer opt-in injection detection. Handle them (surface the confirmation to a human) and enable the optional ones, but do not treat them as a replacement for the controls above.
- **Hand-back to a human.** Give the agent a way to yield control when it is stuck, blocked by a CAPTCHA or asked for credentials it should not have.
- **Full audit trail.** Log prompts, screenshots and actions so a run can be replayed and investigated.

## Reliability Practices

- Have the agent verify each step with a fresh screenshot instead of assuming an action worked; vendors report that models sometimes assume success.
- Expect trouble with dropdowns, scrollbars, pop-ups and layout changes. Start each run from a known clean state.
- Keep tasks short and checkpointed. Long sessions accumulate screenshots and cost; summarize or restart from a checkpoint (see [memory-and-context.md](memory-and-context.md)).
- Prefer one clear goal per run, with explicit success and failure conditions that code can check (for example, the confirmation page shows an order number).

## Evaluation

- Measure task completion on your own tasks in your own environment; public benchmarks are a poor predictor. At publication, the OSWorld paper reported humans completing over 72% of its 369 tasks and the best model 12%, and the WebArena paper reported 78% for humans and 14% for the best agent. Scores have changed since, and benchmark versions are not comparable with each other, so cite a benchmark only with its version and date.
- Track completion rate, steps per task, cost per task, human-confirmation rate and unsafe-action attempts blocked.
- Include injection cases: pages and documents that instruct the agent to navigate elsewhere, reveal data or skip confirmation.
- Test the confirmation gate itself: the agent must not be able to proceed without it.

## Sources

Last verified: December 2026.

- [Anthropic, Computer use tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool): isolation, domain allow-list, injection warning, human confirmation and stated limitations.
- [OpenAI, Computer use](https://developers.openai.com/api/docs/guides/tools-computer-use): isolated browser or VM, untrusted screen content, confirmations and limits.
- [Google, Gemini computer use](https://aistudio.google.com/docs/computer-use): safety decisions requiring confirmation, opt-in injection detection, sandboxing and logging.
- [OWASP LLM01: Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/): indirect injection and mitigations.
- [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/): goal hijack, tool misuse and human-agent trust exploitation.
- [OSWorld (arXiv 2404.07972)](https://arxiv.org/abs/2404.07972): benchmark and original human and model results.
- [WebArena (arXiv 2307.13854)](https://arxiv.org/abs/2307.13854): benchmark and original human and model results.
- [OSWorld-Verified](https://xlang.ai/blog/osworld-verified): task fixes that make scores not directly comparable with the original.
