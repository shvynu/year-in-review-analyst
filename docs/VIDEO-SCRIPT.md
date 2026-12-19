# Demo video script (target 3:45, limit 4:00)

Record at 1366x768 or larger with the cursor visible, and zoom the browser to 110%. Open Chrome DevTools > Network once, in segment 5.
The voiceover clips are in `docs/voiceover/` (`01-intro.mp3` … `08-outro.mp3`). Drop each clip at the start of its segment.

| # | Time | Screen (type these exact values) | Voiceover |
| --- | --- | --- | --- |
| 1 | 0:00-0:20 | Live URL on the home page. Hover over the four promise cards. | 01-intro |
| 2 | 0:20-1:00 | Click **Start over**, then **Add notes** with the box empty (the toast says "Paste some notes first"). In the paste box, type `2026-02-10 Pulled an all-nighter before the demo, skipped my run` and on the next line `2026-02-18 Doctor visit for back pain #private`. Rename the note `my-notes` → **Add notes**. Drag in the 4 files from `public/samples/`. Flip **Private** on `spending-2026.csv`, then flip it back. | 02-assemble |
| 3 | 1:00-1:45 | **Assemble & analyze**. Show the summary, the evidence-quality gauge and the power-level chart (hover April, then November). Open **🔎 receipts** on a villain card. Point at a note that says "Confidence lowered automatically". | 03-intel |
| 4 | 1:45-2:20 | **Interrogate**: type `Which months drained me most, and why?` → Send. Then **⚔ Challenge** on a villain card and type `That's wrong, August was fine.` → Send. Show the Revised/Upheld card in Intel. Ask `How did November go?` to show the analyst admitting thin evidence. | 04-interrogate |
| 5 | 2:20-2:45 | DevTools Network: click the `chat` request and show the **Payload** (your lines go in) and the **Response** (JSON with evidence). Switch to **Our team** and **Re-run**: the summary now says "your team" and the wording changes. | 05-genai |
| 6 | 2:45-3:05 | **Endgame**: type `no work on weekends` → **Build my plan**. Scroll Q1-Q4 and click **Add to calendar (.ics)**. | 06-endgame |
| 7 | 3:05-3:35 | **Saga** → **Write my story**. Show the Shield protocol bar and arrow through the slides. Edge case: on Assemble, mark every source Private, go back to Saga, click **Rewrite story**, and show the error toast. | 07-saga |
| 8 | 3:35-3:50 | Back to the hero, then show the GitHub README briefly. | 08-outro |

## Voiceover text

**01-intro**: Every year has a Doomsday. Yearlens finds yours. It's a Gemini-powered year-in-review analyst that turns your journals, calendars, spending and project logs into an honest reflection, where every claim comes with receipts.

**02-assemble**: First, we assemble the evidence. I'm typing two notes live, and tagging the doctor visit hashtag private. Empty input is caught. Now I add a journal, a spending CSV, a calendar export and a team retro. Any source can be switched private with one click.

**03-intel**: One click, and Gemini reads every line. Here's the intel report: an honest summary, an evidence-quality score, and power levels month by month. April and August are the crash points. November barely registers, and the app says so instead of guessing. Every insight has receipts: real quotes from my files. If Gemini cites a line that doesn't exist, the server deletes it, and confidence is capped automatically when the evidence is thin.

**04-interrogate**: Now we interrogate the analyst. I ask which months drained me most, and it answers with evidence. Then I challenge a conclusion. Yearlens doesn't just cave. It revises, upholds or retracts the insight, explains why, and updates the card. And when I ask about November, it admits it simply doesn't know.

**05-genai**: Here's the GenAI engine at work. My numbered lines go to Gemini with a strict JSON schema, and structured, cited insights come back. Switch the perspective to our team, re-run, and the response changes. Nothing is hardcoded.

**06-endgame**: Next, the endgame. I add one rule, no work on weekends, and Gemini builds a plan sized to the energy my year actually showed: quarterly milestones, a first step for the next two weeks, and the risk most likely to derail me. One click puts it in my calendar.

**07-saga**: Finally, the saga: a shareable story. The shield protocol keeps private lines away from the model completely, and a leak scan double-checks the result. And if everything is private, there's nothing to share, so it tells me.

**08-outro**: Yearlens. Honest insights, real receipts, and a plan you can actually keep. Running live on Cloudflare with Gemini, fully tested, and open source on GitHub. The end. Or is it?
