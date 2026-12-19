// Deterministic checks applied to model output after generation.

const RANK = { low: 0, medium: 1, high: 2 };
const LEVELS = ['low', 'medium', 'high'];

/**
 * Honesty guard: confidence may never exceed what the verified evidence supports.
 * 0 quotes -> low + unsupported; 1 quote -> at most medium. For months, sparse coverage caps it too.
 * @param {{confidence?:string, confidence_note?:string, evidence:unknown[]}} item
 * @param {number} [monthEntries] entries recorded in that month, if the item is a month
 */
export function calibrate(item, monthEntries) {
  const n = item.evidence.length;
  let cap = n === 0 ? 0 : n === 1 ? 1 : 2;
  if (monthEntries !== undefined) cap = Math.min(cap, monthEntries < 2 ? 0 : monthEntries < 4 ? 1 : 2);
  const claimed = RANK[item.confidence] ?? 0;
  const out = { ...item, confidence: LEVELS[Math.min(claimed, cap)] };
  if (n === 0) out.unsupported = true;
  if (claimed > cap) {
    const why =
      n === 0
        ? 'no verified quote supports it'
        : monthEntries !== undefined && monthEntries < 4
          ? `only ${monthEntries} entr${monthEntries === 1 ? 'y' : 'ies'} that month`
          : `only ${n} supporting quote`;
    out.confidence_note = [item.confidence_note, `Confidence lowered automatically: ${why}.`].filter(Boolean).join(' ');
  }
  return out;
}

const STOP = new Set(
  'that this with from have were been they them their there about would could should after before again because while which where when what your yours into than then also just like very more most much many some such only over under week weeks month months year years today day days time work worked working felt feel feeling still really'.split(
    ' ',
  ),
);
const tokens = (text) => text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];

/** Words that appear only in private material: if any shows up in shareable text, that text is suspect. */
export function sensitiveTerms(privateTexts, publicTexts) {
  const publicSet = new Set(publicTexts.flatMap(tokens));
  return new Set(privateTexts.flatMap(tokens).filter((t) => !STOP.has(t) && !publicSet.has(t)));
}

/** Privacy guard: drop any sentence that contains a private-only term. Returns the cleaned text and how many sentences were removed. */
export function scrubText(text, terms) {
  if (!terms.size || !text) return { text, removed: 0 };
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !tokens(s).some((t) => terms.has(t)));
  return { text: kept.join(' '), removed: sentences.length - kept.length };
}
