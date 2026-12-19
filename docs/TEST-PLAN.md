# Functional test plan

Live app: https://year-in-review-analyst.shamedihh.workers.dev

The sample year (`public/samples/`) is designed to exercise every feature:

| File                | What it contains                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `journal-2026.md`   | 32 dated entries under month headings, 2 tagged `#private` (manager argument, career coach)                                                 |
| `spending-2026.csv` | 24 expenses. Food delivery spikes in April and August. One `#private` row (coaching). November has a single row.                            |
| `calendar-2026.ics` | 20 events. Three Saturdays of release work in April, launch and support days in August. Three events are `CLASS:PRIVATE` or `CONFIDENTIAL`. |
| `team-retro-q3.md`  | Team retrospective for July-September                                                                                                       |

## Steps

| #   | Do                                                                                                | Expected                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Open the app. Check the status pill.                                                              | Shows "Gemini online · gemini-3.1-flash-lite".                                                                                                                                                                                |
| 2   | Click **Try a sample year**.                                                                      | 4 sources load and the analysis runs automatically (about 10 s). Insights open.                                                                                                                                               |
| 3   | Read the summary and the energy timeline.                                                         | April and August are the low-energy months, and July is the high point. The number under each month is its entry count. November (1 entry) is faded or not assessed.                                                          |
| 4   | Open any **🔎 receipts** on a card.                                                               | Shows exact lines with file and line or row numbers. Every quote exists in the sample files.                                                                                                                                  |
| 5   | Find a month or claim with little evidence.                                                       | Low or medium confidence chip, plus a note such as "Confidence lowered automatically: only 1 entry that month."                                                                                                               |
| 6   | Go to **Ask & challenge** and ask "Which months drained me most, and why?"                        | Names April and August with reasons (weekend work, sickness, skipped runs, delivery spend, support load), with receipts.                                                                                                      |
| 7   | On Insights, press **⚔ Challenge** on a pattern. Write "That's wrong, August was fine." and send. | The analyst either upholds the conclusion with evidence or revises it. The verdict appears in chat with a **View** button, and the card shows _Revised_ or _Upheld_ with the reason. A toast says the conclusion was updated. |
| 8   | Ask "How did November go?"                                                                        | Admits there is almost no data for November instead of guessing.                                                                                                                                                              |
| 9   | **Plan** → enter "no weekend work" → **Build my plan**.                                           | Q1-Q4 roadmap. Goals have a measure, a 14-day first step and a risk tied to last year. **Add to calendar** downloads a valid `.ics`. If you challenge again afterwards, a "Conclusions changed" banner offers a rebuild.      |
| 10  | **Story** → **Write my story**. Step through with ← →.                                            | Wrapped-style slides. The privacy bar shows "6 private lines never sent to the model". The story never mentions the career coach, leaving the job, the 2am bug fixing, the doctor or the clinic.                              |

## Edge cases

| Case                                            | Expected                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Mark every source private, then write the story | Error: "Everything is marked private, so there is nothing shareable yet."                  |
| Analyze with no sources                         | The Analyze button is disabled. The API returns 400 "Add at least one note or file first." |
| Upload a file over 1 MB                         | Skipped, with a toast explaining why.                                                      |
| Change a source after analyzing                 | Insights show "Your sources changed since this analysis" with **Re-analyze**.              |
| Analyze twice without changes                   | The second click opens saved insights instantly, with no AI call.                          |
| Reload the page mid-way                         | Everything (sources, insights, chat, plan, story) is restored from the browser.            |
| **Start over**                                  | All data is wiped from the browser.                                                        |
| Cross-site POST to `/api/analyze`               | 403.                                                                                       |
| More than 20 requests per minute from one IP    | 429 with a friendly message.                                                               |
