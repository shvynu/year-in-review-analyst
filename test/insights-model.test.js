import assert from 'node:assert/strict';
import test from 'node:test';
import { applyRevisions, findInsight, listInsights, toConclusions } from '../public/js/insights-model.js';

const analysis = () => ({
  months: [{ id: 'M2026-04', title: 'Crunch', detail: 'Weekends worked', status: 'active' }],
  patterns: [{ id: 'P1', title: 'Weekends drain you', detail: 'Every crunch ends in sickness', status: 'active', evidence: [] }],
  turning_points: [{ id: 'T1', title: 'Hired help', detail: 'Inbox under control', status: 'active' }],
  blind_spots: [],
});

test('lists every challengeable insight in display order and exposes a compact conclusion view', () => {
  const a = analysis();
  assert.deepEqual(
    listInsights(a).map((i) => i.id),
    ['M2026-04', 'P1', 'T1'],
  );
  assert.deepEqual(toConclusions(a)[1], {
    id: 'P1',
    title: 'Weekends drain you',
    detail: 'Every crunch ends in sickness',
    status: 'active',
  });
  assert.equal(findInsight(a, 'T1').title, 'Hired help');
  assert.deepEqual(listInsights(null), []);
});

test('a revision rewrites the insight and keeps the previous wording in its history', () => {
  const a = analysis();
  const changed = applyRevisions(a, [
    { target_id: 'P1', verdict: 'revised', reason: 'August differed', new_title: 'Weekends drain you, mostly', new_detail: '' },
  ]);
  const p = findInsight(a, 'P1');
  assert.equal(changed.length, 1);
  assert.equal(p.status, 'revised');
  assert.equal(p.title, 'Weekends drain you, mostly');
  assert.equal(p.detail, 'Every crunch ends in sickness', 'empty replacement keeps the old detail');
  assert.deepEqual(p.history[0], {
    verdict: 'revised',
    reason: 'August differed',
    previous: { title: 'Weekends drain you', detail: 'Every crunch ends in sickness' },
  });
});

test('upheld and retracted verdicts change status only; unknown ids are ignored', () => {
  const a = analysis();
  const changed = applyRevisions(a, [
    { target_id: 'T1', verdict: 'retracted', reason: 'No evidence' },
    { target_id: 'M2026-04', verdict: 'upheld', reason: 'Three entries agree', new_title: 'ignored' },
    { target_id: 'P99', verdict: 'retracted', reason: 'hallucinated' },
  ]);
  assert.deepEqual(
    changed.map((c) => c.id),
    ['T1', 'M2026-04'],
  );
  assert.equal(findInsight(a, 'T1').status, 'retracted');
  assert.equal(findInsight(a, 'M2026-04').title, 'Crunch');
});
