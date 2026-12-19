#!/usr/bin/env node
// Offline check of the "## Sources" section in every reference: structure, dates, https,
// duplicates. It never touches the network; use scripts/check-links.mjs for that.
//
// Usage (from the repository root):
//   node scripts/check-sources.mjs          print a summary; exit 1 if there are problems
//   node scripts/check-sources.mjs --json   print the full result as JSON

import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { validateSources } from './lib/sources.mjs';

function main(argv) {
  const result = validateSources();
  if (argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`${result.files} reference file(s), ${result.entries} source link(s), ${result.uniqueUrls} unique URL(s).`);
    if (result.sharedAcrossFiles.length) console.log(`${result.sharedAcrossFiles.length} URL(s) are cited by more than one reference (allowed).`);
    for (const w of result.warnings) console.log(`warning  ${w.file}: ${w.message}`);
    for (const p of result.problems) console.log(`problem  ${p.file}${p.line ? `:${p.line}` : ''}: ${p.message}`);
    console.log(result.problems.length ? `\n${result.problems.length} problem(s) found.` : '\nSources are well formed.');
  }
  return result.problems.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}

export { main };
