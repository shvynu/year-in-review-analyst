# Yearlens: your year, honestly

**Live:** https://year-in-review-analyst.shamedihh.workers.dev  
**Try it in one click:** press **Try a sample year** on the home page. It loads a journal, a spending CSV, a calendar export and a team retro, then runs the full analysis.

Yearlens is a GenAI year-in-review analyst for a person or a team. It reads whatever you bring (journal notes, calendar exports, expense or activity CSVs, project logs, retrospectives) and turns it into an honest reflection:

- **Patterns, turning points, blind spots and a month-by-month energy timeline**, each with *receipts*: the exact lines from your data that support it.
- **A plain admission when evidence is thin.** Confidence is capped by code, not by the model's self-assessment.
- **Conversation that can change its mind.** Ask "which months drained me most, and why?", or challenge a conclusion. The analyst revises, retracts or defends it with evidence, and the change flows into your insights and plan.
- **A realistic plan for the year ahead**, sized to the capacity your year actually showed, exportable to your calendar.
- **A shareable story** that leaves out anything you mark private, with a privacy guard that proves it.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    S[Sources<br/>md · txt · csv · ics · json] --> UI[Yearlens UI]
  end
  UI -->|POST /api/*| W[Cloudflare Worker]
  W --> P[Parsers<br/>CSV · ICS · JSON · text<br/>date detection]
  P --> C[Numbered corpus<br/>L1…Ln + computed stats S1…Sn]
  C -->|schema-constrained prompt| G[Gemini]
  G --> V[Citation verifier<br/>drops invented ids]
  V --> H[Honesty guard<br/>caps confidence]
  H --> PG[Privacy guard<br/>story only]
  PG --> UI
```

1. **Parse.** Each source becomes dated records. CSV/TSV rows keep their columns and numeric totals, ICS events keep their duration and `CLASS:PRIVATE`, JSON arrays are read as tables, and journal lines inherit the month of the heading above them.
2. **Number.** Every record gets a citation id (`L12`). Code also computes facts per month, such as entry counts, spending totals and meeting hours, and adds them as citable `S` lines. Numeric claims therefore trace back to arithmetic, not to the model.
3. **Generate.** Gemini answers in a strict JSON Schema (`responseJsonSchema`). The prompts require a citation for every claim and an explicit note when evidence is thin. Source lines are fenced as data, so instructions hidden inside a user's file are ignored.
4. **Verify.** Every cited id is checked against the real corpus and swapped for the actual quote. Unknown ids are removed. A claim left with no valid citation is marked *No verified evidence*.
5. **Calibrate.** The honesty guard lowers confidence the model cannot justify: one quote caps it at medium, zero quotes means low, and a month with fewer than 2 entries is always low. Each automatic downgrade says why.
6. **Protect.** The story endpoint removes private lines on the server *before* calling the model. It never sees the conclusions, because those were derived with private data. A leak scan then removes any sentence that contains a word found only in private material. The UI reports both numbers.

## Features at a glance

| Step | What you get |
| --- | --- |
| **1. Sources** | Drag and drop or paste. Per-source private switch, per-line `#private` tag, *My year / Our team* perspective. Everything stays in `localStorage`. |
| **2. Insights** | Summary with an uncomfortable truth, evidence-quality gauge, energy timeline (gaps hatched, low confidence faded, entry count per month), month cards, patterns, turning points (before → after), blind spots with a reflective question. Markdown report export. |
| **3. Ask & challenge** | Grounded chat with receipts and confidence. **⚔ Challenge** on any card pre-fills a rebuttal. Verdicts (*revised / upheld / retracted*) update the cards with a visible trail. |
| **4. Plan** | Headline intention, Q1-Q4 roadmap with milestones, goals with measure, a 14-day first step, a risk predicted by last year, keep/stop habits, a reality check. Export to `.ics` (milestones and first steps land in your calendar), Markdown or clipboard. |
| **5. Story** | "Wrapped"-style slide deck (keyboard ←/→), computed highlights, privacy guard report, copy, Markdown, native share, print-to-PDF. |

## Engineering

### Code layout

```
src/
  worker.js        routing, origin check, rate limit, error mapping
  handlers.js      analyze · chat · plan · story workflows
  lib/
    parsers.js     CSV (RFC 4180), ICS, JSON, text, date detection
    corpus.js      validation, privacy tagging, numbering, citation verification
    stats.js       coverage, gaps, numeric totals, citable stat lines
    guards.js      honesty calibration, private-term leak scan
    prompts.js     system prompts and JSON Schemas
    gemini.js      Gemini REST client with model fallback chain
public/
  index.html, css/app.css
  js/              main, nav, store, api, dom, components, chart, exports, views/*
  samples/         the one-click sample year
test/              24 tests, node:test, no extra dependencies
```

No runtime dependencies. The front end is vanilla ES modules, and the only dev dependency is Wrangler.

### Security

- **Gemini key** lives in a Worker secret and never reaches the browser.
- **Same-origin only:** cross-site POSTs are refused (403) so other sites cannot spend the AI quota. `application/json` is required (415).
- **Rate limiting** uses Cloudflare's native Rate Limiting binding: 20 requests per minute per IP, checked before any model call.
- **Input limits:** 40 sources, 300k characters, 1.5 MB body, 600 characters per line. Control characters are stripped.
- **Prompt-injection hardening:** user data is fenced in `<source_lines>` and declared as data. Output is schema-constrained, then re-validated and clamped field by field.
- **No HTML injection:** the UI never uses `innerHTML`. Every string becomes a text node.
- **Headers:** strict CSP (`default-src 'self'`, no inline script or style), HSTS, `nosniff`, `no-referrer`, `frame-ancestors 'none'`, locked-down `Permissions-Policy`.
- **Data:** nothing is stored server-side. Sources live in the browser, and *Start over* wipes them.

### Efficiency

- One model call per action. Responses use a fast, high-quota model (`gemini-3.1-flash-lite`), with an automatic fallback to `gemini-3.5-flash-lite` on 429, 5xx, timeout or malformed output.
- The corpus is the stable prefix of every prompt, so Gemini's implicit context caching applies across chat turns.
- A SHA-256 fingerprint of the sources skips re-analysis when nothing changed, and marks insights *stale* when something did.
- Parsing and stats are linear, single-pass and run at the edge. Static assets are served by Cloudflare without invoking the Worker.

### Accessibility

Skip link, WAI-ARIA tabs with arrow/Home/End keys, labelled controls, switch semantics for privacy, live regions for status and chat, focus moved to panels on navigation, chart exposed as `role="img"` with a generated description plus a full data table, a slide deck announced as a carousel, visible focus rings, `prefers-reduced-motion` respected, responsive down to 360px. axe-core reports no violations.

### Tests

```bash
npm test
```

| File | Covers |
| --- | --- |
| `test/parsers.test.js` | Date formats and false positives, quoted CSV, currency parsing, ICS duration and privacy, JSON tables, heading inheritance |
| `test/corpus.test.js` | Privacy tagging, input limits, citation verification, honesty caps, leak scan, coverage and gaps |
| `test/worker.test.js` | The Worker end to end with Gemini stubbed: invented months and citations dropped, private lines never in the story prompt, leaked sentences scrubbed, chat revisions limited to real conclusions, model fallback, 403/415/400/404/429/502 paths, health output |
| `test/exports.test.js` | iCalendar dates, escaping and line folding, and the Markdown story |

CI (`.github/workflows/ci.yml`) runs the tests and a Wrangler dry-run build on every push.

## Run locally

Requires Node 20+ and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
echo "GEMINI_API_KEY=your-key" > .dev.vars
npm run dev            # http://localhost:8787
```

## Deploy (Cloudflare Workers)

```bash
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npm run deploy
```

Models are configured in `wrangler.jsonc` (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`).

## Judge's walkthrough

See [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md) for a 10-step script with expected results that exercises every feature, including the edge cases (thin months, challenges, private data).

## Limits

- Insights are only as good as the material provided; sparse input produces low-confidence output by design.
- Binary formats (PDF, XLSX) are not parsed. Export them to CSV or text first.
- Numeric dates like `04/05/2026` are read day-first unless that is impossible.
