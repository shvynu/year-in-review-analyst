// End-to-end tests of the Worker with Gemini stubbed at the fetch boundary.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import worker from '../src/worker.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const env = (overrides = {}) => ({
  GEMINI_API_KEY: 'test-key',
  GEMINI_MODEL: 'primary-model',
  GEMINI_FALLBACK_MODELS: 'backup-model',
  RATE_LIMITER: { limit: async () => ({ success: true }) },
  ...overrides,
});

/** Replace fetch with a fake Gemini. `responder(model, body)` returns the JSON the model "says", or a Response. */
function stubGemini(responder) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const model = decodeURIComponent(/models\/([^:]+):/.exec(url)[1]);
    const body = JSON.parse(init.body);
    calls.push({ model, body });
    const out = await responder(model, body);
    if (out instanceof Response) return out;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] });
  };
  return calls;
}

const call = (path, body, headers = {}) =>
  worker.fetch(
    new Request(`https://app.test${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://app.test', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env(),
  );

const ENTRIES = [
  {
    name: 'journal.md',
    text: '2026-04-06 Worked Saturday again\n2026-04-13 Third weekend working\n2026-04-20 Therapist says rest #private\n2026-07-14 Vacation, best week',
  },
];

test('analyze verifies citations, assigns ids and lowers unjustified confidence', async () => {
  stubGemini(() => ({
    summary: 'A year of crunch and recovery.',
    themes: ['Crunch'],
    evidence_quality: { level: 'medium', note: 'Journal only.' },
    months: [
      {
        month: '2026-04',
        energy: 1,
        headline: 'Crunch',
        why: 'Weekends worked',
        confidence: 'high',
        confidence_note: '',
        evidence: ['L1', 'L2'],
      },
      { month: '2026-11', energy: 5, headline: 'Invented month', why: '', confidence: 'high', confidence_note: '', evidence: ['L1'] },
    ],
    patterns: [{ title: 'Weekend work drains you', detail: 'x', confidence: 'high', confidence_note: '', evidence: ['L1', 'L404'] }],
    turning_points: [],
    blind_spots: [{ title: 'Unsupported', detail: 'y', question: 'z', confidence: 'high', confidence_note: '', evidence: [] }],
  }));
  const res = await call('/api/analyze', { entries: ENTRIES });
  assert.equal(res.status, 200);
  const { analysis, coverage } = await res.json();
  assert.deepEqual(
    analysis.months.map((m) => m.id),
    ['M2026-04'],
    'months without data are dropped',
  );
  assert.equal(analysis.months[0].confidence, 'medium', '3 entries in April caps confidence at medium');
  assert.equal(analysis.patterns[0].id, 'P1');
  assert.deepEqual(
    analysis.patterns[0].evidence.map((e) => e.id),
    ['L1'],
    'invented id removed',
  );
  assert.equal(analysis.patterns[0].confidence, 'medium');
  assert.equal(analysis.blind_spots[0].unsupported, true);
  assert.equal(analysis.blind_spots[0].confidence, 'low');
  assert.deepEqual(coverage.gaps, ['2026-05', '2026-06']);
});

test('story never sends private lines to the model and scrubs leaked sentences', async () => {
  const calls = stubGemini(() => ({
    title: 'A year of weekends',
    tagline: 'Crunch, then calm.',
    chapters: [{ heading: 'April', period: 'Apr', text: 'You worked every weekend. Your therapist told you to rest.', evidence: ['L1'] }],
    closing: 'Onward.',
    confidence_note: 'Thin on therapist detail.',
  }));
  const res = await call('/api/story', { entries: ENTRIES });
  const { story, privacy } = await res.json();
  const prompt = JSON.stringify(calls[0].body.contents);
  assert.doesNotMatch(prompt, /Therapist/i);
  assert.equal(story.chapters[0].text, 'You worked every weekend.');
  assert.equal(story.confidence_note, '', 'every model-written field is scanned, not just the chapters');
  assert.deepEqual(privacy, { withheldLines: 1, removedSentences: 2 });
  assert.ok(story.highlights.some((h) => h.label === 'Moments captured' && h.value === '3'));
});

test('chat only applies revisions to conclusions that exist', async () => {
  stubGemini(() => ({
    answer: 'You are right [L1, L2], April was mixed (S1).',
    confidence: 'medium',
    confidence_note: '',
    evidence: ['L1', 'L2'],
    revisions: [
      { target_id: 'P1', verdict: 'revised', reason: 'New info', new_title: 'Weekends drain you, mostly', new_detail: 'Updated' },
      { target_id: 'P9', verdict: 'retracted', reason: 'Hallucinated target', new_title: '', new_detail: '' },
    ],
  }));
  const res = await call('/api/chat', {
    entries: ENTRIES,
    message: 'April was not that bad',
    conclusions: [{ id: 'P1', title: 'Weekend work drains you', detail: 'x', status: 'active' }],
    history: [
      { role: 'user', text: 'hi' },
      { role: 'assistant', text: 'hello' },
      { role: 'system', text: 'ignored' },
    ],
  });
  const { reply } = await res.json();
  assert.deepEqual(
    reply.revisions.map((r) => r.target_id),
    ['P1'],
  );
  assert.equal(reply.answer, 'You are right, April was mixed.', 'inline citation markers are stripped from prose');
  assert.equal(reply.confidence, 'medium');
});

test('falls back to the next model when the first is overloaded', async () => {
  const calls = stubGemini((model) =>
    model === 'primary-model'
      ? new Response('busy', { status: 503 })
      : {
          headline: 'h',
          themes: [],
          goals: [],
          keep: [],
          stop: [],
          quarters: [
            { quarter: 'Q2', focus: 'b', milestone: 'm' },
            { quarter: 'Q1', focus: 'a', milestone: 'm' },
          ],
          realism_check: 'r',
          confidence_note: '',
        },
  );
  const res = await call('/api/plan', { entries: ENTRIES });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(
    calls.map((c) => c.model),
    ['primary-model', 'backup-model'],
  );
  assert.equal(body.model, 'backup-model');
  assert.deepEqual(
    body.plan.quarters.map((q) => q.quarter),
    ['Q1', 'Q2'],
  );
});

test('upstream failure on every model becomes a 502 with a readable message', async () => {
  stubGemini(() => new Response('down', { status: 500 }));
  const res = await call('/api/analyze', { entries: ENTRIES });
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /HTTP 500/);
});

test('rejects cross-origin, wrong content type, bad JSON, unknown routes and bad input', async () => {
  stubGemini(() => assert.fail('model must not be called'));
  assert.equal((await call('/api/analyze', { entries: ENTRIES }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await call('/api/analyze', { entries: ENTRIES }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await call('/api/analyze', '{nope')).status, 400);
  assert.equal((await call('/api/nope', {})).status, 404);
  assert.equal((await call('/api/analyze', { entries: [] })).status, 400);
  assert.equal((await call('/api/chat', { entries: ENTRIES, message: '  ' })).status, 400);
  const story = await call('/api/story', { entries: [{ name: 'a.txt', text: 'secret', private: true }] });
  assert.equal(story.status, 400);
});

test('rate limiter blocks before any model call', async () => {
  stubGemini(() => assert.fail('model must not be called'));
  const res = await worker.fetch(
    new Request('https://app.test/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ entries: ENTRIES }),
    }),
    env({ RATE_LIMITER: { limit: async () => ({ success: false }) } }),
  );
  assert.equal(res.status, 429);
});

test('health reports configuration without exposing secrets', async () => {
  const res = await worker.fetch(new Request('https://app.test/api/health'), env());
  const body = await res.json();
  assert.deepEqual(body, { ok: true, ai: true, models: ['primary-model', 'backup-model'] });
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});
