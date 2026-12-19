import assert from 'node:assert/strict';
import test from 'node:test';
import { planIcs, planMarkdown, reportMarkdown, storyText } from '../public/js/exports.js';

const plan = {
  headline: 'h',
  goals: [{ goal: 'Run a half marathon', first_step: 'Run 3x, 5k; book physio', measure: 'Finish in Feb', quarter: 'Q1' }],
  quarters: [
    { quarter: 'Q1', focus: 'Base fitness', milestone: 'Half marathon done' },
    { quarter: 'Q4', focus: 'Rest', milestone: 'Holiday' },
  ],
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

test('reportMarkdown includes every section with statuses and quoted receipts', () => {
  const md = reportMarkdown({
    summary: 'A year of sprints.',
    evidence_quality: { level: 'medium', note: 'November is thin.' },
    months: [{ label: 'April 2026', energy: 1, title: 'Crunch', detail: 'Three weekends worked.' }],
    patterns: [
      {
        title: 'Weekends drain you',
        confidence: 'high',
        status: 'revised',
        detail: 'd',
        evidence: [{ text: 'Worked Saturday', label: 'journal.md, line 4' }],
      },
    ],
    turning_points: [
      { title: 'Hired help', confidence: 'medium', status: 'active', detail: 'd', evidence: [], before: 'swamped', after: 'calm' },
    ],
    blind_spots: [{ title: 'Reading faded', confidence: 'low', status: 'active', detail: 'd', evidence: [], question: 'Why?' }],
  });
  assert.match(md, /\*\*Evidence quality:\*\* medium\. November is thin\./);
  assert.match(md, /\*\*April 2026\*\*, energy 1\/5: Crunch/);
  assert.match(md, /\(high confidence, revised\)/);
  assert.match(md, /> Worked Saturday \(journal\.md, line 4\)/);
  assert.match(md, /Before: swamped\n {2}After: calm/);
  assert.match(md, /\*Why\?\*/);
});

test('planMarkdown groups goals under their quarter', () => {
  const md = planMarkdown({ ...plan, keep: [{ habit: 'Morning runs' }], stop: [{ habit: 'Weekend work' }], realism_check: 'Ship slower.' });
  assert.match(md, /## Q1: Base fitness\nMilestone: Half marathon done\n\n- \*\*Run a half marathon\*\*/);
  assert.match(md, /## Keep\n- Morning runs/);
  assert.match(md, /## Reality check\nShip slower\./);
});

test('storyText renders a readable shareable post', () => {
  const text = storyText({ title: 'T', tagline: 'tag', chapters: [{ heading: 'H', period: 'Jan', text: 'Body.' }], closing: 'Bye.' });
  assert.equal(text, '# T\n_tag_\n\n## H (Jan)\nBody.\n\nBye.');
});
