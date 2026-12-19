// Cloudflare Worker entry: static assets are served by the platform; only /api/* reaches this code.
import { analyze, chat, plan, story } from './handlers.js';
import { InputError } from './lib/corpus.js';
import { UpstreamError, generateJson } from './lib/gemini.js';

const ROUTES = new Map([
  ['/api/analyze', analyze],
  ['/api/chat', chat],
  ['/api/plan', plan],
  ['/api/story', story],
]);
const MAX_BODY_BYTES = 1_500_000;

// API responses carry the same hardening as static pages (public/_headers); JSON never needs to load anything.
const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (status, body) => Response.json(body, { status, headers: SECURITY_HEADERS });

const modelChain = (env) => [
  ...new Set([env.GEMINI_MODEL, ...String(env.GEMINI_FALLBACK_MODELS ?? '').split(',')].map((m) => m?.trim()).filter(Boolean)),
];

async function readBody(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new HttpError(415, 'Expected application/json.');
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) throw new HttpError(413, 'Request too large.');
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, 'Request too large.');
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new HttpError(400, 'Invalid JSON body.');
  }
}

export default {
  /** @param {Request} request @param {{GEMINI_API_KEY?:string, GEMINI_MODEL?:string, GEMINI_FALLBACK_MODELS?:string, RATE_LIMITER:{limit(o:{key:string}):Promise<{success:boolean}>}}} env */
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/health') return json(200, { ok: true, ai: Boolean(env.GEMINI_API_KEY), models: modelChain(env) });

      const handler = ROUTES.get(url.pathname);
      if (!handler) throw new HttpError(404, 'Unknown endpoint.');
      if (request.method !== 'POST') throw new HttpError(405, 'Use POST.');

      // Browsers always send Origin on cross-site POSTs; refuse them so other sites cannot spend this app's AI quota.
      const origin = request.headers.get('origin');
      if (origin && origin !== url.origin) throw new HttpError(403, 'Cross-origin requests are not allowed.');

      const { success } = await env.RATE_LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? 'anonymous' });
      if (!success) throw new HttpError(429, 'Too many requests. Wait a minute and try again.');

      const body = await readBody(request);
      const ask = (options) => generateJson({ apiKey: env.GEMINI_API_KEY, models: modelChain(env), ...options });
      return json(200, await handler(body, ask));
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.message });
      if (e instanceof InputError) return json(400, { error: e.message });
      if (e instanceof UpstreamError) return json(502, { error: e.message });
      console.error('Unhandled error', e);
      return json(500, { error: 'Something went wrong on our side.' });
    }
  },
};
