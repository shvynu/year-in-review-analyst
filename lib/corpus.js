// Turns user entries into numbered lines the model can cite, and strips private material.

export const MAX_ENTRIES = 50;
export const MAX_TOTAL_CHARS = 400_000;
const MAX_LINE_CHARS = 600;
const PRIVATE_MARKER = /#private\b|\[private\]/i;

/**
 * @param {{name:string,text:string,private?:boolean}[]} entries
 * @param {{includePrivate:boolean}} opts
 * @returns {{lines:{id:string,label:string,text:string,private:boolean}[], excluded:number}}
 */
export function buildCorpus(entries, { includePrivate }) {
  if (!Array.isArray(entries)) throw new TypeError('entries must be an array');
  if (entries.length > MAX_ENTRIES) throw new RangeError(`At most ${MAX_ENTRIES} files allowed`);

  let total = 0;
  let seq = 0;
  let excluded = 0;
  const lines = [];

  for (const entry of entries) {
    const name = String(entry?.name ?? 'untitled').slice(0, 120);
    const text = String(entry?.text ?? '');
    total += text.length;
    if (total > MAX_TOTAL_CHARS) throw new RangeError('Input too large (400k character limit)');

    const entryPrivate = entry?.private === true;
    text.split(/\r?\n/).forEach((raw, i) => {
      const trimmed = raw.trim();
      if (!trimmed) return;
      const isPrivate = entryPrivate || PRIVATE_MARKER.test(trimmed);
      if (isPrivate && !includePrivate) {
        excluded++;
        return;
      }
      seq++;
      lines.push({
        id: `L${seq}`,
        label: `${name}:${i + 1}`,
        text: trimmed.slice(0, MAX_LINE_CHARS),
        private: isPrivate,
      });
    });
  }
  return { lines, excluded };
}

export function renderCorpus(lines) {
  return lines.map((l) => `[${l.id}] (${l.label}) ${l.text}`).join('\n');
}

/** Resolve model-supplied ids to real source lines; unknown ids are dropped. */
export function resolveEvidence(ids, lineMap) {
  if (!Array.isArray(ids)) return [];
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    const key = String(id).replace(/[\[\]\s]/g, '');
    const line = lineMap.get(key);
    if (line && !seen.has(key)) {
      seen.add(key);
      out.push({ id: key, label: line.label, text: line.text, private: line.private });
    }
  }
  return out;
}

/** Replace every `evidence` id list in a model result with verified quotes; flag claims with none. */
export function verifyEvidence(node, lineMap) {
  if (Array.isArray(node)) return node.map((n) => verifyEvidence(n, lineMap));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = k === 'evidence' ? resolveEvidence(v, lineMap) : verifyEvidence(v, lineMap);
    }
    if ('evidence' in out && out.evidence.length === 0) out.unsupported = true;
    return out;
  }
  return node;
}
