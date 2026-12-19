// Deterministic facts computed from the data. They ground the model, power the coverage map,
// and are citable as S-ids so numeric claims trace back to arithmetic rather than to the model.

const round = (n) => Math.round(n * 100) / 100;

function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) [y, m] = [y + 1, 1];
  }
  return out;
}

/** @param {{month:string|null, source:string, numbers?:Record<string,number>}[]} lines */
export function computeCoverage(lines) {
  const byMonth = new Map();
  let undated = 0;
  for (const l of lines) {
    if (!l.month) {
      undated++;
      continue;
    }
    let m = byMonth.get(l.month);
    if (!m) byMonth.set(l.month, (m = { month: l.month, count: 0, sources: {}, totals: {} }));
    m.count++;
    m.sources[l.source] = (m.sources[l.source] ?? 0) + 1;
    for (const [k, v] of Object.entries(l.numbers ?? {})) {
      const key = `${l.source} · ${k}`;
      m.totals[key] = round((m.totals[key] ?? 0) + v);
    }
  }
  const keys = [...byMonth.keys()].sort();
  const span = keys.length ? monthsBetween(keys[0], keys.at(-1)) : [];
  return {
    total: lines.length,
    undated,
    sources: [...new Set(lines.map((l) => l.source))],
    from: keys[0] ?? null,
    to: keys.at(-1) ?? null,
    months: span.map((month) => byMonth.get(month) ?? { month, count: 0, sources: {}, totals: {} }),
    gaps: span.filter((month) => !byMonth.has(month)),
  };
}

/** Turn coverage into citable stat lines (ids S1…Sn) so numeric claims trace back to arithmetic. */
export function statLines(coverage) {
  const lines = coverage.months
    .filter((m) => m.count > 0)
    .map((m) => {
      const perSource = Object.entries(m.sources)
        .map(([s, n]) => `${s} ${n}`)
        .join(', ');
      const totals = Object.entries(m.totals)
        .map(([k, v]) => `${k} total ${v}`)
        .join('; ');
      return `${m.month}: ${m.count} entries (${perSource})${totals ? `; ${totals}` : ''}`;
    });
  if (coverage.gaps.length) lines.push(`Months with no entries between ${coverage.from} and ${coverage.to}: ${coverage.gaps.join(', ')}`);
  if (coverage.undated) lines.push(`${coverage.undated} entries have no detectable date`);
  return lines.map((text, i) => ({ id: `S${i + 1}`, label: 'computed from your data', text, source: 'computed', month: null }));
}

/** Map of month → number of entries, used to cap confidence for sparse months. */
export const countsByMonth = (coverage) => new Map(coverage.months.map((m) => [m.month, m.count]));
