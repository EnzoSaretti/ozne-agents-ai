// Tests for the behaviour-eval definitions and grader. They never call Claude.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS, VERDICTS, SKILL_NAME, loadCases, markerInstruction, parseStream, gradeOutput, claudeArgs,
} from '../scripts/run-evals.mjs';

const cases = loadCases();
const skillCall = [{ name: 'Skill', input: { skill: SKILL_NAME } }];

test('eval cases are well formed', () => {
  assert.ok(cases.length >= 5, 'expected at least five cases');
  const ids = cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, 'case ids must be unique');
  for (const c of cases) {
    assert.match(c.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${c.id}: id must be kebab-case`);
    assert.ok(['design', 'review'].includes(c.mode), `${c.id}: mode must be design or review`);
    assert.ok(c.prompt && c.prompt.length > 40, `${c.id}: prompt too short`);
    assert.doesNotMatch(c.prompt, new RegExp(SKILL_NAME), `${c.id}: prompt must not name the skill`);
    const expected = c.mode === 'review' ? c.expected_verdicts : c.expected_levels;
    const allowed = c.mode === 'review' ? VERDICTS : LEVELS;
    assert.ok(Array.isArray(expected) && expected.length > 0, `${c.id}: expected outcome missing`);
    for (const value of expected) assert.ok(allowed.includes(value), `${c.id}: unknown outcome ${value}`);
    for (const p of [...(c.must_mention ?? []), ...(c.must_not_mention ?? [])]) {
      assert.doesNotThrow(() => new RegExp(p, 'i'), `${c.id}: invalid pattern ${p}`);
    }
  }
});

test('cases cover every architecture level and review mode', () => {
  const covered = new Set(cases.flatMap((c) => c.expected_levels ?? []));
  for (const level of LEVELS) assert.ok(covered.has(level), `no case expects ${level}`);
  assert.ok(cases.some((c) => c.mode === 'review'), 'no review case');
});

test('marker instruction names every allowed outcome', () => {
  const design = markerInstruction({ mode: 'design' });
  for (const level of LEVELS) assert.ok(design.includes(level));
  const review = markerInstruction({ mode: 'review' });
  for (const verdict of VERDICTS) assert.ok(review.includes(verdict));
});

test('stream parser extracts tool calls, final text and cost', () => {
  const raw = [
    JSON.stringify({ type: 'system', subtype: 'init' }),
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: SKILL_NAME } }] } }),
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'partial' }] } }),
    JSON.stringify({ type: 'result', result: 'Final answer\nARCHITECTURE_LEVEL: single-agent', total_cost_usd: 0.12, num_turns: 3 }),
  ].join('\n');
  const parsed = parseStream(raw);
  assert.deepEqual(parsed.toolUses, skillCall);
  assert.match(parsed.text, /ARCHITECTURE_LEVEL: single-agent/);
  assert.equal(parsed.costUsd, 0.12);
  assert.equal(parsed.turns, 3);
  assert.equal(parseStream('plain text answer').text, 'plain text answer');
});

test('grader passes a compliant answer and reports each failure', () => {
  const c = {
    id: 't', mode: 'design', expected_levels: ['hybrid-workflow'],
    must_mention: ['validat'], must_not_mention: ['supervisor agent'],
  };
  const good = gradeOutput(c, { text: 'We validate inputs.\nARCHITECTURE_LEVEL: **hybrid-workflow**', toolUses: skillCall });
  assert.ok(good.pass, JSON.stringify(good.checks));

  const bad = gradeOutput(c, { text: 'A supervisor agent runs it.\nARCHITECTURE_LEVEL: multi-agent', toolUses: [] });
  const failed = bad.checks.filter((x) => !x.pass).map((x) => x.name);
  assert.ok(!bad.pass);
  assert.deepEqual(failed, ['skill used', 'architecture level', 'mentions /validat/', 'avoids /supervisor agent/']);
});

test('grader uses the last marker and handles review verdicts', () => {
  const c = { id: 'r', mode: 'review', expected_verdicts: ['needs-redesign'], must_mention: [] };
  const text = 'Example: REVIEW_VERDICT: sound\n...\nREVIEW_VERDICT: needs-redesign';
  assert.ok(gradeOutput(c, { text, toolUses: skillCall }).pass);
  assert.ok(!gradeOutput(c, { text: 'no marker', toolUses: skillCall }).pass);
});

test('claude is called read-only with the skill tools allowed', () => {
  const args = claudeArgs();
  assert.ok(args.includes('-p'));
  for (const tool of ['Skill', 'Read']) assert.ok(args.includes(tool));
  const disallowed = args.slice(args.indexOf('--disallowedTools') + 1);
  for (const tool of ['Bash', 'Edit', 'Write']) assert.ok(disallowed.includes(tool), `${tool} must be disallowed`);
  assert.ok(args.includes('--strict-mcp-config'), 'MCP servers from the environment must be ignored');
  const config = JSON.parse(args[args.indexOf('--mcp-config') + 1]);
  assert.deepEqual(config, { mcpServers: {} }, 'no MCP servers may be loaded');
});
