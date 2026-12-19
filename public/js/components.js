// Reusable presentational pieces: confidence, evidence receipts, insight cards.
import { h } from './dom.js';

const LEVEL_RANK = { low: 1, medium: 2, high: 3 };
const ENERGY_WORDS = ['', 'Drained', 'Strained', 'Steady', 'Good', 'Energised'];

/** Chip with a three-bar meter and text, so confidence is never conveyed by colour alone. */
export function confidenceChip(level) {
  const rank = LEVEL_RANK[level] ?? 1;
  return h(
    'span',
    { class: `chip conf-${level}` },
    h(
      'span',
      { class: 'meter', 'aria-hidden': 'true' },
      [1, 2, 3].map((n) => h('i', { class: n <= rank ? 'on' : '' })),
    ),
    `${level[0].toUpperCase()}${level.slice(1)} confidence`,
  );
}

/** Expandable list of verified quotes ("receipts"), or a warning chip when a claim has none. */
export function evidenceDetails(evidence, unsupported) {
  if (unsupported || !evidence?.length) return h('span', { class: 'chip conf-low' }, 'No verified evidence');
  return h(
    'details',
    { class: 'evidence' },
    h('summary', {}, h('span', { 'aria-hidden': 'true' }, '🔎'), ` ${evidence.length} receipt${evidence.length === 1 ? '' : 's'}`),
    h(
      'ul',
      { class: 'quotes' },
      evidence.map((e) => h('li', {}, h('span', { class: 'src' }, e.label, e.private ? ' · private' : ''), h('q', {}, e.text))),
    ),
  );
}

/** Coloured 1-5 energy label with a word, readable without colour. */
export function energyBadge(energy) {
  return h('span', { class: `energy-badge e${energy}` }, `${energy}/5 · ${ENERGY_WORDS[energy]}`);
}

const STATUS_LABEL = { revised: 'Revised after challenge', upheld: 'Upheld after challenge', retracted: 'Retracted' };

function statusChip(status) {
  return STATUS_LABEL[status] ? h('span', { class: `chip status-${status}` }, STATUS_LABEL[status]) : null;
}

function revisionTrail(item) {
  const last = item.history?.at(-1);
  if (!last) return null;
  return h(
    'div',
    { class: `revision ${last.verdict}` },
    h('strong', {}, `${STATUS_LABEL[last.verdict]}: `),
    last.reason,
    last.verdict === 'revised' && last.previous.detail !== item.detail
      ? h('div', { class: 'muted' }, `Previously: ${last.previous.detail}`)
      : null,
  );
}

/**
 * @param {object} item an insight from the analysis
 * @param {{ onChallenge?: (item:object) => void, body?: Node[] }} [opts]
 */
export function insightCard(item, { onChallenge, body = [] } = {}) {
  return h(
    'article',
    {
      class: `insight status-${item.status ?? 'active'}`,
      id: `insight-${item.id}`,
      tabindex: '-1',
      'aria-labelledby': `insight-${item.id}-title`,
    },
    h('div', { class: 'insight-head' }, h('h4', { id: `insight-${item.id}-title` }, item.title || 'Untitled'), statusChip(item.status)),
    h('div', { class: 'insight-body' }, item.detail ? h('p', {}, item.detail) : null, body),
    item.confidence_note ? h('p', { class: 'note' }, item.confidence_note) : null,
    revisionTrail(item),
    h(
      'div',
      { class: 'insight-foot' },
      confidenceChip(item.confidence),
      evidenceDetails(item.evidence, item.unsupported),
      onChallenge && item.status !== 'retracted'
        ? h(
            'button',
            { class: 'btn sm ghost', type: 'button', onclick: () => onChallenge(item), 'aria-label': `Challenge: ${item.title}` },
            h('span', { 'aria-hidden': 'true' }, '⚔'),
            ' Challenge',
          )
        : null,
    ),
  );
}

/** Scroll to an insight card, move focus to it and briefly highlight it. */
export function flashInsight(id) {
  const el = document.getElementById(`insight-${id}`);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.focus({ preventScroll: true });
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}
