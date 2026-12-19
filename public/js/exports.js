// Markdown and iCalendar exports, generated entirely in the browser.

const quote = (ev) => (ev?.length ? `\n  ${ev.map((e) => `> ${e.text} (${e.label})`).join('\n  ')}` : '');

/** The full analysis as Markdown, including quoted evidence. */
export function reportMarkdown(analysis) {
  const section = (title, items, fmt) => (items?.length ? `\n## ${title}\n\n${items.map(fmt).join('\n\n')}\n` : '');
  const item = (x) =>
    `- **${x.title}** (${x.confidence} confidence${x.status !== 'active' ? `, ${x.status}` : ''}): ${x.detail}${quote(x.evidence)}`;
  return [
    '# Year in review',
    '',
    analysis.summary,
    '',
    `**Evidence quality:** ${analysis.evidence_quality.level}. ${analysis.evidence_quality.note}`,
    section('Month by month', analysis.months, (m) => `- **${m.label}**, energy ${m.energy}/5: ${m.title}. ${m.detail}`),
    section('Patterns', analysis.patterns, item),
    section('Turning points', analysis.turning_points, (x) => `${item(x)}\n  Before: ${x.before}\n  After: ${x.after}`),
    section('Blind spots', analysis.blind_spots, (x) => `${item(x)}\n  *${x.question}*`),
  ].join('\n');
}

/** The plan as Markdown, grouped by quarter. */
export function planMarkdown(plan) {
  const lines = [`# Plan for the year ahead`, '', `**${plan.headline}**`, ''];
  for (const q of plan.quarters) {
    lines.push(`## ${q.quarter}: ${q.focus}`, `Milestone: ${q.milestone}`, '');
    for (const g of plan.goals.filter((x) => x.quarter === q.quarter)) {
      lines.push(
        `- **${g.goal}**`,
        `  - Measure: ${g.measure}`,
        `  - First step: ${g.first_step}`,
        `  - Watch out: ${g.risk}`,
        `  - Why: ${g.why}`,
      );
    }
    lines.push('');
  }
  lines.push(
    '## Keep',
    ...plan.keep.map((k) => `- ${k.habit}`),
    '',
    '## Stop',
    ...plan.stop.map((k) => `- ${k.habit}`),
    '',
    '## Reality check',
    plan.realism_check,
  );
  return lines.join('\n');
}

/** The shareable story as plain Markdown text. */
export function storyText(story) {
  return [
    `# ${story.title}`,
    story.tagline ? `_${story.tagline}_` : '',
    '',
    ...story.chapters.flatMap((c) => [`## ${c.heading}${c.period ? ` (${c.period})` : ''}`, c.text, '']),
    story.closing,
  ].join('\n');
}

const icsEscape = (v) => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const fold = (line) => line.match(/.{1,73}/g).join('\r\n ');

/** Quarter milestones on each quarter's last day, and every goal's first step due in 14 days. */
export function planIcs(plan, year, now = new Date()) {
  const stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Yearlens//Plan//EN', 'CALSCALE:GREGORIAN'];
  const event = (date, summary, description) => {
    const end = new Date(date.getTime() + 864e5);
    out.push(
      'BEGIN:VEVENT',
      `UID:${crypto.randomUUID()}@yearlens`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(date)}`,
      `DTEND;VALUE=DATE:${icsDate(end)}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(description)}`,
      'END:VEVENT',
    );
  };
  for (const q of plan.quarters) {
    const n = Number(q.quarter.slice(1));
    event(new Date(Date.UTC(year, n * 3, 0)), `${q.quarter} milestone: ${q.milestone}`, `Focus: ${q.focus}`);
  }
  const due = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 14));
  for (const g of plan.goals) event(due, `First step: ${g.first_step}`, `Goal: ${g.goal}. Measure: ${g.measure}`);
  out.push('END:VCALENDAR');
  return out.map(fold).join('\r\n');
}
