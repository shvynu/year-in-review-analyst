// Gemini REST client: schema-constrained JSON output, per-attempt timeout, and a model fallback chain.

/** Raised when the AI service fails or misbehaves; mapped to HTTP 502. */
export class UpstreamError extends Error {}

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

/**
 * @param {object} args
 * @param {string} args.apiKey
 * @param {string[]} args.models   tried in order; the next one is used on timeout, 429/5xx or unparseable output
 * @param {string} args.system
 * @param {object[]} args.contents
 * @param {object} args.schema     JSON Schema for the response
 * @param {number} [args.timeoutMs]   per-attempt timeout
 * @param {number} [args.deadlineMs]  total budget across the whole fallback chain, kept below the browser's 120 s timeout
 * @param {typeof fetch} [args.fetchImpl]
 * @returns {Promise<{data: object, model: string}>}
 */
export async function generateJson({
  apiKey,
  models,
  system,
  contents,
  schema,
  timeoutMs = 45_000,
  deadlineMs = 90_000,
  fetchImpl = fetch,
}) {
  if (!apiKey) throw new UpstreamError('The AI service is not configured.');
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.4 },
  });

  const deadline = Date.now() + deadlineMs;
  let lastError = new UpstreamError('No model configured.');
  for (const model of models) {
    // Never start an attempt the caller can no longer wait for.
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      const res = await fetchImpl(`${BASE_URL}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
      });
      if (!res.ok) {
        lastError = new UpstreamError(`The AI service returned HTTP ${res.status}.`);
        if (RETRYABLE.has(res.status) || res.status === 404) continue;
        throw lastError;
      }
      const payload = await res.json();
      const text = payload?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
      if (!text) {
        lastError = new UpstreamError('The AI service returned an empty answer.');
        continue;
      }
      return { data: JSON.parse(text), model };
    } catch (e) {
      if (e instanceof UpstreamError) throw e;
      lastError = new UpstreamError(
        e instanceof SyntaxError
          ? 'The AI returned malformed output.'
          : e?.name === 'TimeoutError'
            ? 'The AI service timed out.'
            : 'Could not reach the AI service.',
      );
    }
  }
  throw lastError;
}
