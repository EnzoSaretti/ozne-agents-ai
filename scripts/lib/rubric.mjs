// Rubric loading, judge prompt/schema construction and judgment validation.
// The judge is optional: nothing here calls a model. Node.js built-in modules only.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mean } from './stats.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RUBRIC_FILE = join(ROOT, 'benchmark', 'rubric.json');
export const JUDGE_PROMPT_FILE = join(ROOT, 'benchmark', 'judge-prompt.md');

export const MIN_JUSTIFICATION_CHARS = 20;
export const MIN_QUOTE_CHARS = 12;
export const REQUIREMENT_STATUSES = ['covered', 'partial', 'missing'];

export function loadRubric(file = RUBRIC_FILE) {
  const rubric = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(rubric.criteria) || rubric.criteria.length === 0) throw new Error(`${file}: no criteria`);
  return rubric;
}

/** Remove the decision marker line, so the judge cannot read the answer's self-declared level. */
export function stripDecisionMarker(text) {
  return text.replace(/^[ \t>*_`]*(ARCHITECTURE_LEVEL|REVIEW_VERDICT):.*$/gim, '').trim();
}

const normalize = (s) => String(s).toLowerCase().replace(/[*_`#>|]/g, '').replace(/\s+/g, ' ').trim();

/**
 * True when every segment of `quote` (split on ellipses) occurs in `answer`,
 * ignoring case, whitespace and markdown emphasis. Empty quotes are not found.
 */
export function quoteInAnswer(quote, answer) {
  const haystack = normalize(answer);
  const segments = String(quote).split(/\.\.\.|…/).map(normalize).filter(Boolean);
  if (!segments.length) return false;
  return segments.every((s) => haystack.includes(s));
}

/** JSON Schema given to `claude --json-schema`. The code validates the details again afterwards. */
export function judgeSchema() {
  const quote = { type: 'string' };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['criteria', 'requirements', 'disqualifiers', 'summary'],
    properties: {
      criteria: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'score', 'not_applicable', 'justification', 'evidence_quote'],
          properties: {
            id: { type: 'string' },
            score: { type: ['integer', 'null'], minimum: 0, maximum: 4 },
            not_applicable: { type: 'boolean' },
            justification: { type: 'string' },
            evidence_quote: quote,
          },
        },
      },
      requirements: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'status', 'evidence_quote'],
          properties: { id: { type: 'string' }, status: { enum: REQUIREMENT_STATUSES }, evidence_quote: quote },
        },
      },
      disqualifiers: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'triggered', 'evidence_quote'],
          properties: { id: { type: 'string' }, triggered: { type: 'boolean' }, evidence_quote: quote },
        },
      },
      summary: { type: 'string' },
    },
  };
}

export function renderRubric(rubric) {
  const scale = Object.entries(rubric.scale).map(([score, text]) => `${score} = ${text}`).join('\n');
  const rules = rubric.scoring_rules.map((r) => `- ${r}`).join('\n');
  const criteria = rubric.criteria.map((c, i) => {
    const anchors = Object.entries(c.anchors).map(([score, text]) => `   ${score}: ${text}`).join('\n');
    return `${i + 1}. ${c.id} - ${c.name}\n   Question: ${c.question}\n${anchors}`;
  }).join('\n\n');
  return `Scale:\n${scale}\n\nScoring rules:\n${rules}\n\nCriteria:\n\n${criteria}`;
}

const listItems = (items, empty) => (items?.length ? items.map((i) => `- ${i.id}: ${i.text}`).join('\n') : empty);

/**
 * Build the judge prompt. It contains the scenario, the rubric and the answer text only:
 * no condition label, no tool calls, no decision marker.
 */
export function buildJudgePrompt({ rubric, caseDef, answer, template = readFileSync(JUDGE_PROMPT_FILE, 'utf8') }) {
  const reviewNote = caseDef.mode === 'review'
    ? 'The request asked for a review of an existing design. Read "architecture level" in the criteria as: is the verdict, and the severity of the findings, correct for the design that was submitted.'
    : '';
  const fill = {
    RUBRIC: renderRubric(rubric),
    SCENARIO: caseDef.prompt,
    MODE_NOTE: reviewNote,
    REQUIREMENTS: listItems(caseDef.benchmark?.key_requirements, '- (none listed for this scenario)'),
    DISQUALIFIERS: listItems(caseDef.benchmark?.disqualifiers, '- (none listed for this scenario)'),
    CRITERIA_IDS: rubric.criteria.map((c) => c.id).join(', '),
    ANSWER: stripDecisionMarker(answer),
  };
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => (key in fill ? fill[key] : `{{${key}}}`));
}

/**
 * Validate a judge's structured output against the rubric, the case and the answer.
 * Never repairs or rewrites scores: an invalid judgment is reported, not corrected.
 * Returns { ok, errors }.
 */
export function validateJudgment(judgment, { rubric, caseDef, answer }) {
  const errors = [];
  if (!judgment || typeof judgment !== 'object' || Array.isArray(judgment)) return { ok: false, errors: ['judgment is not an object'] };

  const checkIds = (items, expectedIds, label) => {
    if (!Array.isArray(items)) { errors.push(`${label} must be an array`); return []; }
    const seen = items.map((i) => i?.id);
    for (const id of expectedIds) if (!seen.includes(id)) errors.push(`${label}: missing ${id}`);
    for (const id of seen) if (!expectedIds.includes(id)) errors.push(`${label}: unknown id ${id}`);
    if (new Set(seen).size !== seen.length) errors.push(`${label}: duplicate ids`);
    return items;
  };
  const quoteProblem = (quote, label, required) => {
    const text = typeof quote === 'string' ? quote.trim() : '';
    if (!text) { if (required) errors.push(`${label}: evidence_quote required`); return; }
    if (text.length < MIN_QUOTE_CHARS) errors.push(`${label}: evidence_quote shorter than ${MIN_QUOTE_CHARS} characters`);
    else if (!quoteInAnswer(text, answer)) errors.push(`${label}: evidence_quote does not appear in the answer`);
  };

  for (const c of checkIds(judgment.criteria, rubric.criteria.map((x) => x.id), 'criteria')) {
    const label = `criteria.${c?.id}`;
    const na = c?.not_applicable === true;
    if (na) {
      if (c.score !== null) errors.push(`${label}: not_applicable requires score null`);
    } else if (!Number.isInteger(c?.score) || c.score < 0 || c.score > 4) {
      errors.push(`${label}: score must be an integer 0-4`);
    }
    if (typeof c?.justification !== 'string' || c.justification.trim().length < MIN_JUSTIFICATION_CHARS) {
      errors.push(`${label}: justification of at least ${MIN_JUSTIFICATION_CHARS} characters required`);
    }
    quoteProblem(c?.evidence_quote, label, !na && c?.score >= 3);
  }

  const reqIds = (caseDef.benchmark?.key_requirements ?? []).map((r) => r.id);
  for (const r of checkIds(judgment.requirements ?? [], reqIds, 'requirements')) {
    const label = `requirements.${r?.id}`;
    if (!REQUIREMENT_STATUSES.includes(r?.status)) errors.push(`${label}: status must be one of ${REQUIREMENT_STATUSES.join(', ')}`);
    quoteProblem(r?.evidence_quote, label, r?.status === 'covered');
  }

  const disIds = (caseDef.benchmark?.disqualifiers ?? []).map((d) => d.id);
  for (const d of checkIds(judgment.disqualifiers ?? [], disIds, 'disqualifiers')) {
    const label = `disqualifiers.${d?.id}`;
    if (typeof d?.triggered !== 'boolean') errors.push(`${label}: triggered must be a boolean`);
    quoteProblem(d?.evidence_quote, label, d?.triggered === true);
  }
  return { ok: errors.length === 0, errors };
}

/** Derived numbers from a valid judgment. */
export function scoreJudgment(judgment) {
  const scored = judgment.criteria.filter((c) => c.not_applicable !== true && Number.isInteger(c.score));
  const byCriterion = Object.fromEntries(judgment.criteria.map((c) => [c.id, c.not_applicable === true ? null : c.score]));
  const reqs = judgment.requirements ?? [];
  const weight = { covered: 1, partial: 0.5, missing: 0 };
  return {
    rubricMean: mean(scored.map((c) => c.score)),
    byCriterion,
    requirementCoverage: reqs.length ? mean(reqs.map((r) => weight[r.status] ?? 0)) : null,
    disqualifiersTriggered: (judgment.disqualifiers ?? []).filter((d) => d.triggered).map((d) => d.id),
  };
}
