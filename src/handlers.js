// The four product workflows. Each handler validates input, grounds the model in numbered lines,
// then verifies and normalises what comes back before anything reaches the browser.
import { InputError, indexLines, numberLines, parseEntries, verifyEvidence } from './lib/corpus.js';
import { calibrate, scrubText, sensitiveTerms } from './lib/guards.js';
import { computeCoverage, countsByMonth, statLines } from './lib/stats.js';
import {
  ANALYZE_SCHEMA,
  CHAT_SCHEMA,
  PLAN_SCHEMA,
  STORY_SCHEMA,
  analyzeSystem,
  chatSystem,
  conclusionsBlock,
  planSystem,
  sourceBlock,
  storySystem,
} from './lib/prompts.js';

const LEVELS = ['low', 'medium', 'high'];
const STATUSES = ['active', 'upheld', 'revised', 'retracted'];
const CONCLUSION_ID = /^(?:[PTB]\d{1,3}|M\d{4}-\d{2})$/;

const INLINE_CITATIONS = /\s*[[(](?:[LS]\d+[,;\s]*)+[\])]/g;
/** Clean model prose: citations belong in `evidence`, so inline "[L3, S2]" markers are removed. */
const text = (v, max = 1200) => (typeof v === 'string' ? v.replace(INLINE_CITATIONS, '').trim().slice(0, max) : '');
const oneOf = (v, options, fallback) => (options.includes(v) ? v : fallback);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const user = (t) => ({ role: 'user', parts: [{ text: t }] });
const model = (t) => ({ role: 'model', parts: [{ text: t }] });
const perspectiveOf = (body) => oneOf(body.perspective, ['personal', 'team'], 'personal');
const monthLabel = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Parse, number and index the user's sources, plus computed stat lines. */
function ground(records) {
  const lines = numberLines(records);
  const coverage = computeCoverage(lines);
  const stats = statLines(coverage);
  return { lines, coverage, stats, index: indexLines(lines, stats), block: sourceBlock(lines, stats) };
}

function readConclusions(value) {
  return list(value, 80)
    .filter((c) => CONCLUSION_ID.test(c?.id))
    .map((c) => ({ id: c.id, title: text(c.title, 200), detail: text(c.detail, 800), status: oneOf(c.status, STATUSES, 'active') }));
}

function readHistory(value) {
  return list(value, 40)
    .slice(-12)
    .filter((t) => typeof t?.text === 'string' && (t.role === 'user' || t.role === 'assistant'))
    .map((t) => (t.role === 'user' ? user(t.text.slice(0, 3000)) : model(t.text.slice(0, 3000))));
}

const insight =
  (prefix, extra = () => ({})) =>
  (x, i) =>
    calibrate({
      id: `${prefix}${i + 1}`,
      title: text(x.title, 160),
      detail: text(x.detail),
      confidence: oneOf(x.confidence, LEVELS, 'low'),
      confidence_note: text(x.confidence_note, 400),
      evidence: x.evidence ?? [],
      status: 'active',
      ...extra(x),
    });

/**
 * @typedef {(options:{system:string, schema:object, contents:object[]}) => Promise<{data:object, model:string}>} Ask
 *   Performs one schema-constrained Gemini call (see lib/gemini.js).
 */

/**
 * Full analysis: summary, evidence quality, months, patterns, turning points and blind spots.
 * @param {{entries:unknown, perspective?:string}} body
 * @param {Ask} ask
 */
export async function analyze(body, ask) {
  const g = ground(parseEntries(body.entries));
  const { data, model: used } = await ask({
    system: analyzeSystem(perspectiveOf(body)),
    schema: ANALYZE_SCHEMA,
    contents: [user(g.block)],
  });
  const v = verifyEvidence(data, g.index);
  const counts = countsByMonth(g.coverage);

  // Keep one assessment per month, and only for months that actually have entries:
  // the model may not invent a month the data never mentions.
  const byMonth = new Map();
  for (const m of list(v.months, 36)) {
    if (counts.get(m.month) > 0 && !byMonth.has(m.month)) byMonth.set(m.month, m);
  }
  const months = [...byMonth.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) =>
      calibrate(
        {
          id: `M${m.month}`,
          month: m.month,
          label: monthLabel(m.month),
          energy: Math.min(5, Math.max(1, Math.round(Number(m.energy)) || 3)),
          title: text(m.headline, 120),
          detail: text(m.why),
          confidence: oneOf(m.confidence, LEVELS, 'low'),
          confidence_note: text(m.confidence_note, 400),
          evidence: m.evidence ?? [],
          status: 'active',
        },
        counts.get(m.month),
      ),
    );

  return {
    model: used,
    coverage: g.coverage,
    analysis: {
      summary: text(v.summary, 1500),
      themes: list(v.themes, 6)
        .map((t) => text(t, 40))
        .filter(Boolean),
      evidence_quality: { level: oneOf(v.evidence_quality?.level, LEVELS, 'low'), note: text(v.evidence_quality?.note, 600) },
      months,
      patterns: list(v.patterns, 8).map(insight('P')),
      turning_points: list(v.turning_points, 6).map(
        insight('T', (x) => ({ when: text(x.when, 40), before: text(x.before, 400), after: text(x.after, 400) })),
      ),
      blind_spots: list(v.blind_spots, 6).map(insight('B', (x) => ({ question: text(x.question, 300) }))),
    },
  };
}

/**
 * One conversational turn. The model may revise, uphold or retract conclusions by id;
 * verdicts that target ids the client did not send are discarded.
 * @param {{entries:unknown, perspective?:string, message:unknown, history?:unknown, conclusions?:unknown}} body
 * @param {Ask} ask
 */
export async function chat(body, ask) {
  const message = text(body.message, 2000);
  if (!message) throw new InputError('Type a question first.');
  const g = ground(parseEntries(body.entries));
  const conclusions = readConclusions(body.conclusions);
  const { data, model: used } = await ask({
    system: chatSystem(perspectiveOf(body)),
    schema: CHAT_SCHEMA,
    contents: [
      user(g.block + conclusionsBlock(conclusions)),
      model('Ready. I will answer only from these lines, cite ids, and revise conclusions only when the evidence warrants it.'),
      ...readHistory(body.history),
      user(message),
    ],
  });
  const v = verifyEvidence(data, g.index);
  const known = new Set(conclusions.map((c) => c.id));
  const reply = calibrate({
    answer: text(v.answer, 4000),
    confidence: oneOf(v.confidence, LEVELS, 'low'),
    confidence_note: text(v.confidence_note, 400),
    evidence: v.evidence ?? [],
  });
  reply.revisions = list(v.revisions, 10)
    .filter((r) => known.has(r?.target_id))
    .map((r) => ({
      target_id: r.target_id,
      verdict: oneOf(r.verdict, ['upheld', 'revised', 'retracted'], 'upheld'),
      reason: text(r.reason, 600),
      new_title: text(r.new_title, 160),
      new_detail: text(r.new_detail),
    }));
  return { model: used, reply };
}

/**
 * Plan for the year ahead, grounded in the data and in the current (non-retracted) conclusions.
 * @param {{entries:unknown, perspective?:string, conclusions?:unknown, guidance?:unknown}} body
 * @param {Ask} ask
 */
export async function plan(body, ask) {
  const g = ground(parseEntries(body.entries));
  const conclusions = readConclusions(body.conclusions).filter((c) => c.status !== 'retracted');
  const guidance = text(body.guidance, 500);
  const { data, model: used } = await ask({
    system: planSystem(perspectiveOf(body)),
    schema: PLAN_SCHEMA,
    contents: [user(`${g.block}${conclusionsBlock(conclusions)}${guidance ? `\n<user_guidance>${guidance}</user_guidance>` : ''}`)],
  });
  const v = verifyEvidence(data, g.index);
  const habit = (h) => calibrate({ habit: text(h.habit, 200), confidence: 'high', evidence: h.evidence ?? [] });
  const order = ['Q1', 'Q2', 'Q3', 'Q4'];
  return {
    model: used,
    plan: {
      headline: text(v.headline, 300),
      themes: list(v.themes, 6)
        .map((t) => text(t, 40))
        .filter(Boolean),
      goals: list(v.goals, 6).map((x) =>
        calibrate({
          goal: text(x.goal, 160),
          why: text(x.why, 500),
          measure: text(x.measure, 300),
          first_step: text(x.first_step, 300),
          risk: text(x.risk, 300),
          quarter: oneOf(x.quarter, order, 'Q1'),
          confidence: oneOf(x.confidence, LEVELS, 'low'),
          evidence: x.evidence ?? [],
        }),
      ),
      keep: list(v.keep, 6).map(habit),
      stop: list(v.stop, 6).map(habit),
      quarters: list(v.quarters, 8)
        .filter((q) => order.includes(q.quarter))
        .sort((a, b) => order.indexOf(a.quarter) - order.indexOf(b.quarter))
        .map((q) => ({ quarter: q.quarter, focus: text(q.focus, 160), milestone: text(q.milestone, 300) })),
      realism_check: text(v.realism_check, 1000),
      confidence_note: text(v.confidence_note, 500),
    },
  };
}

/**
 * The shareable story is built from non-private lines only. Conclusions are deliberately not sent,
 * because they were derived with private material. A deterministic scrub then removes any sentence
 * that still contains a word found only in private lines.
 * @param {{entries:unknown, perspective?:string}} body
 * @param {Ask} ask
 */
export async function story(body, ask) {
  const records = parseEntries(body.entries);
  const shareable = records.filter((r) => !r.private);
  if (!shareable.length) throw new InputError('Everything is marked private, so there is nothing shareable yet.');
  const g = ground(shareable);
  const { data, model: used } = await ask({ system: storySystem(perspectiveOf(body)), schema: STORY_SCHEMA, contents: [user(g.block)] });
  const v = verifyEvidence(data, g.index);

  const terms = sensitiveTerms(
    records.filter((r) => r.private).map((r) => r.text),
    shareable.map((r) => r.text),
  );
  let removed = 0;
  const clean = (s) => {
    const r = scrubText(s, terms);
    removed += r.removed;
    return r.text;
  };

  const busiest = g.coverage.months.reduce((best, m) => (m.count > (best?.count ?? 0) ? m : best), null);
  return {
    model: used,
    story: {
      title: clean(text(v.title, 120)) || 'A year in review',
      tagline: clean(text(v.tagline, 200)),
      chapters: list(v.chapters, 8)
        .map((c) => ({
          heading: clean(text(c.heading, 120)),
          period: clean(text(c.period, 40)),
          text: clean(text(c.text, 900)),
          grounded: (c.evidence ?? []).length,
        }))
        .filter((c) => c.text),
      closing: clean(text(v.closing, 500)),
      confidence_note: clean(text(v.confidence_note, 400)),
      highlights: [
        { label: 'Moments captured', value: String(g.lines.length) },
        { label: 'Months covered', value: String(g.coverage.months.filter((m) => m.count).length) },
        { label: 'Sources', value: String(g.coverage.sources.length) },
        busiest && { label: 'Busiest month', value: monthLabel(busiest.month) },
      ].filter(Boolean),
    },
    privacy: { withheldLines: records.length - shareable.length, removedSentences: removed },
  };
}
