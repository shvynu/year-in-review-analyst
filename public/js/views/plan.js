// Step 4: a realistic plan for the year ahead, exportable to calendar and Markdown.
import { post } from '../api.js';
import { confidenceChip, evidenceDetails } from '../components.js';
import { $, busy, download, h, loading, mount, toast } from '../dom.js';
import { planIcs, planMarkdown } from '../exports.js';
import { conclusions, save, state } from '../store.js';

let ctx;
const planYear = () => (state.coverage?.to ? Number(state.coverage.to.slice(0, 4)) + 1 : new Date().getFullYear() + 1);

function goalCard(g) {
  return h(
    'article',
    { class: 'goal' },
    h('h4', {}, g.goal),
    h(
      'dl',
      {},
      h('dt', {}, 'Measure'),
      h('dd', {}, g.measure),
      h('dt', {}, 'First step (next 14 days)'),
      h('dd', {}, g.first_step),
      h('dt', {}, 'Watch out'),
      h('dd', {}, g.risk),
      h('dt', {}, 'Why'),
      h('dd', {}, g.why),
    ),
    h('div', { class: 'row' }, confidenceChip(g.confidence), evidenceDetails(g.evidence, g.unsupported)),
  );
}

function habitList(title, items, icon) {
  return h(
    'div',
    { class: 'card keepstop' },
    h('h3', {}, `${icon} ${title}`),
    items.length
      ? h(
          'ul',
          {},
          items.map((x) => h('li', {}, x.habit, evidenceDetails(x.evidence, x.unsupported))),
        )
      : h('p', { class: 'muted' }, 'Nothing clear from the data.'),
  );
}

/** Render the saved plan: headline, quarterly roadmap, keep/stop habits and a reality check. */
export function renderPlan() {
  const root = $('plan');
  const p = state.plan;
  if (!p) {
    root.replaceChildren();
    return;
  }
  const year = planYear();
  const quarters = p.quarters.length ? p.quarters : ['Q1', 'Q2', 'Q3', 'Q4'].map((quarter) => ({ quarter, focus: '', milestone: '' }));
  mount(
    root,
    state.planStale
      ? h(
          'div',
          { class: 'stale', role: 'note' },
          h('span', {}, '⚠ Conclusions changed since this plan was built.'),
          h('button', { class: 'btn sm', type: 'button', onclick: () => $('plan-form').requestSubmit() }, 'Rebuild plan'),
        )
      : null,
    h(
      'article',
      { class: 'card summary-card' },
      h('p', { class: 'eyebrow' }, `Your ${year}`),
      h('p', { class: 'plan-headline' }, p.headline),
      p.themes.length
        ? h(
            'div',
            { class: 'row' },
            p.themes.map((t) => h('span', { class: 'chip theme' }, t)),
          )
        : null,
      h(
        'div',
        { class: 'row no-print' },
        h(
          'button',
          {
            class: 'btn sm',
            type: 'button',
            onclick: () => {
              download(`yearlens-plan-${year}.ics`, planIcs(p, year), 'text/calendar');
              toast('Calendar file downloaded. Open it to add milestones.', 'success');
            },
          },
          '📅 Add to calendar (.ics)',
        ),
        h(
          'button',
          { class: 'btn sm', type: 'button', onclick: () => download(`yearlens-plan-${year}.md`, planMarkdown(p), 'text/markdown') },
          '⇩ Markdown',
        ),
        h(
          'button',
          {
            class: 'btn sm',
            type: 'button',
            onclick: async () => {
              await navigator.clipboard.writeText(planMarkdown(p));
              toast('Plan copied.', 'success');
            },
          },
          '⧉ Copy',
        ),
      ),
    ),
    h('div', { class: 'section-title' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '🧭'), h('h3', {}, 'Quarter by quarter')),
    h(
      'div',
      { class: 'roadmap' },
      quarters.map((q) =>
        h(
          'section',
          { class: 'quarter', 'aria-label': q.quarter },
          h('div', { class: 'quarter-head' }, h('b', {}, q.quarter), h('span', { class: 'muted' }, q.focus)),
          q.milestone ? h('div', { class: 'milestone' }, h('strong', {}, 'Milestone: '), q.milestone) : null,
          p.goals.filter((g) => g.quarter === q.quarter).map(goalCard),
        ),
      ),
    ),
    h('div', { class: 'grid-2' }, habitList('Keep doing', p.keep, '✅'), habitList('Stop doing', p.stop, '⛔')),
    p.realism_check
      ? h(
          'div',
          { class: 'callout' },
          h('h3', {}, '⚖ Reality check'),
          h('p', {}, p.realism_check),
          p.confidence_note ? h('p', { class: 'muted' }, p.confidence_note) : null,
        )
      : null,
    h(
      'div',
      { class: 'cta-bar no-print' },
      h('span', {}, ''),
      h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.onGo('story') }, 'Write my saga →'),
    ),
  );
}

/** Wire the plan form. @param {{onGo:(tab:string)=>void, onUpdated:()=>void}} context */
export function initPlan(context) {
  ctx = context;
  $('plan-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.entries.length) {
      toast('Add your sources first.', 'error');
      ctx.onGo('sources');
      return;
    }
    const previous = [...$('plan').childNodes];
    $('plan').replaceChildren(loading('Designing a plan that fits the capacity your year showed…'));
    try {
      const data = await busy($('plan-go'), () =>
        post('plan', {
          entries: state.entries,
          perspective: state.perspective,
          conclusions: conclusions(),
          guidance: $('plan-guidance').value,
        }),
      );
      state.plan = data.plan;
      state.planStale = false;
      save();
      renderPlan();
      ctx.onUpdated();
    } catch (err) {
      $('plan').replaceChildren(...previous);
      toast(err.message, 'error');
    }
  });
}
