# Sources and Link Maintenance

Every file in `references/` ends with a `## Sources` section that backs its factual claims. This guide explains how that section is checked and how to keep it current.

## Format

```markdown
## Sources

Last verified: December 2026.

- [Title](https://example.org/page): what this source supports.
```

The Markdown files are the only record of the URLs. The tools read them; no second list exists to keep in sync. Only the `## Sources` section is read, so URLs in code samples elsewhere are ignored.

## Two Commands

```bash
npm run check:sources   # offline; part of the regular checks
npm run check:links     # needs the network; reports, never edits
```

**`check:sources`** verifies, for all 13 references: a Sources section exists and is last; a valid `Last verified: <Month> <Year>.` line (not in the future; a warning if older than 12 months); at least one entry; every URL is well-formed `https`; no URL repeated within a file. A URL cited by several references is allowed. Exit code 1 means a problem. The same rules run in `node --test`.

**`check:links`** requests each unique URL once and writes `reports/link-check/link-check.md` and `.json` (git-ignored) with the source file and line, URL, HTTP status or error, result and time of the check. Options: `--file references/security.md` for one reference, `--out <dir>`, `--timeout <ms>`, `--retries <n>`, `--strict`. Settings and exceptions are in [scripts/link-check.config.json](../scripts/link-check.config.json).

## How the Checker Behaves

- Sends HEAD, and GET when a server mishandles HEAD; a 404 is confirmed with GET before it counts. Bodies are never downloaded or executed.
- Follows up to 5 redirects by hand and checks each hop.
- Times out (default 15 s), retries up to 2 times with backoff (honoring `Retry-After` up to 10 s), at most 4 hosts in parallel and one request at a time per host with a pause.
- Requests only `https` URLs from the Sources sections and refuses localhost and private addresses, including after a redirect. It uses a generic user agent.
- Never modifies the URLs. Fixing a source is a manual change.

## Reading the Results

| Result | Meaning | What to do |
|---|---|---|
| `ok` | Responded with 2xx. | Nothing. |
| `moved` | A permanent redirect (301 or 308) leads to a new URL that works. | Open the new URL, confirm it is the same source, update the link and the date. |
| `broken` | HTTP 404 or 410, confirmed with GET. | Find the new location or a replacement source; if the claim cannot be re-supported, hedge or remove it. |
| `invalid` | Not a valid `https` URL, or points to a refused host. | Fix the URL. |
| `unreachable` | The domain did not resolve from the machine that ran the check. | Retry from another network. It can mean a dead domain, or a proxy or network policy that blocks the host. Fails the check only with `--strict`. |
| `inconclusive` | HTTP 401, 403, 429, other 4xx, 5xx, a timeout or a connection error. | Usually bot protection or a temporary outage. Open it in a browser; do not change the source because of this result alone. |
| `ignored` | Listed in the config's `ignore` list. | Review when the entry expires. |

**Telling a real break from a block.** A broken link is a 404 or 410 that also fails with GET, or a domain that stays unreachable from several networks. A block is a 403 or 429 (or a timeout) on a page that opens in your browser. If no URL returns any HTTP response, the checker reports the network as unavailable and classifies nothing as broken.

Exit code: 0 unless a link is `broken` or `invalid` (and, with `--strict`, `unreachable`). Moved and inconclusive results never fail the command.

## In CI

The link check runs in [.github/workflows/links.yml](../.github/workflows/links.yml), separate from the test matrix: on a weekly schedule, on manual dispatch, and on pull requests that change `references/`. The job is marked non-blocking, writes the report to the job summary and uploads it as an artifact. The offline `check:sources` runs in the main test workflow.

## Updating a Source

1. Open the source and confirm it still supports the sentence that cites it. Content changes more often than URLs.
2. Update the title or URL if needed, keep the "what this source supports" note accurate, and keep the claim in the reference in line with the source.
3. Update the `Last verified: <Month> <Year>.` line only when you rechecked **all** the sources in that file.
4. Run `npm run check:sources` and `npm run check:links -- --file references/<file>.md`, then `node --test`.
5. Add a line to `[Unreleased]` in [CHANGELOG.md](../CHANGELOG.md).

## Ignoring a Link Temporarily

For a source that blocks automated checks but is fine in a browser, add an exception with a reason and an expiry date in `scripts/link-check.config.json`:

```json
{ "url": "https://example.org/page", "reason": "Blocks automated requests; checked manually in December 2026", "expires": "2027-03-31" }
```

Expired exceptions are reported and not applied, so they get reviewed.
