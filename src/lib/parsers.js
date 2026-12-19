// Turns raw uploads (journal text, CSV/TSV, ICS calendars, JSON exports) into dated records.
// A record is { ref, text, month: 'YYYY-MM' | null, numbers?: Record<string, number>, private?: boolean }.

const MONTH_RE =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ISO = /\b((?:19|20)\d{2})[-/.](0?[1-9]|1[0-2])(?!\d)/;
const COMPACT = /\b((?:19|20)\d{2})(0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?=T|\b)/;
const NUMERIC_DMY = /\b(\d{1,2})[-/.](\d{1,2})[-/.]((?:19|20)\d{2})\b/;
const NAME_FIRST = new RegExp(`\\b${MONTH_RE}\\b\\.?\\s+(?:\\d{1,2}(?:st|nd|rd|th)?,?\\s+)?((?:19|20)\\d{2})\\b`, 'i');
const DAY_FIRST = new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH_RE}\\b\\.?,?\\s+((?:19|20)\\d{2})\\b`, 'i');
// Numeric columns that are identifiers or dates, not quantities. Matched as whole words so "Amount Paid" still sums.
const NON_SUMMABLE = /(?:^|[^a-z])(?:date|year|month|day|time|id|zip|phone|code)(?:[^a-z]|$)/i;

const pad = (n) => String(n).padStart(2, '0');
const toMonth = (year, month) => (month >= 1 && month <= 12 ? `${year}-${pad(month)}` : null);
const monthIndex = (name) => MONTH_KEYS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** Find the first calendar month mentioned in a line. Numeric a/b/yyyy dates are read day-first unless that is impossible. */
export function detectMonth(text) {
  let m = text.match(ISO);
  if (m) return toMonth(Number(m[1]), Number(m[2]));
  if ((m = text.match(COMPACT))) return toMonth(Number(m[1]), Number(m[2]));
  if ((m = text.match(NUMERIC_DMY))) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return toMonth(Number(m[3]), a > 12 ? b : b > 12 ? a : b);
  }
  if ((m = text.match(NAME_FIRST))) return toMonth(Number(m[2]), monthIndex(m[1]));
  if ((m = text.match(DAY_FIRST))) return toMonth(Number(m[2]), monthIndex(m[1]));
  return null;
}

// Plain digits, Western grouping (1,500,000) or Indian grouping (15,00,000), optional currency and decimals.
const NUMBER = /^[-+]?[₹$€£¥]?\s?(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)?(?:\.\d+)?$/;

/** Parse a spreadsheet cell as a number, or return null when it is not cleanly numeric. */
export function toNumber(value) {
  const v = String(value).trim();
  if (!NUMBER.test(v) || !/\d/.test(v)) return null;
  return Number(v.replace(/[^\d.-]/g, ''));
}

/** RFC 4180-style parser: quoted fields, escaped quotes, embedded newlines. */
export function parseDelimited(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

function tableRecords(header, rows, refBase) {
  const names = header.map((h, i) => h.trim() || `column ${i + 1}`);
  const summable = names.map((name, c) => {
    if (NON_SUMMABLE.test(name)) return false;
    const values = rows.map((r) => String(r[c] ?? '').trim()).filter(Boolean);
    return values.length > 0 && values.filter((v) => toNumber(v) !== null).length / values.length >= 0.8;
  });
  return rows.map((r, i) => {
    const pairs = names.map((name, c) => [name, String(r[c] ?? '').trim()]).filter(([, v]) => v);
    const text = pairs.map(([k, v]) => `${k}: ${v}`).join(' · ');
    const numbers = {};
    names.forEach((name, c) => {
      const n = summable[c] ? toNumber(r[c] ?? '') : null;
      if (n !== null) numbers[name] = n;
    });
    return { ref: `${refBase} ${i + 1}`, text, month: detectMonth(text), numbers };
  });
}

function parseTable(text, delimiter) {
  const [header, ...rows] = parseDelimited(text, delimiter);
  return header ? tableRecords(header, rows, 'row') : [];
}

const unescapeIcs = (v) =>
  v
    .replace(/\\n/gi, ' ')
    .replace(/\\([,;\\])/g, '$1')
    .trim();

function icsDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?/.exec(value ?? '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)) : null;
}

function parseIcs(text) {
  const events = [];
  let ev = null;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT' && ev) {
      events.push(ev);
      ev = null;
    } else if (ev) {
      const colon = line.indexOf(':');
      if (colon > 0) ev[line.slice(0, colon).split(';')[0].toUpperCase()] = line.slice(colon + 1);
    }
  }
  return events.map((e, i) => {
    const start = icsDate(e.DTSTART);
    const end = icsDate(e.DTEND);
    const hours = start !== null && end !== null ? Math.round(((end - start) / 36e5) * 10) / 10 : 0;
    const timed = hours > 0 && hours <= 24;
    const date = start !== null ? new Date(start).toISOString().slice(0, 10) : null;
    const text = [
      date,
      `event: ${unescapeIcs(e.SUMMARY ?? '(untitled)')}`,
      timed ? `${hours} h` : null,
      e.LOCATION ? `at ${unescapeIcs(e.LOCATION)}` : null,
      e.DESCRIPTION ? unescapeIcs(e.DESCRIPTION).slice(0, 200) : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return {
      ref: `event ${i + 1}`,
      text,
      month: date ? date.slice(0, 7) : null,
      numbers: timed ? { 'event hours': hours } : {},
      private: /^(PRIVATE|CONFIDENTIAL)$/i.test(e.CLASS ?? ''),
    };
  });
}

const scalar = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

function parseJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const items = Array.isArray(data) ? data : Object.values(data ?? {}).find(Array.isArray);
  if (!items?.length || !items.every((o) => o && typeof o === 'object' && !Array.isArray(o))) return null;
  const header = [...new Set(items.flatMap(Object.keys))];
  return tableRecords(
    header,
    items.map((o) => header.map((k) => scalar(o[k]))),
    'item',
  );
}

/** Free text: each non-empty line is a record; undated lines inherit the last date seen (journal headings). */
function parseText(text) {
  let current = null;
  const records = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const month = detectMonth(line);
    if (month) current = month;
    records.push({ ref: `line ${i + 1}`, text: line, month: month ?? current });
  });
  return records;
}

/** Parse one uploaded source into dated records, choosing the parser by file extension. */
export function parseSource(name, text) {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  if (ext === 'csv') return parseTable(text, ',');
  if (ext === 'tsv') return parseTable(text, '\t');
  if (ext === 'ics') return parseIcs(text);
  if (ext === 'json') return parseJson(text) ?? parseText(text);
  return parseText(text);
}
