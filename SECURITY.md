# Security

## Threat model and controls

| Threat                                 | Control                                                                                                                           | Where                                   |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| API key exposure                       | Key stored as a Worker secret and sent to Gemini in a header, never in a URL or to the browser                                    | `wrangler secret`, `src/lib/gemini.js`  |
| Quota abuse from other sites           | Cross-origin POSTs rejected (403); `application/json` required (415)                                                              | `src/worker.js`                         |
| Quota abuse from one client            | Cloudflare Rate Limiting binding, 20 requests/min per IP, enforced globally before any model call                                 | `wrangler.jsonc`, `src/worker.js`       |
| Oversized or malformed input           | 40 sources, 300k chars, 1.5 MB body, 600 chars per line; control characters stripped; type checks on every field                  | `src/lib/corpus.js`, `src/handlers.js`  |
| Prompt injection via uploaded files    | Sources fenced in `<source_lines>` and declared as data; output schema-constrained and re-validated field by field                | `src/lib/prompts.js`, `src/handlers.js` |
| Hallucinated evidence                  | Every cited id resolved against the real corpus; unknown ids dropped                                                              | `src/lib/corpus.js`                     |
| Private data in the shareable story    | Private lines removed before the story prompt; conclusions (derived with private data) not sent; leak scan over every story field | `src/handlers.js`, `src/lib/guards.js`  |
| XSS                                    | No `innerHTML`; all text rendered as text nodes; CSP `default-src 'self'` with no inline script or style                          | `public/js/dom.js`, `public/_headers`   |
| Clickjacking, sniffing, referrer leaks | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, HSTS, COOP, Permissions-Policy on pages and API      | `public/_headers`, `src/worker.js`      |
| Data retention                         | Nothing stored server-side; sources live in the user's browser (IndexedDB) and are cleared by "Start over"                        | `public/js/persistence.js`              |

## Reporting

Please open a private security advisory on the GitHub repository rather than a public issue.
