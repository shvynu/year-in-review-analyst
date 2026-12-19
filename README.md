# Year-in-Review Analyst

A GenAI assistant that turns a person's or team's year into an honest, evidence-backed reflection. Bring journal notes, calendar exports (`.ics`), expense or activity CSVs, project logs or retrospectives. Gemini finds patterns, turning points and blind spots, answers follow-up questions, builds a realistic plan for next year, and writes a shareable story that leaves out anything you marked private.

Built for PromptWars (Build with AI). Runs on Cloudflare Workers; every AI response comes from a real Gemini API call.

**Live app:** https://year-in-review-analyst.shamedihh.workers.dev

## How it works

```
Browser (public/)                 Cloudflare Worker (src/worker.js)               Gemini
 files / pasted text  ──entries──▶  buildCorpus: number every line [L1],[L2]…
 (kept in localStorage)             strip private lines (story only)   ──prompt──▶  JSON answer
                                    verifyEvidence: replace cited ids   ◀──────────
 insights / chat / plan / story ◀── with real quotes, drop invented ids
```

1. **Numbered evidence.** Each non-empty line of every input becomes `[L12] (notes.txt:4) text`. The model must cite line ids for every claim.
2. **Verified citations.** The Worker checks each cited id against your actual input and swaps it for the real quote. Unknown ids are dropped, and a claim left with no valid evidence is flagged **"no verified evidence"** in the UI. The model cannot show you a quote you never wrote.
3. **Honesty about thin data.** Every insight carries `confidence` plus a `confidence_note`, and the analysis has an overall evidence-quality rating that names missing months or one-sided sources.
4. **Ask and challenge.** The chat keeps the last 10 turns. Pushing back ("you're wrong about April") makes the model reconsider and say what changed, or explain why the evidence does not support the claim.
5. **Plan.** Goals are grounded in demonstrated capacity and energy patterns, each with a first step, a risk and evidence, plus quarterly milestones and a realism check.
6. **Private by construction.** Mark a whole file private, or put `#private` / `[private]` on any line. Private material informs your own analysis, chat and plan, but the story endpoint removes it **on the server before the model is called**, so it cannot leak into the shared text.

## Run locally

Requires Node 20+ and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
echo "GEMINI_API_KEY=your-key" > .dev.vars
npm run dev          # http://localhost:8787
npm test
```

Try it with `samples/my-2026-notes.txt`.

## Deploy to Cloudflare

```bash
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npm run deploy
```

Static files in `public/` are served as Worker assets. Only `/api/*` and `/healthz` run Worker code. The Gemini key stays in a Worker secret and never reaches the browser.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/worker.js` | Routes (`analyze`, `chat`, `plan`, `story`), validation, rate limit |
| `lib/corpus.js` | Line numbering, private-content stripping, citation verification |
| `lib/prompts.js` | System prompts and the JSON shape each endpoint must return |
| `lib/gemini.js` | Gemini REST client with timeout and one retry |
| `public/` | Accessible vanilla JS front end (no framework, no `innerHTML`) |
| `test/` | Tests for privacy stripping and citation verification |

## Security and quality notes

- API key only in a Worker secret; strict CSP, `nosniff`, no framing (`public/_headers`).
- All user and model text is rendered with `textContent`, never HTML.
- Input limits: 50 files, 400k characters, 2 MB request body.
- The in-Worker rate limiter is per isolate. For a hard limit, add a Cloudflare Rate Limiting rule on `/api/*`.
- Accessibility: skip link, ARIA tabs with arrow-key navigation, labelled controls, live regions, visible focus, no colour-only meaning.
- Your data is stored only in your browser's `localStorage` and sent to Gemini only when you run an action. Use "Clear everything" to wipe it.

## Limits

Gemini's answers are only as good as the material you provide; thin input produces low-confidence output by design. Binary exports (PDF, XLSX) are not parsed. Export them to text or CSV first.
