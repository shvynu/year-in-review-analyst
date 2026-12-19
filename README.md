# Yearlens: your year, honestly

[![CI](https://github.com/shvynu/year-in-review-analyst/actions/workflows/ci.yml/badge.svg)](https://github.com/shvynu/year-in-review-analyst/actions/workflows/ci.yml)

**Live:** https://year-in-review-analyst.shamedihh.workers.dev  
**One-click demo:** press **Assemble a sample year**. It loads a journal, a spending CSV, a calendar export and a team retro, then runs the full analysis.

Yearlens is a GenAI year-in-review analyst for a person or a team. Gemini is the engine. It reads whatever you bring and turns it into an honest reflection: patterns, turning points and blind spots, each tied to quotes from your own data, with a plain admission when the evidence is thin. You can ask anything, challenge any conclusion and watch it change, then leave with a realistic plan and a shareable story that never includes what you marked private.

## Requirements traceability

| Problem statement asks for                                                           | How Yearlens delivers it                                                                                                                                                               | Code                                                                   | Tests                                                |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------- |
| GenAI as the engine that makes sense of whatever the user brings                     | Every insight, answer, plan and story is a live, schema-constrained Gemini call over the user's numbered lines                                                                         | `src/handlers.js`, `src/lib/gemini.js`, `src/lib/prompts.js`           | `test/worker.test.js`, `test/gemini.test.js`         |
| Journal notes, calendar exports, expense/activity CSVs, project logs, retrospectives | Parsers for Markdown/text, ICS (durations, `CLASS:PRIVATE`), CSV/TSV (RFC 4180, currency, Western and Indian grouping), JSON arrays; robust date detection                             | `src/lib/parsers.js`                                                   | `test/parsers.test.js`                               |
| Patterns, turning points, blind spots                                                | Dedicated sections plus a month-by-month energy timeline                                                                                                                               | `src/lib/prompts.js` (`ANALYZE_SCHEMA`), `public/js/views/insights.js` | `test/worker.test.js`                                |
| Every insight tied to specific evidence                                              | Model cites line ids; the server swaps them for real quotes and drops any id that does not exist                                                                                       | `src/lib/corpus.js` (`verifyEvidence`)                                 | `test/corpus.test.js`, `test/worker.test.js`         |
| Plain admission when evidence is thin                                                | Honesty guard caps confidence by verified quote count and per-month coverage and says why; evidence-quality rating; chart shows gaps and entry counts                                  | `src/lib/guards.js` (`calibrate`), `src/lib/stats.js`                  | `test/corpus.test.js`                                |
| Ask anything about the year ("which months drained me most, and why?")               | Grounded chat with receipts, confidence and history                                                                                                                                    | `src/handlers.js` (`chat`), `public/js/views/ask.js`                   | `test/worker.test.js`                                |
| Challenge or reshape the conclusions                                                 | ⚔ Challenge on any card; the model returns verdicts (revised / upheld / retracted) by id; cards update with a visible trail; the plan is flagged stale                                 | `src/handlers.js`, `public/js/insights-model.js`                       | `test/insights-model.test.js`, `test/worker.test.js` |
| Realistic plan for the year ahead                                                    | Plan sized to demonstrated capacity, built on non-retracted conclusions: Q1-Q4 milestones, measurable goals, 14-day first steps, risks, keep/stop habits, reality check; `.ics` export | `src/handlers.js` (`plan`), `public/js/exports.js`                     | `test/exports.test.js`, `test/worker.test.js`        |
| Shareable story that leaves out anything marked private                              | Private lines removed on the server before the story prompt; conclusions never sent; deterministic leak scan over every story field; report shown to the user                          | `src/handlers.js` (`story`), `src/lib/guards.js`                       | `test/worker.test.js`, `test/corpus.test.js`         |
| A person's or a team's year                                                          | _My year / Our team_ perspective changes every prompt                                                                                                                                  | `src/lib/prompts.js`                                                   | —                                                    |

## How it works

```mermaid
flowchart LR
  subgraph Browser
    S[Sources<br/>md · txt · csv · ics · json] --> UI[Yearlens UI]
    UI <--> DB[(IndexedDB<br/>gzip)]
  end
  UI -->|POST /api/*| W[Cloudflare Worker]
  W --> RL{Origin check<br/>rate limit}
  RL --> P[Parsers + date detection]
  P --> C[Numbered corpus L1…Ln<br/>+ computed stats S1…Sn]
  C -->|schema-constrained prompt| G[Gemini<br/>with fallback chain]
  G --> V[Citation verifier]
  V --> H[Honesty guard]
  H --> PG[Privacy guard<br/>story only]
  PG --> UI
```

1. **Parse.** Each source becomes dated records. Undated journal lines inherit the month of the heading above them.
2. **Number and compute.** Every record gets a citation id (`L12`). Code computes per-month facts (entry counts, spending totals, meeting hours, silent months) as citable `S` lines, so numbers trace back to arithmetic rather than generation.
3. **Generate.** Gemini answers in a strict JSON Schema (`responseJsonSchema`). User data is fenced as data, so instructions hidden inside a file are ignored.
4. **Verify.** Cited ids are checked against the corpus and replaced with the real quotes. Months the data never mentions are dropped, and inline citation markers are stripped from prose.
5. **Calibrate.** One quote caps confidence at _medium_, zero means _low_ plus _No verified evidence_, and a month with fewer than 2 entries is always _low_. Each automatic downgrade explains itself.
6. **Protect.** The story is written from public lines only, then scanned for words that appear only in private material.

## Engineering

### Layout

```
src/
  worker.js          routing, origin check, rate limit, security headers, error mapping
  handlers.js        analyze · chat · plan · story workflows
  lib/
    parsers.js       CSV/TSV, ICS, JSON, text; date and number detection
    corpus.js        validation, privacy tagging, numbering, citation verification
    stats.js         coverage, gaps, numeric totals, citable stat lines
    guards.js        honesty calibration, private-term leak scan
    prompts.js       system prompts and JSON Schemas
    gemini.js        Gemini REST client: schema output, per-attempt timeout, total deadline, model fallback
public/
  index.html, css/app.css, _headers
  js/
    main.js          bootstrap and workflow orchestration
    store.js         state, debounced persistence, fingerprinting
    persistence.js   gzip-compressed IndexedDB storage
    insights-model.js pure conclusion and revision logic
    api.js, dom.js, nav.js, components.js, chart.js, exports.js
    views/           sources · insights · ask · plan · story
  samples/           the one-click sample year
test/                36 tests with node:test
docs/                test plan, video script
```

There are no runtime dependencies. The front end is vanilla ES modules, and the dev dependencies are Wrangler, ESLint and Prettier.

### Code quality

- ESLint (`eslint.config.js`, recommended rules plus `eqeqeq`, `prefer-const`, `no-implicit-coercion`) and Prettier are enforced in CI.
- Every exported function has JSDoc, and non-obvious logic carries a comment explaining _why_.
- Pure logic (parsers, corpus, stats, guards, insight model, exports) is separated from I/O, so it can be unit-tested without a browser or network.
- `npm run check` runs lint, the format check, the tests and a Wrangler build.

### Security

See [SECURITY.md](SECURITY.md) for the full threat model. In short:

- The key is a Worker secret.
- Requests from other origins are refused (403), and JSON content is required (415).
- Cloudflare's **global** Rate Limiting binding allows 20 requests per minute per IP.
- Input limits apply to every field.
- Prompt-injection fencing is in place.
- Output is verified against the schema and the source.
- No `innerHTML`, with a strict CSP and hardened headers on both pages and API responses.
- Private data never reaches the story model.
- Nothing is stored server-side.

### Efficiency

- **One model call per action.** The fast, high-quota `gemini-3.1-flash-lite` falls back to `gemini-3.5-flash-lite` on 429, 5xx, timeout or malformed output. A shared 90 s deadline guarantees the Worker never keeps calling the model after the browser has given up.
- **Implicit context caching.** The corpus is the stable prefix of every prompt, so Gemini's implicit caching applies across chat turns.
- **No redundant AI calls.** A SHA-256 fingerprint of the sources skips re-analysis when nothing changed and flags stale insights when something did.
- **Large inputs stay cheap to keep.** State is **gzip-compressed into IndexedDB** with debounced writes, so large exports never hit the ~5 MB localStorage quota and bursts of edits cost one write. The browser enforces the same character budget as the server, which avoids wasted round trips.
- **Light at the edge.** Parsing and stats are single-pass and linear. Static assets are served by Cloudflare without invoking the Worker, and sample data is cached.

### Accessibility

- **Navigation:** a skip link, plus WAI-ARIA tabs with arrow, Home and End keys. Focus moves to the panel when the app navigates.
- **Controls:** every control is labelled, privacy toggles use switch semantics, and emoji are hidden from screen readers.
- **Chat:** an append-only `role="log"` with `aria-busy`, so each new message is announced exactly once.
- **Energy chart:** keyboard-operable bars (Tab, then Enter or Space), a generated description, and a full data table alternative.
- **Story:** the slide deck is announced as a carousel.
- **Visuals and motion:** confidence is never conveyed by colour alone, focus is always visible, and `prefers-reduced-motion` is respected.
- **Layout:** responsive down to 360 px.
- **Audit:** axe-core reports no violations.

### Tests

```bash
npm test               # 36 tests
npm run test:coverage  # ~99% line coverage of server logic and pure front-end modules
```

| File                          | Covers                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/parsers.test.js`        | Date formats and false positives; quoted CSV; currency, Western and Indian grouping; malformed numbers; identifier columns; ICS duration and privacy; JSON tables; heading inheritance                                                                                                         |
| `test/corpus.test.js`         | Privacy tagging, input limits, citation verification, honesty caps, leak scan, coverage and gaps                                                                                                                                                                                               |
| `test/gemini.test.js`         | Request shape (schema, system prompt, key in header), fallback on malformed or empty output, no retry on 400, network errors, total deadline, missing key                                                                                                                                      |
| `test/worker.test.js`         | Worker end to end with Gemini stubbed: invented months and citations dropped, private lines never in the story prompt, every story field scrubbed, chat revisions limited to real conclusions, inline citations stripped, fallback model, 403/415/400/404/429/502, health and security headers |
| `test/insights-model.test.js` | Front-end conclusion model: listing, revision history, upheld/retracted verdicts, unknown ids ignored                                                                                                                                                                                          |
| `test/exports.test.js`        | iCalendar dates, escaping and folding; Markdown report, plan and story                                                                                                                                                                                                                         |

## Run locally

Requires Node 20+ and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
cp .dev.vars.example .dev.vars   # then put your key in it
npm run dev                      # http://localhost:8787
```

## Deploy (Cloudflare Workers)

```bash
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npm run deploy
```

Models are configured in `wrangler.jsonc` (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`).

## Judge's walkthrough

[`docs/TEST-PLAN.md`](docs/TEST-PLAN.md) is a step-by-step script with expected results covering every feature and edge case.

## Limits

- Output quality follows input quality; sparse input produces low-confidence output by design.
- Binary formats (PDF, XLSX) are not parsed. Export them to CSV or text first.
- Numeric dates such as `04/05/2026` are read day-first unless that is impossible.

The _Doomsday Edition_ look is an unofficial fan theme, not affiliated with Marvel.

MIT licensed.
