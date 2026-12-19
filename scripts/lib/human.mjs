// Blind human rating without any external service: export shuffled, label-free answers
// and a CSV to fill in, then import the scores into the same results format the LLM judge uses.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripDecisionMarker, renderRubric } from './rubric.mjs';
import { mean } from './stats.mjs';
import { shuffle } from './benchmark.mjs';

export const blindId = (id, seed) => `item-${createHash('sha256').update(`${seed}:${id}`).digest('hex').slice(0, 8)}`;

export function csvEscape(value) {
  const s = String(value ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Parse CSV text (RFC 4180 style quotes). Returns rows of strings. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

/**
 * Write the blind rating pack to `<dir>/human/`: one Markdown file per answer, RUBRIC.md,
 * scores.csv to fill in, and key.json (item to run id) which raters must not open.
 * `items` are { record, caseDef, answer }. Returns { count, folder }.
 */
export function exportHumanPack({ dir, items, rubric, seed }) {
  const folder = join(dir, 'human');
  mkdirSync(join(folder, 'items'), { recursive: true });
  const ordered = shuffle(items, seed);
  const key = {};
  const header = ['item_id', ...rubric.criteria.map((c) => c.id), 'disqualifier_ids', 'notes'];
  const csv = [header.join(',')];
  for (const { record, caseDef, answer } of ordered) {
    const id = blindId(record.id, seed);
    key[id] = record.id;
    const disq = (caseDef.benchmark?.disqualifiers ?? []).map((d) => `- ${d.id}: ${d.text}`).join('\n') || '- (none listed)';
    const reqs = (caseDef.benchmark?.key_requirements ?? []).map((r) => `- ${r.text}`).join('\n') || '- (none listed)';
    writeFileSync(join(folder, 'items', `${id}.md`), [
      `# ${id}`, '', '## Scenario', '', caseDef.prompt, '',
      '## Requirements to look for', '', reqs, '',
      '## Disqualifying errors (list the ids in the CSV only if the answer does or recommends them)', '', disq, '',
      '## Answer to rate', '', stripDecisionMarker(answer), '',
    ].join('\n'));
    csv.push([id, ...rubric.criteria.map(() => ''), '', ''].map(csvEscape).join(','));
  }
  writeFileSync(join(folder, 'scores.csv'), `${csv.join('\n')}\n`);
  writeFileSync(join(folder, 'key.json'), `${JSON.stringify(key, null, 2)}\n`);
  writeFileSync(join(folder, 'RUBRIC.md'), [
    '# Rating instructions', '',
    'Rate each answer in `items/` against every criterion with a whole number from 0 to 4, using the anchors below.',
    'Write `NA` for a criterion that cannot apply to the scenario. Do not leave scores blank, and do not open key.json until you have finished.',
    'Score what the answer commits to, not the terms it uses: naming a technique is not evidence of quality.', '',
    '```text', renderRubric(rubric), '```', '',
  ].join('\n'));
  return { count: ordered.length, folder };
}

/**
 * Read a filled scores.csv and return { records: [{ runId, derived }], errors }.
 * Rows with any invalid score are rejected whole and reported; nothing is guessed.
 */
export function importHumanScores({ csvText, key, rubric, rater }) {
  const rows = parseCsv(csvText);
  const errors = [];
  const records = [];
  if (!rows.length) return { records, errors: ['the CSV is empty'] };
  const header = rows[0].map((h) => h.trim());
  const col = (name) => header.indexOf(name);
  const ids = rubric.criteria.map((c) => c.id);
  for (const name of ['item_id', ...ids]) if (col(name) < 0) errors.push(`missing column: ${name}`);
  if (errors.length) return { records, errors };
  for (const row of rows.slice(1)) {
    const item = (row[col('item_id')] ?? '').trim();
    const runId = key[item];
    if (!runId) { errors.push(`${item || '(blank item_id)'}: unknown item`); continue; }
    const scores = {};
    const problems = [];
    for (const id of ids) {
      const raw = (row[col(id)] ?? '').trim();
      if (/^na$/i.test(raw)) scores[id] = null;
      else if (/^[0-4]$/.test(raw)) scores[id] = Number(raw);
      else problems.push(`${id}="${raw}"`);
    }
    if (problems.length) { errors.push(`${item}: invalid score(s) ${problems.join(', ')} (use 0-4 or NA)`); continue; }
    const disqCol = col('disqualifier_ids');
    const disq = disqCol < 0 ? [] : (row[disqCol] ?? '').split(/[;,\s]+/).map((s) => s.trim()).filter(Boolean);
    records.push({
      runId,
      rater,
      derived: {
        rubricMean: mean(Object.values(scores)),
        byCriterion: scores,
        requirementCoverage: null,
        disqualifiersTriggered: disq,
      },
    });
  }
  return { records, errors };
}

export function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}
