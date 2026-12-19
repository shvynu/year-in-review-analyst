// Step 1: collect sources (upload, drag and drop, paste) and mark privacy.
import { $, h, toast } from '../dom.js';
import { save, state } from '../store.js';

const MAX_FILE_BYTES = 1_000_000;
// Mirror the server limits (src/lib/corpus.js LIMITS) so oversize input is caught before a round trip.
const MAX_SOURCES = 40;
const MAX_TOTAL_CHARS = 300_000;
const totalChars = () => state.entries.reduce((sum, e) => sum + e.text.length, 0);
const ext = (name) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
const BADGE = { csv: 'CSV', tsv: 'TSV', ics: 'CAL', json: 'JSON', md: 'MD', log: 'LOG' };

function countItems(entry) {
  const kind = ext(entry.name);
  if (kind === 'ics') return [(entry.text.match(/BEGIN:VEVENT/g) ?? []).length, 'events'];
  const lines = entry.text.split(/\r?\n/).filter((l) => l.trim()).length;
  if (kind === 'csv' || kind === 'tsv') return [Math.max(lines - 1, 0), 'rows'];
  return [lines, 'lines'];
}

function uniqueName(name) {
  const taken = new Set(state.entries.map((e) => e.name));
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const [stem, suffix] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let n = 2;
  while (taken.has(`${stem} (${n})${suffix}`)) n++;
  return `${stem} (${n})${suffix}`;
}

/** Add a source, enforcing the source-count and character budgets. Returns false if rejected. */
export function addEntry(name, text, isPrivate = false) {
  if (state.entries.length >= MAX_SOURCES) {
    toast(`You can add up to ${MAX_SOURCES} sources.`, 'error');
    return false;
  }
  if (totalChars() + text.length > MAX_TOTAL_CHARS) {
    toast(`${name} would exceed the 300,000-character budget. Trim older material or export a shorter range.`, 'error');
    return false;
  }
  state.entries.push({ name: uniqueName(name), text, private: isPrivate });
  save();
  return true;
}

/** Wire uploads, drag and drop, paste and the perspective toggle. */
export function initSources({ onChange, onAnalyze }) {
  const addFiles = async (files) => {
    let added = 0;
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        toast(`${file.name} is over 1 MB and was skipped. Export a smaller date range.`, 'error');
        continue;
      }
      if (addEntry(file.name, await file.text())) added++;
    }
    if (added) toast(`Added ${added} source${added === 1 ? '' : 's'}.`, 'success');
    onChange();
  };

  $('file-input').addEventListener('change', async (e) => {
    await addFiles([...e.target.files]);
    e.target.value = '';
  });

  const zone = $('dropzone');
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    addFiles([...e.dataTransfer.files]);
  });

  $('paste-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('paste-text').value.trim();
    if (!text) {
      toast('Paste some notes first.', 'error');
      $('paste-text').focus();
      return;
    }
    if (addEntry($('paste-name').value.trim() || 'Pasted notes', text)) {
      $('paste-text').value = '';
      toast('Notes added.', 'success');
      onChange();
    }
  });

  for (const radio of document.querySelectorAll('input[name="perspective"]')) {
    radio.addEventListener('change', () => {
      state.perspective = radio.value;
      save();
      onChange();
    });
  }

  $('analyze').addEventListener('click', () => onAnalyze(false));
}

/** Render the source list, privacy switches and the Analyze call to action. */
export function renderSources({ upToDate, onChange }) {
  const list = $('source-list');
  if (!state.entries.length) {
    list.replaceChildren(h('li', { class: 'empty' }, 'No sources yet. Drop a file, paste notes, or try the sample year.'));
  } else {
    list.replaceChildren(
      ...state.entries.map((entry, i) => {
        const [n, unit] = countItems(entry);
        const id = `private-${i}`;
        return h(
          'li',
          { class: `source ${entry.private ? 'is-private' : ''}` },
          h('span', { class: 'source-icon', 'aria-hidden': 'true' }, BADGE[ext(entry.name)] ?? 'TXT'),
          h(
            'div',
            {},
            h('div', { class: 'source-name' }, entry.name),
            h(
              'div',
              { class: 'source-meta' },
              `${n} ${unit} · ${(entry.text.length / 1024).toFixed(1)} KB`,
              entry.private ? ' · never shared' : '',
            ),
          ),
          h(
            'div',
            { class: 'source-actions' },
            h(
              'label',
              { class: 'switch', for: id },
              h('input', {
                type: 'checkbox',
                id,
                role: 'switch',
                checked: entry.private,
                onchange: (e) => {
                  entry.private = e.target.checked;
                  save();
                  onChange();
                },
              }),
              'Private',
            ),
            h(
              'button',
              {
                class: 'btn sm ghost danger',
                type: 'button',
                'aria-label': `Remove ${entry.name}`,
                onclick: () => {
                  state.entries.splice(i, 1);
                  save();
                  onChange();
                },
              },
              '✕',
            ),
          ),
        );
      }),
    );
  }
  for (const radio of document.querySelectorAll('input[name="perspective"]')) radio.checked = radio.value === state.perspective;
  const total = state.entries.length;
  $('source-count').textContent = total ? `(${total})` : '';
  $('analyze').disabled = total === 0;
  $('analyze').textContent = upToDate ? 'View intel →' : 'Assemble & analyze →';
  $('analyze-hint').textContent = !total
    ? 'Add at least one source to begin.'
    : upToDate
      ? 'Analysis is up to date with these sources.'
      : `${total} source${total === 1 ? '' : 's'} ready · ${state.entries.filter((e) => e.private).length} private · ${Math.round((totalChars() / MAX_TOTAL_CHARS) * 100)}% of budget`;
}
