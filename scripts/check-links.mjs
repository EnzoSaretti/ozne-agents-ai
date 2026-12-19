#!/usr/bin/env node
// Checks that the URLs in the "## Sources" sections still respond. It reports; it never edits files.
//
// Usage (from the repository root):
//   node scripts/check-links.mjs                      check every source URL, write reports/link-check/
//   node scripts/check-links.mjs --file references/security.md   check one reference
//   node scripts/check-links.mjs --out <dir>          write the reports somewhere else
//   node scripts/check-links.mjs --timeout <ms> --retries <n>
//   node scripts/check-links.mjs --strict             also fail on domains that did not resolve
//
// Exit codes: 0 no confirmed problem (inconclusive, unreachable and moved links do not fail the check);
//             1 at least one broken (404/410) or invalid link (with --strict, also unreachable); 2 usage error.
// See docs/sources-maintenance.md for how to read the results.

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkEntries, renderLinkReport } from './lib/links.mjs';
import { collectSources } from './lib/sources.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function main(argv) {
  let opts;
  try {
    opts = parseArgs({
      args: argv,
      options: { file: { type: 'string' }, out: { type: 'string' }, timeout: { type: 'string' }, retries: { type: 'string' }, strict: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
      allowPositionals: false,
    }).values;
  } catch (err) {
    console.error(`Error: ${err.message}`);
    return 2;
  }
  if (opts.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 16).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return 0;
  }
  const config = JSON.parse(readFileSync(join(ROOT, 'scripts', 'link-check.config.json'), 'utf8'));
  const num = (v, name) => {
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} must be a non-negative integer`);
    return n;
  };
  let entries = collectSources(ROOT);
  if (opts.file) {
    entries = entries.filter((e) => e.file === opts.file.replace(/\\/g, '/'));
    if (!entries.length) { console.error(`Error: no source links found for ${opts.file}`); return 2; }
  }
  const options = { ...config, timeoutMs: num(opts.timeout, 'timeout') ?? config.timeoutMs, retries: num(opts.retries, 'retries') ?? config.retries };
  console.log(`Checking ${new Set(entries.map((e) => e.url)).size} unique URL(s) from ${entries.length} source entries (timeout ${options.timeoutMs} ms, up to ${options.retries} retries). Bodies are never downloaded.`);

  const checkedAt = new Date().toISOString();
  const outcome = await checkEntries(entries, options);
  const markdown = renderLinkReport(outcome, { checkedAt });
  const outDir = resolve(opts.out ?? join(ROOT, 'reports', 'link-check'));
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'link-check.json'), `${JSON.stringify({ checkedAt, summary: outcome.summary, rows: outcome.rows }, null, 2)}\n`);
  writeFileSync(join(outDir, 'link-check.md'), markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);

  const s = outcome.summary;
  console.log(`ok ${s.ok}, moved ${s.moved}, broken ${s.broken}, unreachable ${s.unreachable}, invalid ${s.invalid}, inconclusive ${s.inconclusive}, ignored ${s.ignored}`);
  if (!s.networkReachable) console.log('No URL returned an HTTP response: the network seems unavailable, so nothing is reported as broken.');
  for (const r of outcome.rows.filter((x) => !['ok', 'ignored'].includes(x.result))) {
    console.log(`${r.result.padEnd(12)} ${r.file}:${r.line}  ${r.url}  ${r.status ? `HTTP ${r.status}` : (r.error ?? '')}`);
  }
  console.log(`Reports: ${join(outDir, 'link-check.md')} and link-check.json`);
  return (opts.strict ? s.strictFailing : s.failing) ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
  });
}

export { main };
