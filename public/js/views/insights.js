// Step 2: summary, evidence quality, energy timeline and every insight card.
import { energyChart, chartLegend } from '../chart.js';
import { energyBadge, flashInsight, insightCard } from '../components.js';
import { $, download, h, mount, s } from '../dom.js';
import { reportMarkdown } from '../exports.js';
import { state } from '../store.js';

const QUALITY = { low: 1, medium: 2, high: 3 };

function qualityGauge(level) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const filled = (QUALITY[level] / 3) * c;
  return s(
    'svg',
    { class: `quality-gauge q-${level}`, viewBox: '0 0 64 64', 'aria-hidden': 'true' },
    s('circle', { cx: 32, cy: 32, r, fill: 'none', stroke: 'rgba(148,163,214,0.2)', 'stroke-width': 6 }),
    s('circle', {
      cx: 32,
      cy: 32,
      r,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 6,
      'stroke-linecap': 'round',
      'stroke-dasharray': `${filled} ${c}`,
      transform: 'rotate(-90 32 32)',
    }),
    s('text', { x: 32, y: 37, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': 14, 'font-weight': 700 }, `${QUALITY[level]}/3`),
  );
}

const stat = (value, label) => h('div', { class: 'stat' }, h('b', {}, value), h('span', {}, label));

function section(icon, title, count, nodes) {
  if (!nodes.length) return null;
  return [
    h(
      'div',
      { class: 'section-title' },
      h('span', { class: 'ico', 'aria-hidden': 'true' }, icon),
      h('h3', {}, title),
      h('span', { class: 'chip' }, String(count)),
    ),
    h('div', { class: 'insight-grid' }, nodes),
  ];
}

function chartTable(analysis, span) {
  const byMonth = new Map(analysis.months.map((m) => [m.month, m]));
  return h(
    'details',
    { class: 'no-print' },
    h('summary', { class: 'muted' }, 'View timeline as a table'),
    h(
      'table',
      { class: 'data' },
      h('caption', { class: 'sr-only' }, 'Energy and evidence by month'),
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          ['Month', 'Energy', 'Entries', 'Confidence', 'Headline'].map((c) => h('th', { scope: 'col' }, c)),
        ),
      ),
      h(
        'tbody',
        {},
        span.map((m) => {
          const a = byMonth.get(m.month);
          return h(
            'tr',
            {},
            h('th', { scope: 'row' }, m.month),
            h('td', {}, a ? `${a.energy}/5` : '–'),
            h('td', {}, String(m.count)),
            h('td', {}, a ? a.confidence : m.count ? 'not assessed' : 'no data'),
            h(
              'td',
              {},
              a
                ? h(
                    'a',
                    {
                      href: `#insight-${a.id}`,
                      onclick: (e) => {
                        e.preventDefault();
                        flashInsight(a.id);
                      },
                    },
                    a.title,
                  )
                : '',
            ),
          );
        }),
      ),
    ),
  );
}

/**
 * @param {{ stale: boolean, onChallenge: (item:object)=>void, onReanalyze: ()=>void, onGo: (tab:string)=>void }} ctx
 */
export function renderInsights({ stale, onChallenge, onReanalyze, onGo }) {
  const root = $('insights');
  const a = state.analysis;
  if (!a) {
    root.replaceChildren(
      h(
        'div',
        { class: 'card empty' },
        h('h2', {}, 'No insights yet'),
        h('p', {}, 'Add your sources and run the analysis. It takes about 10 seconds.'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => onGo('sources') }, 'Go to sources'),
      ),
    );
    return;
  }
  const cov = state.coverage;
  const covered = cov.months.filter((m) => m.count).length;

  mount(
    root,
    stale
      ? h(
          'div',
          { class: 'stale', role: 'note' },
          h('span', {}, '⚠ Your sources changed since this analysis.'),
          h('button', { class: 'btn sm', type: 'button', onclick: onReanalyze }, 'Re-analyze'),
        )
      : null,

    h(
      'div',
      { class: 'panel-head' },
      h(
        'div',
        {},
        h('h2', {}, 'Intel report'),
        h('p', {}, 'Open any 🔎 receipt to see the exact lines behind a claim. Disagree? Challenge it.'),
      ),
      h(
        'div',
        { class: 'row no-print' },
        h(
          'button',
          { class: 'btn sm', type: 'button', onclick: () => download('year-in-review.md', reportMarkdown(a), 'text/markdown') },
          '⇩ Report (.md)',
        ),
        h('button', { class: 'btn sm', type: 'button', onclick: onReanalyze }, '↻ Re-run'),
      ),
    ),

    h(
      'article',
      { class: 'card summary-card' },
      h('p', { class: 'eyebrow' }, 'The shape of your year'),
      h('p', { class: 'summary-text' }, a.summary),
      a.themes.length
        ? h(
            'div',
            { class: 'row' },
            a.themes.map((t) => h('span', { class: 'chip theme' }, t)),
          )
        : null,
      h(
        'div',
        { class: 'quality' },
        qualityGauge(a.evidence_quality.level),
        h('div', {}, h('strong', {}, `Evidence quality: ${a.evidence_quality.level}`), h('p', { class: 'muted' }, a.evidence_quality.note)),
      ),
      h(
        'div',
        { class: 'stats-strip' },
        stat(String(cov.total), 'entries analysed'),
        stat(`${covered}/${cov.months.length || 0}`, 'months with data'),
        stat(String(cov.gaps.length), cov.gaps.length === 1 ? 'silent month' : 'silent months'),
        stat(String(cov.sources.length), cov.sources.length === 1 ? 'source' : 'sources'),
      ),
    ),

    cov.months.length
      ? h(
          'article',
          { class: 'card' },
          h(
            'div',
            { class: 'panel-head' },
            h('div', {}, h('p', { class: 'eyebrow' }, 'Energy timeline'), h('h3', {}, 'Power levels across the timeline')),
          ),
          h('div', { class: 'chart-wrap' }, energyChart(a.months, cov.months, flashInsight)),
          chartLegend(),
          chartTable(a, cov.months),
        )
      : null,

    section(
      '🗓',
      'The timeline, month by month',
      a.months.length,
      a.months.map((m) =>
        insightCard({ ...m, title: `${m.label}: ${m.title}` }, { onChallenge: () => onChallenge(m), body: [energyBadge(m.energy)] }),
      ),
    ),
    section(
      '🦹',
      'Recurring villains',
      a.patterns.length,
      a.patterns.map((p) => insightCard(p, { onChallenge })),
    ),
    section(
      '🫰',
      'Snap moments',
      a.turning_points.length,
      a.turning_points.map((t) =>
        insightCard(t, {
          onChallenge,
          body: [
            t.when ? h('span', { class: 'chip' }, t.when) : null,
            t.before || t.after
              ? h(
                  'div',
                  { class: 'ba' },
                  h('div', {}, h('b', {}, 'Before'), t.before),
                  h('span', { 'aria-hidden': 'true' }, '→'),
                  h('div', {}, h('b', {}, 'After'), t.after),
                )
              : null,
          ],
        }),
      ),
    ),
    section(
      '👁',
      'Blind spots: villain origin stories',
      a.blind_spots.length,
      a.blind_spots.map((b) =>
        insightCard(b, { onChallenge, body: [b.question ? h('p', { class: 'question' }, `Ask yourself: ${b.question}`) : null] }),
      ),
    ),

    h(
      'div',
      { class: 'cta-bar no-print' },
      h('span', { class: 'muted' }, state.model ? `Generated by ${state.model}. Citations verified against your data.` : ''),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: () => onGo('ask') }, 'Ask about it'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => onGo('plan') }, 'Plan my endgame →'),
      ),
    ),
  );
}
