// Accessible tab navigation (WAI-ARIA tabs pattern) for the five workflow steps.
import { $ } from './dom.js';

const tabs = [...document.querySelectorAll('[role="tab"]')];
const nameOf = (tab) => tab.id.replace('tab-', '');

/** Show one workflow step and, when navigating programmatically, move focus to its panel. */
export function go(name, { focusPanel = true } = {}) {
  for (const tab of tabs) {
    const active = nameOf(tab) === name;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !active;
  }
  if (focusPanel) {
    const panel = $(`panel-${name}`);
    panel.focus({ preventScroll: true });
    document.querySelector('.steps').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
}

/** Mark a step tab as completed. */
export const markDone = (name, done) => $(`tab-${name}`).classList.toggle('done', Boolean(done));

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => go(nameOf(tab), { focusPanel: false }));
  tab.addEventListener('keydown', (e) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    go(nameOf(target), { focusPanel: false });
    target.focus();
  });
});
