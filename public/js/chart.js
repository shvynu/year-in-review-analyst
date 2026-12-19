// Energy timeline: one column per month in the data's span. Months without data are drawn as hatched gaps,
// low-confidence months are faded, and the entry count sits under each label so thin evidence is visible.
import { h, s } from './dom.js';

const W = 760;
const H = 250;
const PAD = { left: 64, right: 16, top: 18, bottom: 52 };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (m) => MONTHS[Number(m.slice(5)) - 1];

/**
 * @param {{month:string,energy:number,confidence:string,title:string,id:string}[]} assessed
 * @param {{month:string,count:number}[]} span coverage months
 * @param {(id:string) => void} onSelect
 */
export function energyChart(assessed, span, onSelect) {
  const byMonth = new Map(assessed.map((m) => [m.month, m]));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const step = plotW / Math.max(span.length, 1);
  const barW = Math.min(36, step * 0.62);
  const y = (energy) => PAD.top + plotH - (energy / 5) * plotH;
  const cx = (i) => PAD.left + step * i + step / 2;

  const points = [];
  const columns = span.map((m, i) => {
    const a = byMonth.get(m.month);
    const x = cx(i) - barW / 2;
    let bar;
    if (a) {
      points.push(`${cx(i)},${y(a.energy)}`);
      const label = `${a.label ?? m.month}: energy ${a.energy}/5, ${a.confidence} confidence. ${a.title}`;
      // Bars are real buttons for keyboard users: Tab to focus, Enter or Space to jump to the month's card.
      bar = s(
        'rect',
        {
          class: `bar e${a.energy} ${a.confidence === 'low' ? 'low-conf' : ''}`,
          x,
          y: y(a.energy),
          width: barW,
          height: plotH - (y(a.energy) - PAD.top),
          rx: 6,
          tabindex: 0,
          role: 'button',
          'aria-label': label,
          focusable: 'true',
          onclick: () => onSelect(a.id),
          onkeydown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(a.id);
            }
          },
        },
        s('title', {}, label),
      );
    } else if (m.count > 0) {
      bar = s(
        'rect',
        { class: 'unassessed', x, y: y(1), width: barW, height: plotH - (y(1) - PAD.top), rx: 6 },
        s('title', {}, `${m.month}: ${m.count} entries, not assessed`),
      );
    } else {
      bar = s('rect', { class: 'nodata', x, y: PAD.top, width: barW, height: plotH, rx: 6 }, s('title', {}, `${m.month}: no data`));
    }
    const showYear = i === 0 || m.month.endsWith('-01');
    return s(
      'g',
      {},
      bar,
      s('text', { x: cx(i), y: H - PAD.bottom + 18, 'text-anchor': 'middle' }, short(m.month)),
      s('text', { x: cx(i), y: H - PAD.bottom + 32, 'text-anchor': 'middle', opacity: 0.7 }, m.count ? String(m.count) : '–'),
      showYear ? s('text', { x: cx(i), y: H - 4, 'text-anchor': 'middle', opacity: 0.6 }, m.month.slice(0, 4)) : null,
    );
  });

  const grid = [1, 3, 5].map((e) =>
    s(
      'g',
      {},
      s('line', { class: 'grid', x1: PAD.left, x2: W - PAD.right, y1: y(e), y2: y(e) }),
      s('text', { x: PAD.left - 8, y: y(e) + 4, 'text-anchor': 'end' }, { 1: 'drained', 3: 'steady', 5: 'energised' }[e]),
    ),
  );

  const low = assessed.reduce((a, b) => (b.energy < (a?.energy ?? 6) ? b : a), null);
  const high = assessed.reduce((a, b) => (b.energy > (a?.energy ?? 0) ? b : a), null);
  const desc = assessed.length
    ? `Energy by month from ${span[0].month} to ${span.at(-1).month}. Lowest: ${low.label} (${low.energy}/5). Highest: ${high.label} (${high.energy}/5). ${span.filter((m) => !m.count).length} months have no data.`
    : 'No months could be assessed.';

  return s(
    'svg',
    { class: 'energy-chart', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-labelledby': 'chart-title chart-desc' },
    s('title', { id: 'chart-title' }, 'Energy timeline'),
    s('desc', { id: 'chart-desc' }, desc),
    s(
      'defs',
      {},
      s(
        'linearGradient',
        { id: 'lineGrad', x1: 0, x2: 1, y1: 0, y2: 0 },
        s('stop', { offset: 0, 'stop-color': '#22c55e' }),
        s('stop', { offset: 1, 'stop-color': '#fbbf24' }),
      ),
      s(
        'pattern',
        { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        s('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: 'rgba(148,163,214,0.35)', 'stroke-width': 2 }),
      ),
    ),
    s('text', { x: 8, y: H - PAD.bottom + 32, opacity: 0.7 }, 'entries'),
    grid,
    columns,
    points.length > 1 ? s('polyline', { class: 'line', points: points.join(' ') }) : null,
  );
}

/** Legend explaining colours, fading and hatching in the energy chart. */
export function chartLegend() {
  const item = (cls, label) => h('span', {}, h('i', { class: cls, 'aria-hidden': 'true' }), label);
  return h(
    'div',
    { class: 'legend' },
    item('e1', 'Drained'),
    item('e3', 'Steady'),
    item('e5', 'Energised'),
    h('span', {}, 'Faded = low confidence'),
    h('span', {}, 'Hatched = no data'),
    h('span', {}, 'Number under month = entries'),
  );
}
