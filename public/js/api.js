// Thin client for the Worker API with a hard timeout and readable errors.

const TIMEOUT_MS = 120_000;

/** POST JSON to a Worker endpoint and return the parsed body, throwing a user-readable Error on failure. */
export async function post(endpoint, body) {
  let res;
  try {
    res = await fetch(`/api/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(
      e?.name === 'TimeoutError' ? 'The request took too long. Please try again.' : 'Network error. Check your connection and retry.',
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

/** Read /api/health to show whether the AI is configured. */
export async function health() {
  const res = await fetch('/api/health', { signal: AbortSignal.timeout(10_000) });
  return res.json();
}
