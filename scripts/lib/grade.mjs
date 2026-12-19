// Keyword-and-marker grader shared by the behaviour evals and the benchmark.
// It is a coarse signal: it reads the decision marker and checks patterns. Quality is judged elsewhere.

import { readDecision, skillWasUsed } from './claude.mjs';

/** Grade one answer. Returns { pass, checks: [{ name, pass, detail }] }. */
export function gradeOutput(caseDef, { text, toolUses = [] }) {
  const checks = [];
  checks.push({ name: 'skill used', pass: skillWasUsed(toolUses), detail: toolUses.map((t) => t.name).join(', ') || 'no tool calls' });

  const expected = caseDef.mode === 'review' ? caseDef.expected_verdicts : caseDef.expected_levels;
  const decided = readDecision(caseDef.mode, text);
  checks.push({
    name: caseDef.mode === 'review' ? 'verdict' : 'architecture level',
    pass: decided !== null && expected.includes(decided),
    detail: `got ${decided ?? 'no marker'}; expected ${expected.join(' or ')}`,
  });

  for (const pattern of caseDef.must_mention ?? []) {
    checks.push({ name: `mentions /${pattern}/`, pass: new RegExp(pattern, 'i').test(text), detail: '' });
  }
  for (const pattern of caseDef.must_not_mention ?? []) {
    checks.push({ name: `avoids /${pattern}/`, pass: !new RegExp(pattern, 'i').test(text), detail: '' });
  }
  return { pass: checks.every((c) => c.pass), checks };
}
