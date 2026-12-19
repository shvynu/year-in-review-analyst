// Step 3: conversational Q&A where the user can challenge and reshape conclusions.
import { post } from '../api.js';
import { confidenceChip, evidenceDetails } from '../components.js';
import { $, busy, h, mount, paragraphs, toast } from '../dom.js';
import { applyRevisions, conclusions, findInsight, save, state } from '../store.js';

const BASE_SUGGESTIONS = [
  'Which months drained me most, and why?',
  'What gave me energy that I did too little of?',
  'What am I most likely not seeing about this year?',
  'Where is your evidence weakest? What would you need to be sure?',
];
const VERDICT = { revised: '↻ Revised', upheld: '✓ Upheld', retracted: '✕ Retracted' };

let ctx;

function assistantMessage(reply) {
  return h('div', { class: 'msg assistant' },
    h('div', { class: 'who' }, 'Yearlens'),
    paragraphs(reply.answer),
    reply.confidence_note ? h('p', { class: 'note muted' }, reply.confidence_note) : null,
    reply.revisions?.map((r) => {
      const item = findInsight(r.target_id);
      return h('div', { class: `revision ${r.verdict}` },
        h('strong', {}, `${VERDICT[r.verdict]}: `), item?.title ?? r.target_id, '. ', r.reason, ' ',
        item ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => ctx.onShowInsight(r.target_id) }, 'View') : null);
    }),
    h('div', { class: 'meta' }, confidenceChip(reply.confidence), evidenceDetails(reply.evidence, reply.unsupported)));
}

export function renderAsk() {
  const log = $('chat-log');
  mount(log,
    state.chat.length
      ? state.chat.map((m) => (m.role === 'user' ? h('div', { class: 'msg user' }, h('div', { class: 'who' }, 'You'), paragraphs(m.text)) : assistantMessage(m.reply)))
      : h('div', { class: 'empty' }, 'Ask a question about your year, or press ⚔ Challenge on any insight.'),
  );
  log.scrollTop = log.scrollHeight;

  const challengeable = state.analysis?.patterns?.find((p) => p.status === 'active');
  const suggestions = challengeable ? [...BASE_SUGGESTIONS, `I disagree with "${challengeable.title}". Convince me or change your mind.`] : BASE_SUGGESTIONS;
  $('suggestions').replaceChildren(...suggestions.map((text) => h('button', { class: 'suggestion', type: 'button', onclick: () => prefill(text) }, text)));
}

export function prefill(text) {
  const input = $('chat-input');
  input.value = text;
  input.focus();
  input.setSelectionRange(text.length, text.length);
}

async function send(message) {
  if (!state.entries.length) {
    toast('Add your sources first.', 'error');
    ctx.onGo('sources');
    return;
  }
  const history = state.chat.map((m) => ({ role: m.role, text: m.role === 'user' ? m.text : m.reply.answer }));
  state.chat.push({ role: 'user', text: message });
  renderAsk();
  const typing = h('div', { class: 'msg assistant', 'aria-label': 'Yearlens is thinking' }, h('span', { class: 'typing' }, h('i'), h('i'), h('i')));
  $('chat-log').append(typing);
  $('chat-log').scrollTop = $('chat-log').scrollHeight;

  try {
    const data = await busy($('chat-send'), () => post('chat', { entries: state.entries, perspective: state.perspective, conclusions: conclusions(), history, message }));
    state.chat.push({ role: 'assistant', reply: data.reply });
    const changed = applyRevisions(data.reply.revisions);
    save();
    if (changed.length) {
      toast(`${changed.length} conclusion${changed.length === 1 ? '' : 's'} updated in Insights.`, 'success');
      ctx.onRevised();
    }
  } catch (e) {
    state.chat.pop();
    $('chat-input').value = message;
    toast(e.message, 'error');
  } finally {
    typing.remove();
    renderAsk();
  }
}

export function initAsk(context) {
  ctx = context;
  $('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const message = $('chat-input').value.trim();
    if (!message) return;
    $('chat-input').value = '';
    send(message);
  });
  $('chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('chat-form').requestSubmit();
    }
  });
}
