// Tests for Sources parsing and the link checker. The link checker talks only to a
// local server on 127.0.0.1 or to fake fetch functions; no test needs the internet.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSources, validateSources, collectSources, referenceFiles } from '../scripts/lib/sources.mjs';
import { checkUrl, checkEntries, applyIgnores, isPrivateHost, renderLinkReport } from '../scripts/lib/links.mjs';

// ----- parsing and offline validation -----------------------------------------------------------

const doc = (sources) => `# Title\n\nPurpose line for the reference file.\n\n\`\`\`\nSee https://not-a-source.example/in-code\n\`\`\`\n\n## Sources\n\n${sources}`;

test('only the Sources section is parsed, and several links on one line are all found', () => {
  const parsed = parseSources(doc('Last verified: December 2026.\n\n- [A (arXiv:1)](https://a.example/x): one.\n- [B](https://b.example/y) and [C](https://c.example/z): two.\n'));
  assert.ok(parsed.hasSources && parsed.isLastSection);
  assert.equal(parsed.lastVerified.year, 2026);
  assert.deepEqual(parsed.entries.map((e) => e.url), ['https://a.example/x', 'https://b.example/y', 'https://c.example/z']);
  assert.ok(!parsed.entries.some((e) => e.url.includes('not-a-source')));
});

test('every real reference has a well-formed Sources section', () => {
  assert.ok(referenceFiles().length >= 13);
  const result = validateSources();
  assert.deepEqual(result.problems, []);
  assert.equal(collectSources().length, result.entries);
  assert.ok(result.entries >= 60);
});

test('validation reports structural problems with the file and line', () => {
  const root = mkdtempSync(join(tmpdir(), 'ozne-src-'));
  try {
    mkdirSync(join(root, 'references'));
    writeFileSync(join(root, 'references', 'a.md'), doc('Last verified: Smarch 2026.\n\n- [Dup](https://x.example/1): a.\n- [Dup again](https://x.example/1): b.\n- [Plain http](http://x.example/2): c.\n- [Trailing](https://x.example/3.): d.\n'));
    writeFileSync(join(root, 'references', 'b.md'), '# B\n\nNo sources here at all.\n');
    writeFileSync(join(root, 'references', 'c.md'), `${doc('Last verified: December 2099.\n\n- [Ok](https://ok.example/): fine.\n')}\n## After\n`);
    const { problems } = validateSources(root, { now: new Date('2026-12-19') });
    const text = problems.map((p) => `${p.file}:${p.line ?? ''} ${p.message}`).join('\n');
    assert.match(text, /a\.md.*unknown month "Smarch"/);
    assert.match(text, /a\.md:\d+ duplicate URL within the file/);
    assert.match(text, /a\.md:\d+ source URL must use https/);
    assert.match(text, /a\.md:\d+ URL ends with punctuation/);
    assert.match(text, /b\.md: missing "## Sources" section/);
    assert.match(text, /c\.md: "Last verified" is in the future/);
    assert.match(text, /c\.md: "## Sources" must be the last section/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('an old Last verified date is a warning, not a failure', () => {
  const root = mkdtempSync(join(tmpdir(), 'ozne-src-'));
  try {
    mkdirSync(join(root, 'references'));
    writeFileSync(join(root, 'references', 'a.md'), doc('Last verified: January 2024.\n\n- [Ok](https://ok.example/): fine.\n'));
    const r = validateSources(root, { now: new Date('2026-12-19') });
    assert.deepEqual(r.problems, []);
    assert.match(r.warnings[0].message, /more than 12 months ago/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ----- link checker against a local server ---------------------------------------------------

let server;
let base;
const hits = {};

before(async () => {
  server = createServer((req, res) => {
    const key = `${req.method} ${req.url}`;
    hits[key] = (hits[key] ?? 0) + 1;
    const send = (status, headers = {}) => { res.writeHead(status, headers); res.end(req.method === 'HEAD' ? undefined : 'body that must never be read'); };
    switch (req.url) {
      case '/ok': return send(200);
      case '/moved': return send(301, { location: '/ok' });
      case '/permanent': return send(308, { location: '/ok' });
      case '/temp': return send(302, { location: '/ok' });
      case '/gone': return send(404);
      case '/removed': return send(410);
      case '/head-broken': return req.method === 'HEAD' ? send(404) : send(200);
      case '/forbidden': return send(403);
      case '/limited': return send(429, { 'retry-after': '0' });
      case '/unauthorized': return send(401);
      case '/flaky': { hits.flakyTotal = (hits.flakyTotal ?? 0) + 1; return hits.flakyTotal <= 2 ? send(503) : send(200); }
      case '/loop': return send(302, { location: '/loop' });
      case '/hang': return undefined;
      default: return send(404);
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => { server.closeAllConnections?.(); server.close(); });

const opts = { allowLocalForTests: true, retries: 1, timeoutMs: 400, sleep: async () => {}, maxRedirects: 5 };
const check = (path, extra = {}) => checkUrl(`${base}${path}`, { ...opts, ...extra });

test('2xx is ok; a temporary redirect is ok; a permanent redirect is reported as moved with the new location', async () => {
  assert.equal((await check('/ok')).result, 'ok');
  const temp = await check('/temp');
  assert.deepEqual([temp.result, temp.status, temp.redirects.length], ['ok', 200, 1]);
  for (const path of ['/moved', '/permanent']) {
    const moved = await check(path);
    assert.equal(moved.result, 'moved', path);
    assert.equal(moved.finalUrl, `${base}/ok`);
  }
});

test('404 and 410 are broken, and a 404 on HEAD is confirmed with GET before it counts', async () => {
  assert.equal((await check('/gone')).result, 'broken');
  assert.equal((await check('/removed')).result, 'broken');
  const headBroken = await check('/head-broken');
  assert.equal(headBroken.result, 'ok', 'HEAD said 404 but GET works, so the link is fine');
});

test('403, 429, 401 and persistent 5xx are inconclusive, never broken', async () => {
  for (const path of ['/forbidden', '/limited', '/unauthorized']) {
    const r = await check(path);
    assert.equal(r.result, 'inconclusive', path);
  }
  assert.equal((await check('/limited')).status, 429);
});

test('a transient 5xx is retried and then succeeds', async () => {
  const r = await check('/flaky', { retries: 2 });
  assert.equal(r.result, 'ok');
  assert.ok(r.attempts >= 2, 'the first attempt failed with 503 on HEAD and GET, so a second attempt was made');
  assert.equal((await check('/gone', { retries: 2 })).attempts, 1, 'a confirmed 404 is not retried (HEAD then GET make up one attempt)');
});

test('timeouts are inconclusive and redirect loops stop', async () => {
  const t = await check('/hang', { retries: 0, timeoutMs: 150 });
  assert.equal(t.result, 'inconclusive');
  assert.match(t.error, /ETIMEDOUT|abort|timeout/i);
  const loop = await check('/loop');
  assert.equal(loop.result, 'inconclusive');
  assert.match(loop.error, /more than 5 redirects/);
});

test('response bodies are never downloaded', async () => {
  // the fake fetch proves the body is cancelled rather than read
  let cancelled = false;
  const fetchFn = async () => ({ status: 200, headers: new Headers(), body: { cancel: async () => { cancelled = true; } }, text: () => { throw new Error('body was read'); } });
  assert.equal((await checkUrl('https://docs.example/page', { fetchFn, sleep: async () => {} })).result, 'ok');
  assert.ok(cancelled);
});

// ----- safety rules -----------------------------------------------------------------------------

test('only https URLs to public hosts are requested, including after a redirect', async () => {
  let called = false;
  const fetchFn = async () => { called = true; return { status: 200, headers: new Headers() }; };
  for (const url of ['http://example.com/x', 'file:///etc/passwd', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.1.2.3/x', 'https://192.168.0.5/x', 'https://[::1]/x', 'https://169.254.169.254/latest', 'not a url']) {
    const r = await checkUrl(url, { fetchFn, sleep: async () => {} });
    assert.equal(r.result, 'invalid', url);
  }
  assert.ok(!called, 'no request is made for refused URLs');
  const redirectingFetch = async () => ({ status: 302, headers: new Headers({ location: 'https://10.0.0.5/secret' }) });
  const viaRedirect = await checkUrl('https://public.example/start', { fetchFn: redirectingFetch, sleep: async () => {} });
  assert.equal(viaRedirect.result, 'invalid');
  assert.match(viaRedirect.error, /redirect refused/);
  assert.ok(isPrivateHost('172.20.1.1') && !isPrivateHost('172.32.1.1') && !isPrivateHost('arxiv.org'));
});

// ----- DNS failures, network outages and the run summary ---------------------------------------

const dnsError = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
const entry = (url, n = 1) => ({ file: 'references/x.md', line: n, url });

test('a domain that does not resolve is reported as unreachable and is not retried', async () => {
  let calls = 0;
  const r = await checkUrl('https://gone.example/', { fetchFn: async () => { calls++; throw dnsError(); }, sleep: async () => {}, retries: 2 });
  assert.equal(r.result, 'unreachable');
  assert.equal(calls, 1);
});

test('when no URL gets any HTTP response the network is treated as down and nothing is called broken', async () => {
  const outcome = await checkEntries([entry('https://a.example/'), entry('https://b.example/', 2)], { fetchFn: async () => { throw dnsError(); }, sleep: async () => {}, perHostDelayMs: 0 });
  assert.equal(outcome.summary.networkReachable, false);
  assert.equal(outcome.summary.unreachable, 0);
  assert.equal(outcome.summary.inconclusive, 2);
  assert.equal(outcome.summary.failing, 0);
  assert.match(renderLinkReport(outcome, { checkedAt: 'now' }), /network looks unavailable/);
});

test('an unresolved domain is flagged but only fails the check in strict mode; 404 always fails', async () => {
  const fetchFn = async (url) => {
    if (url.includes('dead.example')) throw dnsError();
    return { status: url.includes('missing') ? 404 : 200, headers: new Headers() };
  };
  const outcome = await checkEntries([entry('https://ok.example/'), entry('https://dead.example/', 2), entry('https://ok.example/missing', 3)], { fetchFn, sleep: async () => {}, perHostDelayMs: 0 });
  assert.deepEqual([outcome.summary.ok, outcome.summary.unreachable, outcome.summary.broken], [1, 1, 1]);
  assert.equal(outcome.summary.failing, 1);
  assert.equal(outcome.summary.strictFailing, 2);
  const report = renderLinkReport(outcome, { checkedAt: 'now' });
  assert.match(report, /references\/x\.md:3 \| https:\/\/ok\.example\/missing \| HTTP 404 \(?.*\| broken/);
  assert.match(report, /\| unreachable \|/);
});

test('each unique URL is requested once even when several entries cite it', async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; return { status: 200, headers: new Headers() }; };
  const outcome = await checkEntries([entry('https://dup.example/a', 1), entry('https://dup.example/a', 2), entry('https://dup.example/b', 3)], { fetchFn, sleep: async () => {}, perHostDelayMs: 0 });
  assert.equal(calls, 2);
  assert.equal(outcome.rows.length, 3);
  assert.equal(outcome.summary.duplicateUrls, 1);
});

test('requests to one host are spaced out', async () => {
  const sleeps = [];
  const fetchFn = async () => ({ status: 200, headers: new Headers() });
  await checkEntries([entry('https://same.example/1'), entry('https://same.example/2', 2), entry('https://same.example/3', 3)], { fetchFn, sleep: async (ms) => { sleeps.push(ms); }, perHostDelayMs: 250, concurrency: 4 });
  assert.deepEqual(sleeps, [250, 250]);
});

test('ignore entries skip a URL until they expire, and the original URLs are untouched', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  const { toCheck, ignored, expired } = applyIgnores(['https://a.example/', 'https://b.example/'], [
    { url: 'https://a.example/', reason: 'blocks bots', expires: '2026-12-31' },
    { url: 'https://b.example/', reason: 'old', expires: '2026-01-01' },
  ], now);
  assert.deepEqual(toCheck, ['https://b.example/']);
  assert.deepEqual(ignored, [{ url: 'https://a.example/', reason: 'blocks bots' }]);
  assert.equal(expired.length, 1);
});

test('the report lists source file, URL, status, result and date', async () => {
  const fetchFn = async () => ({ status: 404, headers: new Headers() });
  const outcome = await checkEntries([entry('https://old.example/page', 7)], { fetchFn, sleep: async () => {}, perHostDelayMs: 0 }, () => new Date('2026-12-19T10:00:00Z'));
  const md = renderLinkReport(outcome, { checkedAt: '2026-12-19T10:00:00.000Z' });
  assert.match(md, /\| Source file \| URL \| Status or error \| Result \| Checked \|/);
  assert.match(md, /references\/x\.md:7 \| https:\/\/old\.example\/page \| HTTP 404 \| broken \| 2026-12-19T10:00:00\.000Z/);
});
