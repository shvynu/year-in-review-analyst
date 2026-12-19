// Step 3: conversational Q&A where the user can challenge and reshape conclusions.
// The log is append-only (role="log"), so screen readers announce exactly one new message at a time.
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

/** @type {{ onGo:(tab:string)=>void, onRevised:()=>void, onShowInsight:(id:string)=>void }} */
let ctx;

const userMessage = (text) => h('div', { class: 'msg user' }, h('div', { class: 'who' }, 'You'), paragraphs(text));

function assistantMessage(reply) {
  return h(
    'div',
    { class: 'msg assistant' },
    h('div', { class: 'who' }, 'Yearlens'),
    paragraphs(reply.answer),
    reply.confidence_note ? h('p', { class: 'note muted' }, reply.confidence_note) : null,
    reply.revisions?.map((r) => {
      const item = findInsight(r.target_id);
      return h(
        'div',
        { class: `revision ${r.verdict}` },
        h('strong', {}, `${VERDICT[r.verdict]}: `),
        item?.title ?? r.target_id,
        '. ',
        r.reason,
        ' ',
        item ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => ctx.onShowInsight(r.target_id) }, 'View') : null,
      );
    }),
    h('div', { class: 'meta' }, confidenceChip(reply.confidence), evidenceDetails(reply.evidence, reply.unsupported)),
  );
}

const messageNode = (m) => (m.role === 'user' ? userMessage(m.text) : assistantMessage(m.reply));

function appendToLog(node) {
  const log = $('chat-log');
  log.querySelector('.empty')?.remove();
  log.append(node);
  log.scrollTop = log.scrollHeight;
}

function renderSuggestions() {
  const challengeable = state.analysis?.patterns?.find((p) => p.status === 'active');
  const suggestions = challengeable
    ? [...BASE_SUGGESTIONS, `I disagree with "${challengeable.title}". Convince me or change your mind.`]
    : BASE_SUGGESTIONS;
  mount(
    $('suggestions'),
    suggestions.map((text) => h('button', { class: 'suggestion', type: 'button', onclick: () => prefill(text) }, text)),
  );
}

/** Rebuild the log only when it no longer matches state (first load, reset); otherwise leave it untouched. */
export function renderAsk() {
  const log = $('chat-log');
  if (Number(log.dataset.count) !== state.chat.length) {
    mount(
      log,
      state.chat.length
        ? state.chat.map(messageNode)
        : h('div', { class: 'empty' }, 'Ask a question about your year, or press ⚔ Challenge on any insight.'),
    );
    log.dataset.count = String(state.chat.length);
    log.scrollTop = log.scrollHeight;
  }
  renderSuggestions();
}

/** Put text in the chat box and focus it, e.g. after pressing Challenge. */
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
  const log = $('chat-log');
  const history = state.chat.map((m) => ({ role: m.role, text: m.role === 'user' ? m.text : m.reply.answer }));
  const sent = userMessage(message);
  appendToLog(sent);
  const typing = h('div', { class: 'msg assistant', 'aria-hidden': 'true' }, h('span', { class: 'typing' }, h('i'), h('i'), h('i')));
  appendToLog(typing);
  log.setAttribute('aria-busy', 'true');

  try {
    const data = await busy($('chat-send'), () =>
      post('chat', { entries: state.entries, perspective: state.perspective, conclusions: conclusions(), history, message }),
    );
    typing.remove();
    log.removeAttribute('aria-busy');
    state.chat.push({ role: 'user', text: message }, { role: 'assistant', reply: data.reply });
    const changed = applyRevisions(data.reply.revisions);
    appendToLog(assistantMessage(data.reply));
    log.dataset.count = String(state.chat.length);
    save();
    if (changed.length) {
      toast(`${changed.length} conclusion${changed.length === 1 ? '' : 's'} updated in Intel.`, 'success');
      ctx.onRevised();
    }
  } catch (e) {
    typing.remove();
    sent.remove();
    log.removeAttribute('aria-busy');
    $('chat-input').value = message;
    toast(e.message, 'error');
  }
}

/** @param {typeof ctx} context */
export function initAsk(context) {
  ctx = context;
  $('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const message = $('chat-input').value.trim();
    if (!message) return;
    $('chat-input').value = '';
    send(message);
  });
  // Enter sends, Shift+Enter adds a new line.
  $('chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('chat-form').requestSubmit();
    }
  });
}
