import { buildCorpus, renderCorpus, verifyEvidence } from '../lib/corpus.js';
import { generateJson, UpstreamError } from '../lib/gemini.js';
import { ANALYZE_SYSTEM, CHAT_SYSTEM, PLAN_SYSTEM, STORY_SYSTEM } from '../lib/prompts.js';

const MAX_BODY = 2_000_000;
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

/** Best-effort per-isolate limiter. Add a Cloudflare rate-limiting rule for hard guarantees. */
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  for (const [k, r] of hits) if (now - r.start > RATE_WINDOW_MS) hits.delete(k);
  const rec = hits.get(ip);
  if (!rec) {
    hits.set(ip, { start: now, n: 1 });
    return false;
  }
  return ++rec.n > RATE_LIMIT;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (status, body) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'Request too large');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

function corpusFor(entries, includePrivate) {
  let corpus;
  try {
    corpus = buildCorpus(entries, { includePrivate });
  } catch (e) {
    throw new HttpError(400, e.message);
  }
  if (corpus.lines.length === 0) throw new HttpError(400, 'No usable text found. Add notes or files first.');
  return { ...corpus, lineMap: new Map(corpus.lines.map((l) => [l.id, l])) };
}

const asUser = (text) => ({ role: 'user', parts: [{ text }] });
const asModel = (text) => ({ role: 'model', parts: [{ text }] });

/** Each route: (body, ask) => result, where ask(system, contents) performs the Gemini call. */
const routes = {
  async analyze({ entries }, ask) {
    const c = corpusFor(entries, true);
    const raw = await ask(ANALYZE_SYSTEM, [asUser(`Source lines:\n${renderCorpus(c.lines)}`)]);
    return { analysis: verifyEvidence(raw, c.lineMap), lineCount: c.lines.length };
  },

  async chat({ entries, history, message }, ask) {
    if (typeof message !== 'string' || !message.trim()) throw new HttpError(400, 'Message is required');
    const c = corpusFor(entries, true);
    const turns = (Array.isArray(history) ? history : [])
      .slice(-10)
      .filter((t) => typeof t?.text === 'string' && (t.role === 'user' || t.role === 'assistant'))
      .map((t) => (t.role === 'user' ? asUser(t.text.slice(0, 4000)) : asModel(t.text.slice(0, 4000))));
    const raw = await ask(CHAT_SYSTEM, [
      asUser(`Source lines:\n${renderCorpus(c.lines)}\n\nAcknowledge and wait for questions.`),
      asModel('Understood. I will answer only from these lines and cite them.'),
      ...turns,
      asUser(message.slice(0, 4000)),
    ]);
    return { reply: verifyEvidence(raw, c.lineMap) };
  },

  async plan({ entries, guidance }, ask) {
    const c = corpusFor(entries, true);
    const extra = typeof guidance === 'string' && guidance.trim() ? `\n\nUser guidance for the plan: ${guidance.slice(0, 1000)}` : '';
    const raw = await ask(PLAN_SYSTEM, [asUser(`Source lines:\n${renderCorpus(c.lines)}${extra}`)]);
    return { plan: verifyEvidence(raw, c.lineMap) };
  },

  // Private lines/files never reach the model or the response.
  async story({ entries }, ask) {
    const c = corpusFor(entries, false);
    const raw = await ask(STORY_SYSTEM, [asUser(`Source lines:\n${renderCorpus(c.lines)}`)]);
    const story = {
      title: String(raw.title ?? 'My year in review'),
      chapters: (Array.isArray(raw.chapters) ? raw.chapters : []).map((ch) => ({ heading: String(ch.heading ?? ''), text: String(ch.text ?? '') })),
      closing: String(raw.closing ?? ''),
      confidence_note: String(raw.confidence_note ?? ''),
    };
    return { story, withheld: c.excluded };
  },
};

export default {
  async fetch(request, env) {
    try {
      const { pathname } = new URL(request.url);
      if (pathname === '/healthz') return json(200, { ok: true, gemini: Boolean(env.GEMINI_API_KEY) });

      const handler = Object.hasOwn(routes, pathname.slice(5)) ? routes[pathname.slice(5)] : null;
      if (!pathname.startsWith('/api/') || !handler || request.method !== 'POST') throw new HttpError(404, 'Unknown endpoint');

      const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
      if (limited(ip)) throw new HttpError(429, 'Too many requests, slow down');

      const ask = (system, contents) => generateJson({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, system, contents });
      return json(200, await handler(await readJson(request), ask));
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.message });
      if (e instanceof UpstreamError) return json(502, { error: e.message });
      console.error(e);
      return json(500, { error: 'Internal error' });
    }
  },
};
