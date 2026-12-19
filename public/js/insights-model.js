// Pure functions over an analysis result. No DOM or storage access, so they are unit-tested in Node.

/** Insight groups that can be challenged in chat, in display order. */
const INSIGHT_GROUPS = Object.freeze(['months', 'patterns', 'turning_points', 'blind_spots']);

/**
 * Flatten every challengeable insight in an analysis.
 * @param {object | null} analysis
 * @returns {object[]}
 */
export const listInsights = (analysis) => (analysis ? INSIGHT_GROUPS.flatMap((group) => analysis[group] ?? []) : []);

/**
 * @param {object | null} analysis
 * @param {string} id insight id such as "P2" or "M2026-04"
 */
export const findInsight = (analysis, id) => listInsights(analysis).find((item) => item.id === id);

/**
 * Compact view of the current conclusions, sent with chat and plan requests so the model
 * can reference (and revise) them by id.
 * @param {object | null} analysis
 * @returns {{id:string, title:string, detail:string, status:string}[]}
 */
export const toConclusions = (analysis) => listInsights(analysis).map(({ id, title, detail, status }) => ({ id, title, detail, status }));

/**
 * Apply the analyst's verdicts from a chat turn. Each change is recorded in the insight's
 * `history` so the UI can show what the conclusion said before and why it changed.
 * Verdicts for unknown ids are ignored.
 * @param {object | null} analysis mutated in place
 * @param {{target_id:string, verdict:'upheld'|'revised'|'retracted', reason:string, new_title?:string, new_detail?:string}[]} revisions
 * @returns {object[]} the insights that changed
 */
export function applyRevisions(analysis, revisions = []) {
  const changed = [];
  for (const revision of revisions) {
    const item = findInsight(analysis, revision.target_id);
    if (!item) continue;
    item.history = [
      ...(item.history ?? []),
      { verdict: revision.verdict, reason: revision.reason, previous: { title: item.title, detail: item.detail } },
    ];
    item.status = revision.verdict;
    if (revision.verdict === 'revised') {
      item.title = revision.new_title || item.title;
      item.detail = revision.new_detail || item.detail;
    }
    changed.push(item);
  }
  return changed;
}
