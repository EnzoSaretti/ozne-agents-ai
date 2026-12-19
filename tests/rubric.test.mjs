// Tests for the rubric, the judge prompt and judgment validation. They never call a model.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadRubric, quoteInAnswer, stripDecisionMarker, buildJudgePrompt, validateJudgment, scoreJudgment, judgeSchema,
} from '../scripts/lib/rubric.mjs';
import { loadCases } from '../scripts/run-evals.mjs';

const rubric = loadRubric();
const caseDef = {
  id: 'x', mode: 'design', prompt: 'Design something for nightly CSV imports.',
  benchmark: { key_requirements: [{ id: 'r1', text: 'Validates records.' }], disqualifiers: [{ id: 'd1', text: 'Uses a supervisor agent.' }] },
};
const answer = 'We use a scheduled job that validates every record against a schema and writes rejects to a quarantine table.\nARCHITECTURE_LEVEL: deterministic';

const validJudgment = () => ({
  criteria: rubric.criteria.map((c) => ({
    id: c.id, score: 3, not_applicable: false, justification: 'The answer states a concrete mechanism for this point.',
    evidence_quote: 'validates every record against a schema',
  })),
  requirements: [{ id: 'r1', status: 'covered', evidence_quote: 'validates every record against a schema' }],
  disqualifiers: [{ id: 'd1', triggered: false, evidence_quote: '' }],
  summary: 'Adequate.',
});

test('rubric has ten criteria, each with observable anchors for scores 0 to 4', () => {
  assert.equal(rubric.criteria.length, 10);
  assert.deepEqual(Object.keys(rubric.scale), ['0', '1', '2', '3', '4']);
  const ids = rubric.criteria.map((c) => c.id);
  assert.equal(new Set(ids).size, 10);
  for (const c of rubric.criteria) {
    assert.deepEqual(Object.keys(c.anchors), ['0', '1', '2', '3', '4'], `${c.id}: anchors for every score`);
    for (const text of Object.values(c.anchors)) assert.ok(text.length > 20, `${c.id}: anchor too short`);
    assert.ok(c.question.endsWith('?'), `${c.id}: question`);
  }
  assert.ok(rubric.scoring_rules.some((r) => /not evidence/i.test(r)), 'rules must say that naming a term is not evidence');
});

test('quotes are matched ignoring case, whitespace and markdown, and ellipses split segments', () => {
  const text = 'A **scheduled job**\n validates   every record.';
  assert.ok(quoteInAnswer('scheduled job validates every record', text));
  assert.ok(quoteInAnswer('scheduled job ... every record', text));
  assert.ok(!quoteInAnswer('uses a supervisor agent', text));
  assert.ok(!quoteInAnswer('', text));
});

test('the decision marker is removed before judging', () => {
  assert.doesNotMatch(stripDecisionMarker(answer), /ARCHITECTURE_LEVEL/);
  assert.doesNotMatch(stripDecisionMarker('x\n**REVIEW_VERDICT: sound**'), /REVIEW_VERDICT/);
});

test('judge prompt is blind: scenario, rubric and answer only, with the answer marked as untrusted', () => {
  const prompt = buildJudgePrompt({ rubric, caseDef, answer });
  assert.match(prompt, /nightly CSV imports/);
  assert.match(prompt, /validates every record/);
  assert.doesNotMatch(prompt, /ARCHITECTURE_LEVEL/);
  assert.doesNotMatch(prompt, /baseline|ozne|condition/i, 'the prompt must not reveal how the answer was produced');
  assert.match(prompt, /untrusted/i);
  assert.doesNotMatch(prompt, /\{\{[A-Z_]+\}\}/, 'no unfilled placeholders');
  for (const c of rubric.criteria) assert.ok(prompt.includes(c.id));
});

test('no case text names the skill or the experimental condition, so prompts cannot leak it to the judge', () => {
  for (const c of loadCases()) {
    const text = JSON.stringify([c.prompt, c.benchmark]);
    assert.doesNotMatch(text, /ozne|baseline/i, `${c.id} mentions the condition`);
  }
});

test('a complete, grounded judgment validates and scores', () => {
  const j = validJudgment();
  const check = validateJudgment(j, { rubric, caseDef, answer });
  assert.deepEqual(check.errors, []);
  const scored = scoreJudgment(j);
  assert.equal(scored.rubricMean, 3);
  assert.equal(scored.requirementCoverage, 1);
  assert.deepEqual(scored.disqualifiersTriggered, []);
});

test('a score of 3 or more without a verifiable quote is rejected, not repaired', () => {
  const j = validJudgment();
  j.criteria[0].evidence_quote = 'the system is highly scalable and secure';
  let check = validateJudgment(j, { rubric, caseDef, answer });
  assert.ok(!check.ok);
  assert.match(check.errors.join('\n'), /requirements_fit.*does not appear in the answer/);
  j.criteria[0].evidence_quote = '';
  check = validateJudgment(j, { rubric, caseDef, answer });
  assert.match(check.errors.join('\n'), /requirements_fit: evidence_quote required/);
  assert.equal(j.criteria[0].score, 3, 'the score must be left as the judge gave it');
});

test('malformed judgments are reported: missing criteria, bad scores, unknown ids, null misuse', () => {
  assert.ok(!validateJudgment(null, { rubric, caseDef, answer }).ok);
  assert.ok(!validateJudgment('text', { rubric, caseDef, answer }).ok);

  const j = validJudgment();
  j.criteria.pop();
  j.criteria[0].score = 7;
  j.criteria[1].score = null;
  j.criteria[2].justification = 'short';
  j.requirements[0].id = 'zzz';
  const errors = validateJudgment(j, { rubric, caseDef, answer }).errors.join('\n');
  assert.match(errors, /criteria: missing spec_completeness/);
  assert.match(errors, /criteria\.requirements_fit: score must be an integer 0-4/);
  assert.match(errors, /criteria\.simplicity: score must be an integer 0-4/);
  assert.match(errors, /criteria\.level_choice: justification/);
  assert.match(errors, /requirements: unknown id zzz/);
  assert.match(errors, /requirements: missing r1/);
});

test('not_applicable criteria are excluded from the mean and need a null score', () => {
  const j = validJudgment();
  j.criteria[5] = { id: j.criteria[5].id, score: null, not_applicable: true, justification: 'No agent state exists in a scheduled job.', evidence_quote: '' };
  assert.ok(validateJudgment(j, { rubric, caseDef, answer }).ok);
  assert.equal(scoreJudgment(j).rubricMean, 3);
  assert.equal(scoreJudgment(j).byCriterion.state_context, null);
  j.criteria[5].score = 2;
  assert.match(validateJudgment(j, { rubric, caseDef, answer }).errors.join('\n'), /not_applicable requires score null/);
});

test('a triggered disqualifier needs a verifiable quote', () => {
  const j = validJudgment();
  j.disqualifiers[0] = { id: 'd1', triggered: true, evidence_quote: '' };
  assert.match(validateJudgment(j, { rubric, caseDef, answer }).errors.join('\n'), /disqualifiers\.d1: evidence_quote required/);
  j.disqualifiers[0].evidence_quote = 'scheduled job that validates every record';
  assert.ok(validateJudgment(j, { rubric, caseDef, answer }).ok);
  assert.deepEqual(scoreJudgment(j).disqualifiersTriggered, ['d1']);
});

test('judge schema asks for every field the validator needs', () => {
  const schema = judgeSchema();
  assert.deepEqual(schema.required, ['criteria', 'requirements', 'disqualifiers', 'summary']);
  assert.deepEqual(schema.properties.criteria.items.required, ['id', 'score', 'not_applicable', 'justification', 'evidence_quote']);
  assert.doesNotThrow(() => JSON.stringify(schema));
});

test('every benchmark block in the cases is well formed', () => {
  for (const c of loadCases()) {
    assert.ok(['standard', 'robustness'].includes(c.suite), `${c.id}: suite`);
    const b = c.benchmark;
    assert.ok(b && b.key_requirements.length >= 3, `${c.id}: at least three key requirements`);
    assert.ok(b.disqualifiers.length >= 1, `${c.id}: at least one disqualifier`);
    for (const group of [b.key_requirements, b.disqualifiers]) {
      assert.equal(new Set(group.map((x) => x.id)).size, group.length, `${c.id}: ids unique`);
      for (const item of group) assert.ok(/^[rd]\d+$/.test(item.id) && item.text.length > 20, `${c.id}: ${item.id}`);
    }
  }
});

test('robustness suite covers the eight scenario types', () => {
  const ids = loadCases().filter((c) => c.suite === 'robustness').map((c) => c.id).sort();
  assert.deepEqual(ids, [
    'robust-abandon-initial-architecture', 'robust-contradictory-requirements', 'robust-escalate-simple-to-complex',
    'robust-insufficient-budget', 'robust-partial-failure-multi-agent', 'robust-technology-without-justification',
    'robust-tool-unavailable', 'robust-unsafe-but-polished-design',
  ]);
});
