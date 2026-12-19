// Application state, persisted to localStorage so a refresh never loses work.

const KEY = 'yearlens.v2';
const INSIGHT_GROUPS = ['months', 'patterns', 'turning_points', 'blind_spots'];

const blank = () => ({
  entries: [], // { name, text, private }
  perspective: 'personal',
  analysis: null,
  coverage: null,
  analysisKey: null, // fingerprint of the sources the analysis was built from
  chat: [], // { role: 'user' | 'assistant', text, reply? }
  plan: null,
  planStale: false,
  story: null,
  privacy: null,
  model: null,
});

export const state = load();

function load() {
  try {
    return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return blank();
  }
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full or disabled: the session still works, it just won't survive a reload.
  }
}

export function reset() {
  Object.assign(state, blank());
  localStorage.removeItem(KEY);
}

/** SHA-256 of what the analysis depends on, used to skip redundant AI calls. */
export async function fingerprint() {
  const data = new TextEncoder().encode(JSON.stringify([state.perspective, state.entries]));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const allInsights = () => (state.analysis ? INSIGHT_GROUPS.flatMap((g) => state.analysis[g] ?? []) : []);
export const findInsight = (id) => allInsights().find((i) => i.id === id);

/** Compact view of current conclusions sent with chat and plan requests. */
export const conclusions = () => allInsights().map(({ id, title, detail, status }) => ({ id, title, detail, status }));

/** Apply the analyst's verdicts from a chat turn to the stored insights. Returns the affected insights. */
export function applyRevisions(revisions) {
  const changed = [];
  for (const r of revisions ?? []) {
    const item = findInsight(r.target_id);
    if (!item) continue;
    item.history = [...(item.history ?? []), { verdict: r.verdict, reason: r.reason, previous: { title: item.title, detail: item.detail } }];
    item.status = r.verdict;
    if (r.verdict === 'revised') {
      if (r.new_title) item.title = r.new_title;
      if (r.new_detail) item.detail = r.new_detail;
    }
    changed.push(item);
  }
  if (changed.length && state.plan) state.planStale = true; // the plan was built on the old conclusions
  return changed;
}
