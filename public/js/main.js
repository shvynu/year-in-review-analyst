// App bootstrap: wires the five steps together and owns the analysis workflow.
import { health, post } from './api.js';
import { flashInsight } from './components.js';
import { $, busy, loading, toast } from './dom.js';
import { go, markDone } from './nav.js';
import { fingerprint, hydrate, reset, save, state } from './store.js';
import { initAsk, prefill, renderAsk } from './views/ask.js';
import { renderInsights } from './views/insights.js';
import { initPlan, renderPlan } from './views/plan.js';
import { addEntry, initSources, renderSources } from './views/sources.js';
import { initStory, renderStory } from './views/story.js';

const SAMPLE_FILES = ['journal-2026.md', 'spending-2026.csv', 'calendar-2026.ics', 'team-retro-q3.md'];

async function isUpToDate() {
  return Boolean(state.analysis) && state.analysisKey === (await fingerprint());
}

function challenge(item) {
  go('ask');
  prefill(`I disagree with "${item.title}" because `);
}

function showInsight(id) {
  go('insights');
  requestAnimationFrame(() => flashInsight(id));
}

async function renderAll() {
  const upToDate = await isUpToDate();
  renderSources({ upToDate, onChange: renderAll });
  renderInsights({ stale: Boolean(state.analysis) && !upToDate, onChallenge: challenge, onReanalyze: () => analyze(true), onGo: go });
  renderAsk();
  renderPlan();
  renderStory();
  document.body.classList.toggle('has-data', state.entries.length > 0);
  markDone('sources', state.entries.length > 0);
  markDone('insights', Boolean(state.analysis));
  markDone('ask', state.chat.length > 0);
  markDone('plan', Boolean(state.plan));
  markDone('story', Boolean(state.story));
}

async function analyze(force) {
  if (!state.entries.length) {
    toast('Add at least one source first.', 'error');
    return;
  }
  const key = await fingerprint();
  if (!force && state.analysis && state.analysisKey === key) {
    go('insights');
    return;
  }
  go('insights');
  $('insights').replaceChildren(
    loading('Scanning 14,000,605 timelines… fine, just yours. Then checking every citation against your data.'),
  );
  try {
    const data = await busy($('analyze'), () => post('analyze', { entries: state.entries, perspective: state.perspective }));
    Object.assign(state, {
      analysis: data.analysis,
      coverage: data.coverage,
      analysisKey: key,
      model: data.model,
      planStale: Boolean(state.plan),
    });
    save();
    toast('Analysis ready. Open any 🔎 receipt to see the evidence.', 'success');
  } catch (e) {
    toast(e.message, 'error');
  }
  await renderAll();
}

async function loadSample() {
  const button = $('load-sample');
  await busy(button, async () => {
    try {
      const files = await Promise.all(
        SAMPLE_FILES.map(async (name) => {
          const res = await fetch(`/samples/${name}`);
          if (!res.ok) throw new Error(`Could not load ${name}`);
          return [name, await res.text()];
        }),
      );
      await reset();
      for (const [name, text] of files) addEntry(name, text);
      save();
      await renderAll();
      toast('Sample year loaded: a journal, spending, a calendar and a team retro. Analyzing now…');
    } catch (e) {
      toast(e.message, 'error');
      return;
    }
    await analyze(true);
  });
}

async function checkHealth() {
  const pill = $('ai-status');
  const [dot, label] = pill.children;
  try {
    const h = await health();
    dot.className = `dot ${h.ai ? 'ok' : 'bad'}`;
    label.textContent = h.ai ? `Gemini online · ${h.models[0]}` : 'AI not configured';
  } catch {
    dot.className = 'dot bad';
    label.textContent = 'Offline';
  }
}

const updated = () => renderAll();

// Restore the saved session before any view reads state.
await hydrate();
initSources({ onChange: renderAll, onAnalyze: analyze });
initAsk({ onGo: go, onRevised: updated, onShowInsight: showInsight });
initPlan({ onGo: go, onUpdated: updated });
initStory({ onGo: go, onUpdated: updated });

$('load-sample').addEventListener('click', loadSample);
$('hero-add').addEventListener('click', (e) => {
  e.preventDefault();
  go('sources');
});
$('reset').addEventListener('click', async () => {
  if (!confirm('Remove all sources and results from this browser?')) return;
  await reset();
  await renderAll();
  go('sources');
  toast('Everything cleared.');
});

renderAll();
checkHealth();
