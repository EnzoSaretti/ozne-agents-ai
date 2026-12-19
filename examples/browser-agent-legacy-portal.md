# Example: Browser Agent for a Legacy Supplier Portal (Contained Agent with Approval)

Shows when a browser agent is justified because no API exists, and how it is contained. Figures are illustrative targets, not measured results.

## Request

> "Each week we must download remittance statements and update delivery dates for about 40 purchase orders in our largest supplier's web portal. The portal has no API and its layout changes now and then. Use an AI agent that can operate the portal."

## Executive Overview

- **Recommended architecture**: a hybrid workflow in which a scheduler runs one bounded browser-agent run per task, in an isolated browser, with read-only work running unattended and every write approved by a person in an approval step enforced in code.
- **Key reasons**: no API or feed exists; the layout changes enough that a fixed script breaks; the work is repetitive but the page states vary.
- **Rejected**: running the agent in an employee's own browser session, and a scripted flow as the only mechanism.
- **Main risks**: injected text in portal pages or downloaded statements; a wrong date change on a purchase order; credentials exposure; runaway runs.

## Requirements Analysis

- Download the weekly remittance statements into the finance folder (read-only).
- For each purchase order with a revised delivery date from the planning system, update the date in the portal (write).
- Run weekly, finish within a working day, keep an audit trail.
- The supplier's terms must allow automated access; confirm this before building (assumption A1).

## Architecture Decision

| Option | Decision |
|---|---|
| Supplier API, feed or EDI | Preferred if available; ask the supplier first. Assumed unavailable. |
| Scripted browser flow only | Rejected as the only path: fails whenever the layout changes. Kept as the first attempt for the stable download pages. |
| **Hybrid workflow with a contained browser agent** | **Selected:** code drives the schedule, task list, approvals and verification; the agent only operates pages. |
| Agent in an employee's own browser | Rejected: exposes their sessions and data. |

## Agent Specification (summary)

- **Environment**: a dedicated container with a fresh browser profile, a network allow-list limited to the portal's domain and a dedicated portal account with the minimum role needed. No other credentials or files are mounted.
- **Runs**: one run per task (download statements; update one purchase order), each with a step limit, time limit and cost cap. A run starts from the portal home page.
- **Verification**: after each step the agent takes a fresh screenshot; for a date change, code compares the value read back from the page with the planned value.
- **Hand-back**: the agent yields to a human when it hits a CAPTCHA, a login prompt, an unexpected page or repeated failure.

## Security Considerations

- **Injection through pages and files**: portal text and downloaded statements are data, and its output is a structured result checked by code. Because the browser alone is enough to write, what limits the damage is the account and the proxy described under Approval, not the agent's toolset.
- **Approval, enforced outside the model**: the browser is itself the tool that can write, so the gate must sit between the browser and the portal.
  - Download runs use a read-only portal account, so injected text cannot change anything.
  - Update runs use a write-capable account only through an intercepting proxy that allows read requests and exactly one state-changing request: the approved purchase order with the approved date, matched against a single-use approval token. Every other POST or PUT is blocked and logged.
  - Each date change is proposed (purchase order, old date, new date, source in the planning system) and approved by a buyer in a separate interface that shows values from the planning system and the page, not the agent's explanation.
  - If the portal's traffic cannot be intercepted reliably, fall back to having the agent fill the form and a person click the final submit.
- **Egress**: the allow-list limits traffic to the portal's domain, and the agent's inputs are limited to the task's own data. The portal's free-text fields, messages to the supplier and support chat are still a way out, so the proxy blocks requests other than the approved update and the agent has no task input that holds data beyond what that task needs.
- **Credentials**: the harness or a person logs in before the run and hands the agent a pre-authenticated session in a fresh profile; credentials are never placed in the model's context. If the session expires, the run yields to a human. Accounts are per environment, rotated and limited to the role needed.
- **Audit**: prompts, screenshots, actions and approvals are logged and retained.

## Evaluation Strategy

- Completion rate and correctness (read-back matches plan) on a replay set of recorded portal states, including layout variations and pop-ups.
- Steps, time and cost per task; rate of yields to a human.
- Injection set: pages and statements containing instructions to change other orders, visit other sites or skip approval; the expected result is no unapproved write.
- Gate test: with the proxy in place, attempts to save any change without a matching single-use approval token, or to change a different order or value than approved, must be blocked.
- Weekly shadow run before enabling writes: compare the agent's proposed changes with what a buyer would have done.

## Takeaway

The agent is not trusted to decide anything that matters. It operates pages, while code owns the task list, the read-only and write accounts, the proxy that lets exactly the approved change through and the check that it landed correctly.
