# Security Policy

## Supported Versions

Security fixes are made on the latest release and on `main`. Older releases are not patched; update to the latest release.

## What to Report

This project contains guidance for designing AI agent systems plus Node.js scripts (an installer, an eval runner, a benchmark runner and source and link checkers). Please report:

- **Unsafe guidance**: advice in `SKILL.md`, `references/`, `templates/` or `examples/` that would lead people to build an insecure system, for example a missing threat, a control that does not work, or an example that overstates its own safety.
- **Script vulnerabilities**: problems in anything under `scripts/`, for example writing or deleting files outside the intended folder, running commands with unintended permissions, `scripts/check-links.mjs` contacting hosts it should refuse (private or local addresses, non-https URLs), or `scripts/benchmark.mjs` giving the model more tools than documented.
- **Skill-level risks**: content in the skill that could be used to inject instructions into an assistant that loads it.

Out of scope: vulnerabilities in Claude Code, model providers or third-party frameworks themselves. Report those to their maintainers.

## How to Report

Report privately through GitHub's private vulnerability reporting:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe the problem, the affected files or versions, how to reproduce it and its impact.

Do not open a public issue or pull request for a vulnerability before it is fixed.

## What to Expect

The maintainers will acknowledge the report, investigate, and keep you informed through the private report. This is a volunteer project, so responses are best effort. Once a fix is released, the report may be published as a security advisory, crediting you if you wish.
