// Minimal DOM helpers. All text goes through text nodes; nothing is ever assigned to innerHTML.

const SVG_NS = 'http://www.w3.org/2000/svg';

function build(el, attrs, kids) {
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') el.setAttribute('class', value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Create an HTML element: h(tag, attributes, ...children). Strings become text nodes. */
export const h = (tag, attrs, ...kids) => build(document.createElement(tag), attrs, kids);
/** Create an SVG element with the same signature as h(). */
export const s = (tag, attrs, ...kids) => build(document.createElementNS(SVG_NS, tag), attrs, kids);
/** Shorthand for document.getElementById. */
export const $ = (id) => document.getElementById(id);

/** Replace an element's children, flattening nested arrays and skipping empty values. */
export const mount = (el, ...kids) =>
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));

/** Render plain text with blank-line paragraphs. */
export const paragraphs = (text) =>
  String(text ?? '')
    .split(/\n{2,}/)
    .filter((t) => t.trim())
    .map((t) => h('p', {}, t.trim()));

/** Show a transient status message in the polite live region. */
export function toast(message, kind = 'info', ms = 4200) {
  const el = h('div', { class: `toast ${kind}` }, message);
  $('toasts').append(el);
  setTimeout(() => el.remove(), ms);
}

/** Disable a button and mark it busy while an async task runs. */
export async function busy(button, task) {
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    return await task();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

/** Skeleton placeholder with a status message, shown while the AI works. */
export function loading(message) {
  return h(
    'div',
    { class: 'loading-card', role: 'status' },
    h('div', { class: 'loading-msg' }, h('span', { class: 'typing', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), message),
    h('div', { class: 'skeleton' }),
    h('div', { class: 'grid-3' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })),
  );
}

/** Save generated text as a file without a server round trip. */
export function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
