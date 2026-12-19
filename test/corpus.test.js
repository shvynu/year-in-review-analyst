import assert from 'node:assert/strict';
import test from 'node:test';
import { InputError, LIMITS, indexLines, numberLines, parseEntries, verifyEvidence } from '../src/lib/corpus.js';
import { calibrate, scrubText, sensitiveTerms } from '../src/lib/guards.js';
import { computeCoverage, statLines } from '../src/lib/stats.js';

const entries = [
  { name: 'journal.md', text: '2026-03-02 Shipped the beta\n2026-03-15 Therapy session #private\n\n2026-05-01 Ran 5k' },
  { name: 'salary.txt', text: '2026-06-01 Salary negotiation', private: true },
];

test('privacy comes from source switches, #private tags and is stripped from text', () => {
  const records = parseEntries(entries);
  assert.deepEqual(
    records.map((r) => r.private),
    [false, true, false, true],
  );
  assert.equal(records[1].text, '2026-03-15 Therapy session');
});

test('input validation rejects empty, malformed and oversized payloads', () => {
  assert.throws(() => parseEntries([]), InputError);
  assert.throws(() => parseEntries([{ name: 'x' }]), InputError);
  assert.throws(() => parseEntries([{ name: 'big', text: 'x'.repeat(LIMITS.chars + 1) }]), InputError);
  assert.throws(() => parseEntries(Array.from({ length: LIMITS.entries + 1 }, () => ({ name: 'a', text: 'b' }))), InputError);
});

test('verifyEvidence keeps real citations and drops invented or duplicate ones', () => {
  const lines = numberLines(parseEntries(entries));
  const out = verifyEvidence({ patterns: [{ title: 'x', evidence: ['L1', '[L1]', 'L99', 'S7'] }] }, indexLines(lines));
  assert.deepEqual(
    out.patterns[0].evidence.map((e) => e.text),
    ['2026-03-02 Shipped the beta'],
  );
});

test('calibrate caps confidence by evidence count and month coverage', () => {
  assert.equal(calibrate({ confidence: 'high', evidence: [] }).confidence, 'low');
  assert.equal(calibrate({ confidence: 'high', evidence: [] }).unsupported, true);
  const single = calibrate({ confidence: 'high', evidence: [1] });
  assert.equal(single.confidence, 'medium');
  assert.match(single.confidence_note, /lowered automatically/);
  assert.equal(calibrate({ confidence: 'high', evidence: [1, 2] }, 1).confidence, 'low');
  assert.equal(calibrate({ confidence: 'medium', evidence: [1, 2] }).confidence, 'medium');
});

test('privacy scrub removes only sentences containing private-only terms', () => {
  const terms = sensitiveTerms(['Therapy session about burnout'], ['Shipped the beta despite burnout']);
  assert.ok(terms.has('therapy'));
  assert.ok(!terms.has('burnout'), 'words that are also public are not sensitive');
  const { text, removed } = scrubText('You shipped the beta. Therapy helped a lot! Burnout faded.', terms);
  assert.equal(text, 'You shipped the beta. Burnout faded.');
  assert.equal(removed, 1);
});

test('coverage reports per-month counts, numeric totals, gaps and undated entries', () => {
  const lines = [
    { month: '2026-01', source: 'spend.csv', numbers: { amount: 100 } },
    { month: '2026-01', source: 'spend.csv', numbers: { amount: 50.5 } },
    { month: '2026-04', source: 'journal.md' },
    { month: null, source: 'journal.md' },
  ];
  const cov = computeCoverage(lines);
  assert.deepEqual(
    cov.months.map((m) => m.count),
    [2, 0, 0, 1],
  );
  assert.deepEqual(cov.gaps, ['2026-02', '2026-03']);
  assert.equal(cov.months[0].totals['spend.csv · amount'], 150.5);
  assert.equal(cov.undated, 1);
  const stats = statLines(cov);
  assert.match(stats[0].text, /2026-01: 2 entries .*amount total 150.5/);
  assert.match(stats.at(-2).text, /no entries .*2026-02, 2026-03/);
});
