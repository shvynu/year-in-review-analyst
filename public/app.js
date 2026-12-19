const $ = (id) => document.getElementById(id);
const STORE_KEY = 'yir.entries.v1';
const MAX_FILE_BYTES = 1_000_000;

const state = {
  entries: loadEntries(),
  analysis: null,
  chat: [],
};

function loadEntries() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(state.entries));

// ---------- tiny DOM helper (text only; never innerHTML) ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

function setStatus(msg, isError = false) {
  const s = $('status');
  s.textContent = msg;
  s.className = isError ? 'error' : '';
}

async function api(endpoint, body, busyButtons, busyMsg) {
  const buttons = busyButtons.filter(Boolean);
  buttons.forEach((b) => (b.disabled = true));
  setStatus(busyMsg);
  try {
    const res = await fetch(`/api/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    setStatus('');
    return data;
  } catch (e) {
    setStatus(e.message, true);
    return null;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

// ---------- tabs ----------
const tabs = [...document.querySelectorAll('[role=tab]')];
function selectTab(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
  tab.focus();
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) selectTab(tabs[(i + d + tabs.length) % tabs.length]);
    if (e.key === 'Home') selectTab(tabs[0]);
    if (e.key === 'End') selectTab(tabs[tabs.length - 1]);
  });
});

// ---------- entries ----------
function renderEntries() {
  const list = $('entries');
  list.replaceChildren(
    ...state.entries.map((e, i) =>
      h('li', { class: 'entry' },
        h('span', {}, `${e.name} `, h('span', { class: 'badge' }, `${e.text.split(/\r?\n/).filter(Boolean).length} lines`)),
        h('span', {},
          h('input', { type: 'checkbox', id: `priv-${i}`, checked: e.private, onchange: (ev) => { e.private = ev.target.checked; save(); } }),
          h('label', { for: `priv-${i}` }, 'Private'),
          h('button', { type: 'button', 'aria-label': `Remove ${e.name}`, onclick: () => { state.entries.splice(i, 1); save(); renderEntries(); } }, 'Remove'),
        ),
      ),
    ),
  );
  $('empty-entries').hidden = state.entries.length > 0;
  $('entry-count').textContent = state.entries.length ? `(${state.entries.length})` : '';
}

$('file').addEventListener('change', async (ev) => {
  for (const f of ev.target.files) {
    if (f.size > MAX_FILE_BYTES) { setStatus(`${f.name} is larger than 1 MB and was skipped.`, true); continue; }
    state.entries.push({ name: f.name, text: await f.text(), private: false });
  }
  ev.target.value = '';
  save();
  renderEntries();
});

$('paste-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const text = $('paste-text').value.trim();
  if (!text) return setStatus('Paste some text first.', true);
  state.entries.push({ name: $('paste-name').value.trim() || 'notes', text, private: false });
  $('paste-text').value = '';
  save();
  renderEntries();
  setStatus('Added.');
});

$('clear').addEventListener('click', () => {
  if (!confirm('Remove all entries and results from this browser?')) return;
  state.entries = []; state.analysis = null; state.chat = [];
  localStorage.removeItem(STORE_KEY);
  renderEntries(); $('insights').replaceChildren(h('p', {}, 'Run an analysis from the first tab.'));
  $('chat-log').replaceChildren(); $('plan').replaceChildren(); $('story').replaceChildren();
});

const needEntries = () => {
  if (state.entries.length) return true;
  setStatus('Add at least one note or file first.', true);
  selectTab(tabs[0]);
  return false;
};

// ---------- rendering helpers ----------
function confidenceBadges(item) {
  return [
    item.confidence ? h('span', { class: `badge ${item.confidence}` }, `${item.confidence} confidence`) : null,
    item.unsupported ? h('span', { class: 'badge unsupported' }, 'no verified evidence') : null,
  ];
}
function evidenceBlock(list) {
  if (!list?.length) return null;
  return h('details', { class: 'evidence' },
    h('summary', {}, `Evidence (${list.length})`),
    h('ul', {}, list.map((e) => h('li', {}, h('strong', {}, e.label), ': ', h('q', {}, e.text), e.private ? h('span', { class: 'badge' }, 'private') : null))),
  );
}
function item(title, ...body) {
  return h('article', { class: 'item' }, h('h4', {}, title), ...body);
}
function section(title, nodes) {
  return nodes.length ? h('section', {}, h('h3', {}, title), nodes) : null;
}
const p = (t, cls) => (t ? h('p', cls ? { class: cls } : {}, t) : null);

function renderAnalysis(a) {
  const energy = (n) => {
    const v = Math.max(1, Math.min(5, Math.round(Number(n)) || 1));
    return h('span', { class: 'energy', role: 'img', 'aria-label': `Energy ${v} of 5` }, '●'.repeat(v) + '○'.repeat(5 - v));
  };
  const eq = a.evidence_quality;
  $('insights').replaceChildren(
    h('div', { class: 'card' }, h('h3', {}, 'Summary'), p(a.summary)),
    eq ? h('div', { class: 'card' }, h('h3', {}, 'How solid is this? ', h('span', { class: `badge ${eq.level}` }, eq.level)), p(eq.note, eq.level === 'low' ? 'note' : '')) : null,
    section('Month by month', (a.months || []).map((m) =>
      item(`${m.month} ${m.headline ? '– ' + m.headline : ''}`, energy(m.energy), ' ', ...confidenceBadges(m), p(m.why), p(m.confidence_note, 'note'), evidenceBlock(m.evidence)))),
    section('Patterns', (a.patterns || []).map((x) => item(x.title, ...confidenceBadges(x), p(x.detail), p(x.confidence_note, 'note'), evidenceBlock(x.evidence)))),
    section('Turning points', (a.turning_points || []).map((x) => item(`${x.title}${x.when ? ' (' + x.when + ')' : ''}`, ...confidenceBadges(x), p(x.before && `Before: ${x.before}`), p(x.after && `After: ${x.after}`), p(x.confidence_note, 'note'), evidenceBlock(x.evidence)))),
    section('Blind spots', (a.blind_spots || []).map((x) => item(x.title, ...confidenceBadges(x), p(x.detail), p(x.confidence_note, 'note'), evidenceBlock(x.evidence)))),
  );
}

// ---------- analyze ----------
$('analyze').addEventListener('click', async () => {
  if (!needEntries()) return;
  const data = await api('analyze', { entries: state.entries }, [$('analyze')], 'Reading your year with Gemini… this can take up to a minute.');
  if (!data) return;
  state.analysis = data.analysis;
  renderAnalysis(data.analysis);
  selectTab($('tab-insights'));
  setStatus(`Analyzed ${data.lineCount} lines.`);
});

// ---------- chat ----------
const SUGGESTIONS = [
  'Which months drained me most, and why?',
  'What am I most likely not seeing about my year?',
  'Challenge your own strongest conclusion. Where might you be wrong?',
  'What gave me energy that I did too little of?',
];
$('suggestions').replaceChildren(...SUGGESTIONS.map((s) => h('button', { type: 'button', onclick: () => { $('chat-input').value = s; $('chat-input').focus(); } }, s)));

function addMessage(role, text, extra) {
  $('chat-log').append(h('div', { class: `msg ${role}` }, h('strong', {}, role === 'user' ? 'You: ' : 'Analyst: '), text, extra));
  $('chat-log').scrollTop = $('chat-log').scrollHeight;
}

$('chat-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!needEntries()) return;
  const message = $('chat-input').value.trim();
  if (!message) return;
  addMessage('user', message);
  $('chat-input').value = '';
  const history = state.chat.slice();
  const data = await api('chat', { entries: state.entries, history, message }, [ev.submitter], 'Thinking…');
  if (!data) return;
  const r = data.reply;
  state.chat.push({ role: 'user', text: message }, { role: 'assistant', text: r.answer });
  addMessage('assistant', r.answer || '(no answer)', h('div', {}, ...confidenceBadges(r), p(r.confidence_note, 'note'), evidenceBlock(r.evidence)));
});

// ---------- plan ----------
function renderPlan(pl) {
  $('plan').replaceChildren(
    pl.themes?.length ? h('div', { class: 'card' }, h('h3', {}, 'Themes'), h('ul', {}, pl.themes.map((t) => h('li', {}, t)))) : null,
    section('Goals', (pl.goals || []).map((g) => item(g.goal, ...confidenceBadges(g), p(g.why && `Why: ${g.why}`), p(g.first_step && `First step: ${g.first_step}`), p(g.risk && `Watch out: ${g.risk}`), evidenceBlock(g.evidence)))),
    section('Keep', (pl.habits_to_keep || []).map((x) => item(x.habit, ...confidenceBadges(x), evidenceBlock(x.evidence)))),
    section('Drop', (pl.habits_to_drop || []).map((x) => item(x.habit, ...confidenceBadges(x), evidenceBlock(x.evidence)))),
    pl.quarters?.length ? h('div', { class: 'card' }, h('h3', {}, 'Quarter by quarter'),
      h('table', {}, h('thead', {}, h('tr', {}, ['Quarter', 'Focus', 'Milestone'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, pl.quarters.map((q) => h('tr', {}, h('th', { scope: 'row' }, q.quarter), h('td', {}, q.focus), h('td', {}, q.milestone)))))) : null,
    pl.realism_check ? h('div', { class: 'card' }, h('h3', {}, 'Reality check'), p(pl.realism_check), p(pl.confidence_note, 'note')) : null,
  );
}
$('plan-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!needEntries()) return;
  const data = await api('plan', { entries: state.entries, guidance: $('plan-guidance').value }, [ev.submitter], 'Building your plan…');
  if (data) renderPlan(data.plan);
});

// ---------- story ----------
$('make-story').addEventListener('click', async () => {
  if (!needEntries()) return;
  const data = await api('story', { entries: state.entries }, [$('make-story')], 'Writing your story from non-private material…');
  if (!data) return;
  const s = data.story;
  const asText = [s.title, '', ...s.chapters.flatMap((c) => [c.heading, c.text, '']), s.closing].join('\n');
  $('story').replaceChildren(
    h('article', { class: 'card story' },
      h('h3', {}, s.title),
      s.chapters.map((c) => [h('h4', {}, c.heading), p(c.text)]),
      p(s.closing),
      p(s.confidence_note, 'note')),
    h('p', {}, `${data.withheld} private line${data.withheld === 1 ? '' : 's'} left out.`),
    h('div', { class: 'row' },
      h('button', { type: 'button', onclick: async () => { await navigator.clipboard.writeText(asText); setStatus('Story copied.'); } }, 'Copy story'),
      h('button', { type: 'button', onclick: () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([asText], { type: 'text/plain' })), download: 'year-in-review.txt' });
        a.click(); URL.revokeObjectURL(a.href);
      } }, 'Download .txt')),
  );
});

renderEntries();
