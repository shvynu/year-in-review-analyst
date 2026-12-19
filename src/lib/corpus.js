// Builds the numbered, citable corpus the model sees, and verifies every citation it returns.
import { parseSource } from './parsers.js';

/** Server-side input limits; the browser mirrors them in public/js/views/sources.js. */
export const LIMITS = Object.freeze({ entries: 40, chars: 300_000, lineChars: 600, nameChars: 100 });
const PRIVATE_MARKER = /\s*(#private\b|\[private\])\s*/gi;
// eslint-disable-next-line no-control-regex -- intentionally strips control characters from user input
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Raised for invalid user input; mapped to HTTP 400. */
export class InputError extends Error {}

/**
 * Validate uploads and parse them into records tagged with source and privacy.
 * @param {unknown} entries [{ name, text, private? }]
 */
export function parseEntries(entries) {
  if (!Array.isArray(entries) || entries.length === 0) throw new InputError('Add at least one note or file first.');
  if (entries.length > LIMITS.entries) throw new InputError(`At most ${LIMITS.entries} sources are allowed.`);
  let total = 0;
  const records = [];
  for (const entry of entries) {
    if (typeof entry?.name !== 'string' || typeof entry?.text !== 'string') throw new InputError('Each source needs a name and text.');
    total += entry.text.length;
    if (total > LIMITS.chars) throw new InputError('Sources are too large (300,000 characters max). Trim older material.');
    const source = entry.name.replace(CONTROL_CHARS, '').trim().slice(0, LIMITS.nameChars) || 'untitled';
    for (const r of parseSource(source, entry.text.replace(CONTROL_CHARS, ''))) {
      const isPrivate = entry.private === true || r.private === true || /#private\b|\[private\]/i.test(r.text);
      const text = r.text.replace(PRIVATE_MARKER, ' ').trim().slice(0, LIMITS.lineChars);
      if (text) records.push({ ...r, source, text, private: isPrivate });
    }
  }
  if (records.length === 0) throw new InputError('No readable text found in those sources.');
  return records;
}

/** Assign citation ids (L1, L2, …) in order. */
export function numberLines(records, prefix = 'L') {
  return records.map((r, i) => ({ ...r, id: `${prefix}${i + 1}`, label: `${r.source}, ${r.ref}` }));
}

/** Build an id → line lookup over source lines and computed stat lines. */
export const indexLines = (...groups) => new Map(groups.flat().map((l) => [l.id, l]));

/** Map model-cited ids to real lines. Unknown or duplicate ids are dropped, so the UI can only show genuine quotes. */
function resolveEvidence(ids, index) {
  if (!Array.isArray(ids)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of ids) {
    const id = String(raw).replace(/[[\]\s]/g, '');
    const line = index.get(id);
    if (!line || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: line.label, text: line.text, private: Boolean(line.private), month: line.month ?? null });
  }
  return out;
}

/** Recursively replace every `evidence` id array with verified quotes. */
export function verifyEvidence(node, index) {
  if (Array.isArray(node)) return node.map((n) => verifyEvidence(n, index));
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = k === 'evidence' ? resolveEvidence(v, index) : verifyEvidence(v, index);
  return out;
}
