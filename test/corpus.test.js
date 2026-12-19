import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCorpus, renderCorpus, verifyEvidence } from '../lib/corpus.js';

const entries = [
  { name: 'a.txt', text: 'Shipped beta\nTherapy notes #private\n\nRan 5k' },
  { name: 'secret.txt', text: 'Salary talks', private: true },
];

test('public corpus drops private files and #private lines', () => {
  const { lines, excluded } = buildCorpus(entries, { includePrivate: false });
  const all = renderCorpus(lines);
  assert.equal(excluded, 2);
  assert.ok(!/Therapy|Salary/.test(all));
  assert.deepEqual(lines.map((l) => l.label), ['a.txt:1', 'a.txt:4']);
});

test('private corpus keeps everything and flags private lines', () => {
  const { lines } = buildCorpus(entries, { includePrivate: true });
  assert.equal(lines.length, 4);
  assert.equal(lines.filter((l) => l.private).length, 2);
});

test('fabricated evidence ids are dropped and claim is flagged unsupported', () => {
  const { lines } = buildCorpus(entries, { includePrivate: false });
  const map = new Map(lines.map((l) => [l.id, l]));
  const out = verifyEvidence({ patterns: [{ title: 'x', evidence: ['L1', 'L99'] }, { title: 'y', evidence: ['L77'] }] }, map);
  assert.equal(out.patterns[0].evidence.length, 1);
  assert.equal(out.patterns[0].evidence[0].text, 'Shipped beta');
  assert.equal(out.patterns[0].unsupported, undefined);
  assert.equal(out.patterns[1].unsupported, true);
});

test('oversized input is rejected', () => {
  assert.throws(() => buildCorpus([{ name: 'big', text: 'x'.repeat(400_001) }], { includePrivate: true }), RangeError);
});
