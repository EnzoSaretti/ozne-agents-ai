// Small descriptive statistics for benchmark aggregation. No dependencies.
// Inputs are arrays of numbers; null and undefined entries are ignored, so a
// missing measurement never counts as zero.

const clean = (values) => values.filter((v) => typeof v === 'number' && Number.isFinite(v));

export function mean(values) {
  const v = clean(values);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function median(values) {
  const v = clean(values).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Sample standard deviation (n - 1). Null with fewer than two values. */
export function stdev(values) {
  const v = clean(values);
  if (v.length < 2) return null;
  const m = mean(v);
  return Math.sqrt(v.reduce((sum, x) => sum + (x - m) ** 2, 0) / (v.length - 1));
}

export const min = (values) => { const v = clean(values); return v.length ? Math.min(...v) : null; };
export const max = (values) => { const v = clean(values); return v.length ? Math.max(...v) : null; };

/** Share of true values among booleans; null entries are ignored. Null when nothing is countable. */
export function rate(flags) {
  const f = flags.filter((x) => typeof x === 'boolean');
  return f.length ? f.filter(Boolean).length / f.length : null;
}

/** Share of items equal to the most common item (1 means all runs agreed). Null entries are ignored. */
export function agreement(items) {
  const v = items.filter((x) => x !== null && x !== undefined);
  if (!v.length) return null;
  const counts = new Map();
  for (const x of v) counts.set(x, (counts.get(x) ?? 0) + 1);
  return Math.max(...counts.values()) / v.length;
}

/** { n, mean, median, stdev, min, max, range } for a list of numbers. */
export function summarize(values) {
  const v = clean(values);
  const lo = min(v);
  const hi = max(v);
  return {
    n: v.length,
    mean: mean(v),
    median: median(v),
    stdev: stdev(v),
    min: lo,
    max: hi,
    range: lo === null ? null : hi - lo,
  };
}

/** Compare paired per-case values: how many cases improved, tied or got worse, and the mean difference. */
export function pairedDifference(pairs, tolerance = 1e-9) {
  const diffs = pairs
    .filter(([a, b]) => typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b))
    .map(([a, b]) => b - a);
  return {
    n: diffs.length,
    meanDifference: mean(diffs),
    better: diffs.filter((d) => d > tolerance).length,
    tied: diffs.filter((d) => Math.abs(d) <= tolerance).length,
    worse: diffs.filter((d) => d < -tolerance).length,
  };
}
