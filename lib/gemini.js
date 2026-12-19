export class UpstreamError extends Error {}

const endpoint = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

/**
 * Real Gemini call returning parsed JSON. Retries once on malformed JSON or 429/5xx.
 * @param {{apiKey?:string, model?:string, system:string, contents:object[]}} args
 */
export async function generateJson({ apiKey, model = 'gemini-3.1-flash-lite', system, contents }) {
  if (!apiKey) throw new UpstreamError('GEMINI_API_KEY is not configured on the server');

  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
  };

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(endpoint(model), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) {
        lastErr = new UpstreamError(`Gemini returned HTTP ${res.status}`);
        if (res.status === 429 || res.status >= 500) continue;
        throw lastErr;
      }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
      if (!text) throw new UpstreamError('Gemini returned an empty response');
      return JSON.parse(text.replace(/^```json\s*|```$/g, ''));
    } catch (e) {
      lastErr = e instanceof SyntaxError ? new UpstreamError('Model returned invalid JSON') : e;
      if (lastErr instanceof UpstreamError && /HTTP 4(?!29)/.test(lastErr.message)) break;
    }
  }
  throw lastErr instanceof UpstreamError ? lastErr : new UpstreamError(String(lastErr?.message ?? lastErr));
}
