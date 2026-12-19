# Contributing to OZNE Agents AI

Thank you for helping improve AI Agents Architect (`ozne-agents-ai`). This guide explains how the project is organized, how to make a change and what a change needs before it is merged.

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in [SECURITY.md](SECURITY.md), not in public issues.

## Ways to Contribute

- Report incorrect, outdated or unsafe guidance in the skill.
- Propose or improve references, templates and worked examples.
- Add behaviour eval cases that show where the skill gives poor advice.
- Improve the install script, eval runner or tests.

For anything larger than a small fix, open an issue first to agree on the approach.

## Project Layout

| Path | Contents |
|---|---|
| `SKILL.md` | Entry point and single source of truth for the workflow, Review Mode and output structure |
| `references/` | Specialized knowledge, loaded on demand |
| `templates/` | Deliverable templates |
| `examples/` | Worked scenarios, from a hybrid workflow to a justified multi-agent system |
| `evals/` | Behaviour and benchmark cases (`cases.json`) |
| `benchmark/` | Rubric, judge prompt and defaults for the baseline-versus-skill benchmark; results are git-ignored |
| `scripts/` | `install.mjs`, `run-evals.mjs`, `benchmark.mjs`, `check-sources.mjs`, `check-links.mjs` and shared code in `scripts/lib/` |
| `tests/` | Structural, installer, eval-grader, benchmark and link-checker tests |
| `docs/` | Guides for the benchmark and for source maintenance |
| `package.json` | npm scripts only; the project has no dependencies |
| `CLAUDE.md` | Instructions for contributors working with Claude Code |

## Development Setup

You need Git and Node.js (CI runs Node.js 22, 24 and 26). There are no dependencies to install.

```bash
git clone https://github.com/EnzoSaretti/ozne-agents-ai.git ozne-agents-ai
cd ozne-agents-ai
node --test                       # all tests, never calls Claude and needs no internet
npm run check:sources             # offline check of the Sources sections
node scripts/install.mjs          # install your working copy into ~/.claude/skills/ozne-agents-ai
node scripts/install.mjs --check  # confirm the installed copy matches your working copy
```

Start a new Claude Code session after installing so the updated skill is loaded.

## Content Guidelines

- **Simplest architecture first.** Guidance and examples must never recommend agents or multiple agents where a workflow or a single agent meets the requirements. A multi-agent example must state which simpler options failed and why.
- **Single source of truth.** `SKILL.md` defines the workflow and output structure; other files link to it instead of restating it. Keep `SKILL.md` short and move detail into `references/`.
- **No unsupported claims.** Do not state provider prices, limits, model capabilities or framework features as fixed facts. Hedge them and point to the official documentation. Every factual claim about the outside world (research findings, specifications, framework status) must be supported by a source you have read; engineering recommendations need no source. Each file in `references/` ends with a `## Sources` section: a `Last verified: <Month> <Year>.` line, then entries in the form `- [Title](https://...): what it supports.` Prefer original papers, official specifications and documentation, and engineering posts from providers or maintainers. Update the date when you re-check the sources.
- **Provider and framework neutral content.** Compare options against requirements; do not favor a vendor. This is neutrality of the guidance: the skill itself is a Claude Code skill, and the project does not claim it runs in other coding agents or inside the frameworks it discusses.
- **Security by design.** Examples must treat untrusted content as data, follow least privilege and show where humans approve sensitive actions. Do not overstate how safe a design is.
- **English, consistent terminology.** Use the terms already used in `SKILL.md` and `references/`.
- **Illustrative figures are labeled.** Numbers in examples are marked as illustrative, never presented as measured results.

## Making a Change

1. Create a branch from `main`.
2. Make the change. If it changes how the skill should behave, add or update a case in `evals/cases.json`.
3. Run `node --test` and make sure every test passes.
4. Add an entry under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
5. Open a pull request describing what changed, why, and how you verified it.

### Sources

A change to a reference's `## Sources` section needs `npm run check:sources` to pass. `npm run check:links` needs the network and only reports; see [docs/sources-maintenance.md](docs/sources-maintenance.md) for how to read it and how to update a source.

### Benchmark

`npm run benchmark` compares answers with and without the skill and consumes Claude usage; see [docs/benchmark.md](docs/benchmark.md). When you add an eval case, also fill its `benchmark` block (key requirements taken from the problem, and disqualifying errors); never name the skill in a prompt. Use `npm run benchmark:dry-run` to check a change without calling Claude. Do not commit benchmark results.

### Behaviour Evals

`node scripts/run-evals.mjs` sends each case to Claude through `claude -p` and consumes your Claude usage; a full run of the original 12 cases cost about 8 US dollars in December 2026, and the case set has since grown. Use `--dry-run` to preview and `--case <id>` to run a single case. Running evals is encouraged for changes to `SKILL.md`, `references/architecture-selection.md` or the examples, but it is not required for every pull request. If you ran them, include the pass count in the pull request.

## Pull Request Checklist

- [ ] `node --test` passes.
- [ ] New or moved files are linked from `SKILL.md` where they belong (the tests check this).
- [ ] No duplicated guidance; links used instead.
- [ ] Claims about external technologies are hedged or sourced.
- [ ] CHANGELOG updated.
- [ ] Eval cases added or updated if behaviour changed.
- [ ] Wording stays accurate: recommendations are "production-oriented"; do not claim a design is production-ready, guaranteed or fully secure.

## Commit Messages

Use a short imperative subject line (for example "Add RAG evaluation checklist"), a blank line, then a body explaining what changed and why.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
