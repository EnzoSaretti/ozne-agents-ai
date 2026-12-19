# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `SKILL.md` for AI Agents Architect (skill name `ozne-agents-ai`): identity, core principles, seven-stage architecture workflow, Review Mode, multi-agent engineering rules, security requirements and output standards.
- `references/`: architecture selection, agent loops and state, multi-agent patterns, memory and context, tools and integrations, technology selection, security, evaluation, deployment patterns and production readiness.
- `templates/`: architecture specification, agent specification, evaluation plan and architecture review.
- `examples/`: hybrid invoice-processing workflow, RAG policy assistant, single-agent customer support assistant, supervisor-worker research system and hierarchical codebase migration.
- `tests/`: structural tests for frontmatter, skill name, required files, internal links, template sections and consistency between `CLAUDE.md` and `SKILL.md`.
- `README.md` with installation steps for macOS, Linux and Windows; `LICENSE` (MIT); `.gitignore`; `.gitattributes`; this changelog.

### Changed

- Skill name changed from `ai-agents-architect` to `ozne-agents-ai` to match the repository and installed folder name.
- `CLAUDE.md` now points to `SKILL.md` for the output structure instead of keeping a separate, diverging list.
