// Link checking for the Sources sections, built to avoid false alarms.
//
// Safety: only https URLs taken from the Sources sections are requested; hosts that are
// localhost or private/loopback IP literals are refused; redirects are followed by hand
// (max 5, each hop checked again); response bodies are never read, only cancelled, and
// nothing remote is executed. Original URLs are never modified.
//
// Results: ok | moved | broken | unreachable | inconclusive | invalid | ignored
//   broken       HTTP 404 or 410, confirmed with a GET request after a HEAD.
//   unreachable  the domain did not resolve from this machine. It may be dead, or blocked by a proxy or
//                network policy, so it is flagged for attention but fails the check only with --strict.
//   inconclusive 401/403/429/other 4xx, 5xx, timeouts and connection errors: often bot protection
//                or a temporary outage, so they never fail the check.
//   moved        permanent redirect (301/308) to another URL; the link still works but should be updated.
//   invalid      not a well-formed https URL, or a host the checker refuses to contact.

const DEFAULTS = {
  timeoutMs: 15000, retries: 2, maxRedirects: 5, concurrency: 4, perHostDelayMs: 500, maxRetryAfterMs: 10000,
  userAgent: 'link-check/1.0 (Node.js; checks documentation links)',
};

const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));

export function isPrivateHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(':')) return h === '::1' || h === '::' || /^f[cd]/.test(h) || h.startsWith('fe80') || h.startsWith('::ffff:');
  return false;
}

const codeOf = (err) => err?.cause?.code ?? err?.code ?? (err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'ETIMEDOUT' : 'ERROR');
const DNS_CODES = new Set(['ENOTFOUND', 'EAI_NODATA', 'EAI_NONAME']);

async function request(fetchFn, url, method, opts) {
  const res = await fetchFn(url, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(opts.timeoutMs),
    headers: { 'user-agent': opts.userAgent, accept: '*/*' },
  });
  await res.body?.cancel?.().catch(() => {});
  return res;
}

/**
 * Check one URL. `fetchFn` and `sleep` are injectable for tests.
 * Returns { url, result, status, error, finalUrl, redirects, attempts }.
 */
export async function checkUrl(url, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const { fetchFn = globalThis.fetch, sleep = sleepReal, allowLocalForTests = false } = opts;
  const base = { url, result: 'inconclusive', status: null, error: null, finalUrl: null, redirects: [], attempts: 0 };

  let current;
  try { current = new URL(url); } catch { return { ...base, result: 'invalid', error: 'not a valid URL' }; }
  const refuse = (u) => {
    if (u.protocol !== 'https:' && !(allowLocalForTests && u.protocol === 'http:')) return `only https URLs are checked (got ${u.protocol})`;
    if (!allowLocalForTests && isPrivateHost(u.hostname)) return `refusing to contact private or local host ${u.hostname}`;
    return null;
  };
  const first = refuse(current);
  if (first) return { ...base, result: 'invalid', error: first };

  let attempts = 0;
  let permanentMove = false;
  const redirects = [];
  let lastError = null;
  let lastStatus = null;

  for (let hop = 0; hop <= opts.maxRedirects; hop++) {
    let res = null;
    let transient = null;
    for (let attempt = 0; attempt <= opts.retries; attempt++) {
      attempts++;
      transient = null;
      try {
        res = await request(fetchFn, current.href, 'HEAD', opts);
        // Some servers mishandle HEAD: confirm with GET before trusting an error status.
        if ([403, 404, 405, 406, 501].includes(res.status) || res.status >= 500) {
          const head = res.status;
          res = await request(fetchFn, current.href, 'GET', opts);
          if (res.status === head) res = { status: head, headers: res.headers };
        }
      } catch (err) {
        res = null;
        lastError = `${codeOf(err)}: ${err.message}`;
        transient = codeOf(err);
      }
      const retryable = transient !== null ? !DNS_CODES.has(transient) : res.status === 429 || res.status >= 500;
      if (!retryable || attempt === opts.retries) break;
      const retryAfter = res ? Number(res.headers?.get?.('retry-after')) : NaN;
      await sleep(Number.isFinite(retryAfter) ? Math.min(retryAfter * 1000, opts.maxRetryAfterMs) : 1000 * 2 ** attempt);
    }

    if (!res) {
      const dns = DNS_CODES.has(transient);
      return { ...base, result: dns ? 'unreachable' : 'inconclusive', error: lastError, finalUrl: current.href, redirects, attempts };
    }
    lastStatus = res.status;
    const location = res.headers?.get?.('location');
    if (res.status >= 300 && res.status < 400 && location) {
      let next;
      try { next = new URL(location, current); } catch { return { ...base, result: 'inconclusive', status: res.status, error: `invalid redirect location: ${location}`, redirects, attempts }; }
      redirects.push({ status: res.status, from: current.href, to: next.href });
      if (res.status === 301 || res.status === 308) permanentMove = true;
      const problem = refuse(next);
      if (problem) return { ...base, result: 'invalid', status: res.status, error: `redirect refused: ${problem}`, finalUrl: next.href, redirects, attempts };
      current = next;
      continue;
    }

    const common = { ...base, status: res.status, finalUrl: current.href, redirects, attempts };
    if (res.status >= 200 && res.status < 300) return { ...common, result: permanentMove ? 'moved' : 'ok' };
    if (res.status === 404 || res.status === 410) return { ...common, result: 'broken', error: `HTTP ${res.status}` };
    return { ...common, result: 'inconclusive', error: `HTTP ${res.status}` };
  }
  return { ...base, result: 'inconclusive', status: lastStatus, error: `more than ${opts.maxRedirects} redirects`, redirects, attempts };
}

/** Apply ignore entries ({ url, reason, expires: YYYY-MM-DD }); expired entries are returned separately and not applied. */
export function applyIgnores(urls, ignore = [], now = new Date()) {
  const active = new Map();
  const expired = [];
  for (const entry of ignore) {
    if (entry.expires && new Date(`${entry.expires}T23:59:59Z`) < now) expired.push(entry);
    else active.set(entry.url, entry);
  }
  return { toCheck: urls.filter((u) => !active.has(u)), ignored: urls.filter((u) => active.has(u)).map((u) => ({ url: u, reason: active.get(u).reason })), expired };
}

/**
 * Check many entries ({ file, line, url }). Each unique URL is requested once; hosts run in parallel
 * (up to `concurrency`) while the URLs of one host go one at a time with a pause between them.
 * Returns the per-entry rows and a summary. `fetchFn`/`sleep` are injectable.
 */
export async function checkEntries(entries, options = {}, now = () => new Date()) {
  const opts = { ...DEFAULTS, ...options };
  const sleep = opts.sleep ?? sleepReal;
  const unique = [...new Set(entries.map((e) => e.url))];
  const { toCheck, ignored, expired } = applyIgnores(unique, opts.ignore, now());

  const byHost = new Map();
  for (const url of toCheck) {
    let host = '';
    try { host = new URL(url).host; } catch { host = ''; }
    byHost.set(host, [...(byHost.get(host) ?? []), url]);
  }
  const results = new Map();
  const queue = [...byHost.values()];
  const worker = async () => {
    while (queue.length) {
      const urls = queue.shift();
      for (let i = 0; i < urls.length; i++) {
        results.set(urls[i], { ...(await checkUrl(urls[i], opts)), checkedAt: now().toISOString() });
        if (i < urls.length - 1) await sleep(opts.perHostDelayMs);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, worker));
  for (const { url, reason } of ignored) results.set(url, { url, result: 'ignored', status: null, error: reason, finalUrl: null, redirects: [], attempts: 0, checkedAt: now().toISOString() });

  const rows = entries.map((e) => ({ file: e.file, line: e.line, ...results.get(e.url) }));
  const responded = [...results.values()].filter((r) => r.status !== null).length;
  // With no HTTP response at all the network is probably unavailable: nothing can be called broken.
  const networkReachable = responded > 0 || toCheck.length === 0;
  if (!networkReachable) {
    for (const row of rows) if (row.result === 'unreachable') row.result = 'inconclusive';
  }
  const count = (r) => [...results.values()].filter((x) => (x.result === 'unreachable' && !networkReachable ? 'inconclusive' : x.result) === r).length;
  const summary = {
    entries: rows.length,
    uniqueUrls: unique.length,
    networkReachable,
    ok: count('ok'), moved: count('moved'), broken: count('broken'), unreachable: networkReachable ? count('unreachable') : 0,
    inconclusive: count('inconclusive'), invalid: count('invalid'), ignored: count('ignored'),
    expiredIgnores: expired.length,
    duplicateUrls: entries.length - unique.length,
  };
  // Only confirmed problems fail the check; an unresolved domain is reported but fails only in strict mode.
  summary.failing = summary.broken + summary.invalid;
  summary.strictFailing = summary.failing + summary.unreachable;
  return { rows, summary, expiredIgnores: expired };
}

export function renderLinkReport({ rows, summary, expiredIgnores = [] }, { checkedAt }) {
  const lines = ['# Source link check', '', `Checked: ${checkedAt}`, ''];
  lines.push(`${summary.uniqueUrls} unique URL(s) in ${summary.entries} source entries. ok ${summary.ok}, moved ${summary.moved}, broken ${summary.broken}, unreachable ${summary.unreachable}, invalid ${summary.invalid}, inconclusive ${summary.inconclusive}, ignored ${summary.ignored}.`, '');
  if (!summary.networkReachable) lines.push('> No URL returned any HTTP response, so the network looks unavailable. Nothing was classified as broken; run the check again with connectivity.', '');
  const interesting = rows.filter((r) => r.result !== 'ok');
  if (interesting.length) {
    lines.push('| Source file | URL | Status or error | Result | Checked |', '|---|---|---|---|---|');
    for (const r of interesting) {
      const detail = r.status ? `HTTP ${r.status}${r.error && !/^HTTP/.test(r.error) ? ` (${r.error})` : ''}` : (r.error ?? '-');
      const moved = r.result === 'moved' && r.finalUrl ? ` -> ${r.finalUrl}` : '';
      lines.push(`| ${r.file}:${r.line} | ${r.url}${moved} | ${String(detail).replace(/\|/g, '/')} | ${r.result} | ${r.checkedAt ?? '-'} |`);
    }
    lines.push('');
  } else lines.push('Every link responded normally.', '');
  for (const e of expiredIgnores) lines.push(`- Ignore entry for ${e.url} expired on ${e.expires}; it was not applied.`);
  lines.push('', '`broken` (HTTP 404/410) and `invalid` are confirmed problems. `unreachable` means the domain did not resolve from this machine (dead domain, or a blocking proxy or network policy). `inconclusive` results (403, 429, 5xx, timeouts, connection errors) are usually bot protection or temporary outages. Open the URL in a browser before changing anything. See docs/sources-maintenance.md.', '');
  return lines.join('\n');
}
