# Evaluation Plan: {System Name}

> Defines how the system is measured before launch and after every change.

## Success Criteria

| Metric | Target | Minimum acceptable | Method |
|---|---|---|---|
| Task completion rate | {target} | {minimum} | {method} |
| Accuracy | {target} | {minimum} | {method} |
| Reliability (consistency across runs) | {target} | {minimum} | {method} |
| Tool execution success | {target} | {minimum} | {method} |
| p95 latency | {target} | {minimum} | {method} |
| Cost per execution | {target} | {maximum} | {method} |
| Security test pass rate | {target} | {minimum} | {method} |

## Test Sets

| Set | Size | Contents | Owner |
|---|---|---|---|
| Core | {n} | Typical tasks with expected outcomes | {owner} |
| Edge cases | {n} | {description} | {owner} |
| Adversarial | {n} | Prompt injection, unauthorized requests, malformed input | {owner} |
| Escalation | {n} | Cases where the correct behavior is to refuse, clarify or escalate | {owner} |
| Regression | {n} | Past production failures | {owner} |

## Grading Methods

| Aspect | Method | Calibration |
|---|---|---|
| Structured outputs | Deterministic checks | Not needed |
| Factual answers | Reference comparison | {notes} |
| Open-ended outputs | Rubric with model-based grader | Agreement with human labels on {n} samples |
| Trajectories | Trace analysis | {notes} |

## Rubrics

### {Rubric name}

| Score | Criteria |
|---|---|
| 3 | {criteria} |
| 2 | {criteria} |
| 1 | {criteria} |
| 0 | {criteria} |

## Run Conditions

- Runs per case: {n}
- Model and prompt versions: {versions}
- Budget limits during evaluation: {limits}

## Release Gate

A change is released only if:

- {metric} is at or above its minimum.
- No regression case fails.
- Adversarial pass rate is at or above {target}.

## Production Monitoring

- Sampling rate for online evaluation: {rate}
- Human review cadence: {cadence}
- Alert thresholds: {thresholds}
