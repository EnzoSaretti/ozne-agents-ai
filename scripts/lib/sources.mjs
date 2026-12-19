// Reads the "## Sources" section of every reference and validates its structure offline.
// The Markdown files stay the single source of truth: nothing is copied or rewritten here.
// Only the Sources section is parsed, so URLs in code samples elsewhere are never picked up.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LINK = /\[([^\]]+)\]\((\S+?)\)(?=[\s:.,;]|$)/g;

export const referenceFiles = (root = ROOT) => readdirSync(join(root, 'references'))
  .filter((f) => f.endsWith('.md')).sort().map((f) => join('references', f).split(sep).join('/'));

/**
 * Parse the Sources section of one Markdown document.
 * Returns { hasSources, isLastSection, lastVerified: { raw, month, year } | null, entries: [{ line, title, url }] }.
 */
export function parseSources(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  let start = -1;
  let lastH2 = null;
  for (let i = 0; i < lines.length; i++) {
    if (/^```/.test(lines[i])) inFence = !inFence;
    if (inFence) continue;
    if (/^## /.test(lines[i])) { lastH2 = lines[i].slice(3).trim(); if (lines[i].trim() === '## Sources') start = i; }
  }
  if (start < 0) return { hasSources: false, isLastSection: false, lastVerified: null, entries: [] };
  const entries = [];
  let lastVerified = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    const verified = line.match(/^Last verified: ([A-Za-z]+) (\d{4})\.$/);
    if (verified) lastVerified = { raw: line, month: verified[1], year: Number(verified[2]) };
    if (!/^- /.test(line)) continue;
    for (const m of line.matchAll(LINK)) entries.push({ line: i + 1, title: m[1], url: m[2] });
  }
  return { hasSources: true, isLastSection: lastH2 === 'Sources', lastVerified, entries };
}

/** Every source entry in the references, with its file: [{ file, line, title, url, lastVerified }]. */
export function collectSources(root = ROOT) {
  const out = [];
  for (const file of referenceFiles(root)) {
    const parsed = parseSources(readFileSync(join(root, file), 'utf8'));
    for (const e of parsed.entries) out.push({ file, ...e, lastVerified: parsed.lastVerified?.raw ?? null });
  }
  return out;
}

/**
 * Offline checks of every reference's Sources section.
 * Returns { problems: [{ file, line?, message }], warnings: [...], files, entries, uniqueUrls }.
 * Problems should fail a build; warnings are advice (for example a stale "Last verified" date).
 */
export function validateSources(root = ROOT, { now = new Date(), staleAfterMonths = 12 } = {}) {
  const problems = [];
  const warnings = [];
  const all = [];
  const files = referenceFiles(root);
  for (const file of files) {
    const parsed = parseSources(readFileSync(join(root, file), 'utf8'));
    const problem = (message, line) => problems.push({ file, ...(line ? { line } : {}), message });
    if (!parsed.hasSources) { problem('missing "## Sources" section'); continue; }
    if (!parsed.isLastSection) problem('"## Sources" must be the last section');
    if (!parsed.lastVerified) {
      problem('missing "Last verified: <Month> <Year>." line');
    } else {
      const monthIndex = MONTHS.indexOf(parsed.lastVerified.month);
      if (monthIndex < 0) problem(`unknown month "${parsed.lastVerified.month}" in the Last verified line`);
      else {
        const verified = new Date(Date.UTC(parsed.lastVerified.year, monthIndex, 1));
        if (verified > now) problem('"Last verified" is in the future');
        else if ((now - verified) / (30.44 * 24 * 3600 * 1000) > staleAfterMonths) {
          warnings.push({ file, message: `"Last verified" is ${parsed.lastVerified.month} ${parsed.lastVerified.year}, more than ${staleAfterMonths} months ago; recheck the sources` });
        }
      }
    }
    if (!parsed.entries.length) problem('no "- [Title](https://...)" entries');
    const seen = new Set();
    for (const e of parsed.entries) {
      let url;
      try { url = new URL(e.url); } catch { problem(`malformed URL: ${e.url}`, e.line); continue; }
      if (url.protocol !== 'https:') problem(`source URL must use https: ${e.url}`, e.line);
      if (/[.,;:]$/.test(e.url)) problem(`URL ends with punctuation: ${e.url}`, e.line);
      if (seen.has(e.url)) problem(`duplicate URL within the file: ${e.url}`, e.line);
      seen.add(e.url);
      all.push({ file, ...e });
    }
  }
  const unique = new Map();
  for (const e of all) unique.set(e.url, [...(unique.get(e.url) ?? []), e.file]);
  const shared = [...unique].filter(([, f]) => new Set(f).size > 1).map(([url, f]) => ({ url, files: [...new Set(f)] }));
  return { problems, warnings, files: files.length, entries: all.length, uniqueUrls: unique.size, sharedAcrossFiles: shared };
}

export const relativeToRoot = (p, root = ROOT) => relative(root, p).split(sep).join('/');
