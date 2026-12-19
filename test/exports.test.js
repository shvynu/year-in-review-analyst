import assert from 'node:assert/strict';
import test from 'node:test';
import { planIcs, storyText } from '../public/js/exports.js';

const plan = {
  headline: 'h',
  goals: [{ goal: 'Run a half marathon', first_step: 'Run 3x, 5k; book physio', measure: 'Finish in Feb', quarter: 'Q1' }],
  quarters: [{ quarter: 'Q1', focus: 'Base fitness', milestone: 'Half marathon done' }, { quarter: 'Q4', focus: 'Rest', milestone: 'Holiday' }],
};

test('planIcs produces valid, escaped, folded iCalendar events on the right dates', () => {
  const ics = planIcs(plan, 2027, new Date(Date.UTC(2026, 11, 19)));
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-1), 'END:VCALENDAR');
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20270331'), 'Q1 milestone on the last day of March');
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20271231'), 'Q4 milestone on 31 December');
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20270102'), 'first step due 14 days from now');
  assert.ok(ics.includes('SUMMARY:First step: Run 3x\\, 5k\\; book physio'));
  assert.ok(lines.every((l) => l.length <= 75));
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3);
});

test('storyText renders a readable shareable post', () => {
  const text = storyText({ title: 'T', tagline: 'tag', chapters: [{ heading: 'H', period: 'Jan', text: 'Body.' }], closing: 'Bye.' });
  assert.equal(text, '# T\n_tag_\n\n## H (Jan)\nBody.\n\nBye.');
});
