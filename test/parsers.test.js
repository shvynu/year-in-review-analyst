import assert from 'node:assert/strict';
import test from 'node:test';
import { detectMonth, parseDelimited, parseSource, toNumber } from '../src/lib/parsers.js';

test('detectMonth reads common date formats', () => {
  assert.equal(detectMonth('2026-03-02 shipped'), '2026-03');
  assert.equal(detectMonth('on 2026/7/4'), '2026-07');
  assert.equal(detectMonth('DTSTART 20261019T060000'), '2026-10');
  assert.equal(detectMonth('25/12/2026 dinner'), '2026-12');
  assert.equal(detectMonth('12/25/2026 dinner'), '2026-12');
  assert.equal(detectMonth('## March 2026'), '2026-03');
  assert.equal(detectMonth('Sept 14, 2026 talk'), '2026-09');
  assert.equal(detectMonth('14th February 2026'), '2026-02');
});

test('detectMonth ignores numbers and words that only look like dates', () => {
  assert.equal(detectMonth('spent 1500 on shoes'), null);
  assert.equal(detectMonth('the market 2026 report'), null);
  assert.equal(detectMonth('maybe 2026 will be better'), null);
});

test('toNumber accepts currency and thousands separators only', () => {
  assert.equal(toNumber('₹1,500'), 1500);
  assert.equal(toNumber('-12.5'), -12.5);
  assert.equal(toNumber('12 apples'), null);
  assert.equal(toNumber('₹15,00,000'), 1500000, 'Indian lakh grouping');
  assert.equal(toNumber('1,500,000.50'), 1500000.5);
  assert.equal(toNumber('12,34'), null, 'malformed grouping is rejected, not silently misread');
  assert.equal(toNumber(''), null);
});

test('parseDelimited handles quotes, escaped quotes and embedded newlines', () => {
  const rows = parseDelimited('a,b\n"x, y","say ""hi""\nthere"\r\n1,2');
  assert.deepEqual(rows, [
    ['a', 'b'],
    ['x, y', 'say "hi"\nthere'],
    ['1', '2'],
  ]);
});

test('CSV rows become dated records with summable numeric columns', () => {
  const records = parseSource('spend.csv', 'date,category,amount\n2026-04-05,Food,"2,900"\n2026-04-12,Food,3400\n');
  assert.equal(records.length, 2);
  assert.equal(records[0].month, '2026-04');
  assert.deepEqual(records[0].numbers, { amount: 2900 });
  assert.match(records[0].text, /category: Food/);
});

test('identifier and date columns are not summed, but quantities whose names merely end in "id" are', () => {
  const [row] = parseSource('pay.csv', 'user_id,Amount Paid,zip code\n42,1200,560001\n');
  assert.deepEqual(row.numbers, { 'Amount Paid': 1200 });
});

test('ICS events carry duration, date and CLASS privacy', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20260404T100000Z',
    'DTEND:20260404T180000Z',
    'SUMMARY:Saturday release\\, again',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20260427',
    'SUMMARY:Doctor',
    'CLASS:PRIVATE',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const [work, doctor] = parseSource('cal.ics', ics);
  assert.equal(work.month, '2026-04');
  assert.deepEqual(work.numbers, { 'event hours': 8 });
  assert.match(work.text, /Saturday release, again · 8 h/);
  assert.equal(work.private, false);
  assert.equal(doctor.private, true);
});

test('JSON arrays of objects are parsed like tables; other JSON falls back to text', () => {
  const rows = parseSource(
    'runs.json',
    JSON.stringify([
      { date: '2026-02-03', km: 5 },
      { date: '2026-02-10', km: 7 },
    ]),
  );
  assert.equal(rows[1].month, '2026-02');
  assert.deepEqual(rows[1].numbers, { km: 7 });
  assert.equal(parseSource('x.json', '{"note": "hi"}').length, 1);
});

test('journal lines inherit the month of the nearest heading above', () => {
  const [, line] = parseSource('j.md', '## May 2026\nTook four days off');
  assert.equal(line.month, '2026-05');
});
