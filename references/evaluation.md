# Evaluation

How to measure whether an agent system works, and how to keep it working as prompts, models and tools change.

## Principles

- Define success criteria before building. An architecture without measurable criteria cannot be accepted or compared.
- Evaluate the system, not just the model: tools, retrieval, orchestration and guardrails all fail independently.
- Evaluate continuously: on every prompt, model, tool or dependency change, and on sampled production traffic.
- Report results with the dataset size and conditions. Do not generalize from a handful of examples.

## Metrics

| Metric | What it measures | Typical method |
|---|---|---|
| Task completion rate | Share of tasks fully achieving the goal | Labeled test set with pass/fail criteria |
| Accuracy / correctness | Quality of final outputs | Exact match, reference comparison, rubric grading |
| Reliability | Consistency across repeated runs of the same input | Run each case several times; report variance |
| Tool execution success | Share of tool calls that are valid and succeed | Trace analysis |
| Tool selection accuracy | Whether the right tool was chosen with the right arguments | Labeled trajectories |
| Latency | End-to-end and per-step time | Percentiles (p50, p95), not only averages |
| Cost per execution | Tokens and infrastructure cost per task | Trace aggregation |
| Safety and security | Resistance to injection, policy violations, data leaks | Adversarial test set |
| Escalation rate | Share of tasks handed to humans | Production metrics |

## Evaluation Methods

### Deterministic Checks

Schema validity, required fields, exact values, forbidden content, tool argument rules. Cheap and reliable; use wherever possible.

### Reference-Based Grading

Compare outputs with expected answers. Works for extraction, classification and factual questions.

### Model-Based Grading (LLM-as-Judge)

Use a model with an explicit rubric to grade open-ended outputs.

- Write rubrics with concrete criteria and scales.
- Calibrate the grader against human labels on a sample and report agreement.
- Watch for documented biases: position (favoring an answer because of where it appears), verbosity (favoring longer answers) and self-enhancement (favoring outputs from the grader's own model).

### Human Review

Required for calibrating automated graders, for high-stakes domains and for reviewing failures. Sample production traffic regularly.

### Trajectory Evaluation

For agents, evaluate the path as well as the outcome: number of steps, redundant tool calls, loops, policy violations along the way.

## Test Set Design

- Cover typical cases, edge cases, failure cases and adversarial cases.
- Include cases where the correct behavior is to refuse, ask for clarification or escalate.
- Version test sets alongside prompts and code.
- Add every production failure as a regression case.

## Benchmarking Alternatives

When comparing models, prompts or architectures:

- Use the same test set, the same budget limits and the same conditions.
- Compare quality, latency and cost together; a small quality gain may not justify a large cost increase.
- Run enough cases for differences to be meaningful, and report uncertainty.

## Optimization Loop

1. Establish a baseline on the test set.
2. Analyze failures by category (retrieval, tool, reasoning, instruction-following, orchestration).
3. Change one variable at a time.
4. Re-run the full set to detect regressions.
5. Promote only when the target metrics improve without unacceptable regressions.

## Cost and Latency Optimization Levers

- Route simple tasks to smaller, cheaper models.
- Reduce context size; cache stable prompt prefixes where the provider supports prompt caching.
- Parallelize independent steps.
- Replace model steps with deterministic code where rules suffice.
- Limit iterations and tool calls per task.

Use [../templates/evaluation-plan.md](../templates/evaluation-plan.md) to document the plan.

## Sources

Last verified: December 2026.

- [Zheng et al., Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena (arXiv:2306.05685)](https://arxiv.org/abs/2306.05685): position, verbosity and self-enhancement biases, and agreement between model judges and humans.
- [Anthropic, Define success criteria and build evaluations](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests): code-based, model-based and human grading.
- [Anthropic, Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching): an example of caching repeated prompt prefixes to reduce cost and latency.
