import assert from 'node:assert/strict';
import test from 'node:test';
import { UpstreamError, generateJson } from '../src/lib/gemini.js';

const ok = (payload) => Response.json({ candidates: [{ content: { parts: [{ text: payload }] } }] });
const base = { apiKey: 'k', system: 's', contents: [], schema: { type: 'object' } };

/** Fake fetch that answers each model from a script and records which models were tried. */
function scripted(answers) {
  const tried = [];
  const fetchImpl = async (url) => {
    const model = /models\/([^:]+):/.exec(url)[1];
    tried.push(model);
    return answers[model]();
  };
  return { tried, fetchImpl };
}

test('sends the schema and system prompt, and returns parsed JSON with the model used', async () => {
  let sent;
  const result = await generateJson({
    ...base,
    models: ['m1'],
    fetchImpl: async (_url, init) => {
      sent = JSON.parse(init.body);
      assert.equal(init.headers['x-goog-api-key'], 'k', 'key travels in a header, never in the URL');
      return ok('{"a":1}');
    },
  });
  assert.deepEqual(result, { data: { a: 1 }, model: 'm1' });
  assert.equal(sent.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(sent.generationConfig.responseJsonSchema, { type: 'object' });
  assert.equal(sent.systemInstruction.parts[0].text, 's');
});

test('malformed output and empty answers fall through to the next model', async () => {
  const { tried, fetchImpl } = scripted({
    m1: () => ok('{broken'),
    m2: () => Response.json({ candidates: [] }),
    m3: () => ok('{"ok":true}'),
  });
  const result = await generateJson({ ...base, models: ['m1', 'm2', 'm3'], fetchImpl });
  assert.deepEqual(tried, ['m1', 'm2', 'm3']);
  assert.equal(result.model, 'm3');
});

test('a client error such as 400 is not retried on other models', async () => {
  const { tried, fetchImpl } = scripted({ m1: () => new Response('bad', { status: 400 }), m2: () => ok('{}') });
  await assert.rejects(generateJson({ ...base, models: ['m1', 'm2'], fetchImpl }), /HTTP 400/);
  assert.deepEqual(tried, ['m1']);
});

test('network failures surface as a readable UpstreamError', async () => {
  const fetchImpl = async () => {
    throw new TypeError('fetch failed');
  };
  await assert.rejects(
    generateJson({ ...base, models: ['m1'], fetchImpl }),
    (e) => e instanceof UpstreamError && /Could not reach/.test(e.message),
  );
});

test('stops trying further models once the total deadline is spent', async () => {
  const { tried, fetchImpl } = scripted({
    m1: async () => {
      await new Promise((r) => setTimeout(r, 30));
      return new Response('busy', { status: 503 });
    },
    m2: () => ok('{}'),
  });
  await assert.rejects(generateJson({ ...base, models: ['m1', 'm2'], deadlineMs: 20, fetchImpl }), /HTTP 503/);
  assert.deepEqual(tried, ['m1']);
});

test('refuses to call out without an API key', async () => {
  await assert.rejects(generateJson({ ...base, apiKey: '', models: ['m1'] }), /not configured/);
});
