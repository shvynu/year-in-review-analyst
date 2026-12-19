// Single source of truth for the UI. Changes are persisted (debounced, compressed) so a refresh never loses work.
import * as model from './insights-model.js';
import { clearState, readState, writeState } from './persistence.js';

const SAVE_DELAY_MS = 300;

const blank = () => ({
  entries: [], // { name, text, private }
  perspective: 'personal',
  analysis: null,
  coverage: null,
  analysisKey: null, // fingerprint of the sources the analysis was built from
  chat: [], // { role: 'user', text } | { role: 'assistant', reply }
  plan: null,
  planStale: false, // conclusions changed after the plan was built
  story: null,
  privacy: null,
  model: null,
});

/** The live application state; views read it and call save() after mutating it. */
export const state = blank();

/** Load the saved session, if any. Call once before the first render. */
export async function hydrate() {
  try {
    Object.assign(state, blank(), (await readState()) ?? {});
  } catch {
    // Private browsing or storage disabled: start fresh; the session still works without persistence.
  }
}

let saveTimer;
/** Persist the state after a short pause, so bursts of edits cost a single write. */
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => writeState(state).catch(() => {}), SAVE_DELAY_MS);
}

/** Forget everything: in memory and in storage. */
export async function reset() {
  clearTimeout(saveTimer);
  Object.assign(state, blank());
  await clearState().catch(() => {});
}

/** SHA-256 of what the analysis depends on, used to skip redundant AI calls and flag stale results. */
export async function fingerprint() {
  const data = new TextEncoder().encode(JSON.stringify([state.perspective, state.entries]));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Find an insight in the current analysis by id. */
export const findInsight = (id) => model.findInsight(state.analysis, id);
/** Current conclusions in the compact form the API expects. */
export const conclusions = () => model.toConclusions(state.analysis);

/** Apply chat verdicts to the current analysis and mark the plan stale if anything changed. */
export function applyRevisions(revisions) {
  const changed = model.applyRevisions(state.analysis, revisions);
  if (changed.length && state.plan) state.planStale = true;
  return changed;
}
