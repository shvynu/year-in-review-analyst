// Step 5: the shareable story as a "wrapped"-style slide deck, built only from non-private material.
import { post } from '../api.js';
import { $, busy, download, h, loading, mount, toast } from '../dom.js';
import { storyText } from '../exports.js';
import { save, state } from '../store.js';

let ctx;
let current = 0;

function buildSlides(story) {
  const slide = (variant, label, ...kids) =>
    h('section', { class: `slide v${variant % 5}`, role: 'group', 'aria-roledescription': 'slide', 'aria-label': label }, kids);
  return [
    slide(
      0,
      'Title',
      h('p', { class: 'kicker' }, state.perspective === 'team' ? 'Previously, on our year…' : 'Previously, on my year…'),
      h('h3', {}, story.title),
      story.tagline ? h('p', { class: 'tagline' }, story.tagline) : null,
    ),
    slide(
      1,
      'By the numbers',
      h('p', { class: 'kicker' }, 'Power stats'),
      h(
        'div',
        { class: 'highlights' },
        story.highlights.map((x) => h('div', { class: 'highlight' }, h('b', {}, x.value), h('span', {}, x.label))),
      ),
    ),
    ...story.chapters.map((c, i) =>
      slide(
        i + 2,
        c.heading,
        h('p', { class: 'kicker' }, c.period || `Chapter ${i + 1}`),
        h('h3', {}, c.heading),
        h('p', { class: 'body' }, c.text),
      ),
    ),
    slide(
      story.chapters.length + 2,
      'Looking ahead',
      h('p', { class: 'kicker' }, 'Post-credits scene'),
      h('p', { class: 'body' }, story.closing),
      h('p', { class: 'muted' }, 'Yearlens will return.'),
    ),
  ];
}

function show(slides, dots, index) {
  current = (index + slides.length) % slides.length;
  slides.forEach((el, i) => (el.hidden = i !== current));
  dots.forEach((d, i) => d.setAttribute('aria-current', String(i === current)));
  $('slide-status').textContent = `Slide ${current + 1} of ${slides.length}`;
}

/** Render the saved story as a keyboard-navigable slide deck with the privacy report. */
export function renderStory() {
  const root = $('story');
  const story = state.story;
  $('story-go').textContent = story ? 'Rewrite story' : 'Write my story';
  if (!story) {
    root.replaceChildren();
    return;
  }
  const slides = buildSlides(story);
  const dots = slides.map((el, i) =>
    h('button', {
      type: 'button',
      'aria-label': `Go to slide ${i + 1}: ${el.getAttribute('aria-label')}`,
      onclick: () => show(slides, dots, i),
    }),
  );
  const text = storyText(story);
  const p = state.privacy;

  const deck = h(
    'div',
    {
      class: 'deck',
      role: 'region',
      'aria-roledescription': 'carousel',
      'aria-label': 'Year in review story',
      tabindex: '0',
      onkeydown: (e) => {
        if (e.key === 'ArrowRight') show(slides, dots, current + 1);
        if (e.key === 'ArrowLeft') show(slides, dots, current - 1);
      },
    },
    slides,
  );

  mount(
    root,
    h(
      'div',
      { class: 'privacy-bar', role: 'note' },
      h('strong', {}, '🛡 Shield protocol'),
      h('span', {}, `${p.withheldLines} private line${p.withheldLines === 1 ? '' : 's'} never sent to the model`),
      h('span', { class: 'muted' }, '·'),
      h(
        'span',
        {},
        p.removedSentences
          ? `${p.removedSentences} sentence${p.removedSentences === 1 ? '' : 's'} removed by the leak scan`
          : 'Leak scan passed',
      ),
    ),
    deck,
    h(
      'div',
      { class: 'deck-controls no-print' },
      h('button', { class: 'btn sm', type: 'button', onclick: () => show(slides, dots, current - 1), 'aria-label': 'Previous slide' }, '←'),
      h('div', { class: 'dots' }, dots),
      h('span', { class: 'sr-only', id: 'slide-status', 'aria-live': 'polite' }),
      h('button', { class: 'btn sm', type: 'button', onclick: () => show(slides, dots, current + 1), 'aria-label': 'Next slide' }, '→'),
    ),
    story.confidence_note ? h('p', { class: 'muted' }, story.confidence_note) : null,
    h(
      'div',
      { class: 'cta-bar no-print' },
      h('span', { class: 'muted' }, 'Tip: use ← → keys on the story.'),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn sm',
            type: 'button',
            onclick: async () => {
              await navigator.clipboard.writeText(text);
              toast('Story copied.', 'success');
            },
          },
          '⧉ Copy text',
        ),
        h(
          'button',
          { class: 'btn sm', type: 'button', onclick: () => download('my-year-in-review.md', text, 'text/markdown') },
          '⇩ Markdown',
        ),
        h('button', { class: 'btn sm', type: 'button', onclick: () => window.print() }, '🖨 Save as PDF'),
        'share' in navigator
          ? h(
              'button',
              { class: 'btn sm primary', type: 'button', onclick: () => navigator.share({ title: story.title, text }).catch(() => {}) },
              '↗ Share',
            )
          : null,
      ),
    ),
  );
  show(slides, dots, Math.min(current, slides.length - 1));
}

/** Wire the story button. @param {{onGo:(tab:string)=>void, onUpdated:()=>void}} context */
export function initStory(context) {
  ctx = context;
  $('story-go').addEventListener('click', async () => {
    if (!state.entries.length) {
      toast('Add your sources first.', 'error');
      ctx.onGo('sources');
      return;
    }
    const previous = [...$('story').childNodes];
    $('story').replaceChildren(loading('Writing your story from shareable material only…'));
    try {
      const data = await busy($('story-go'), () => post('story', { entries: state.entries, perspective: state.perspective }));
      state.story = data.story;
      state.privacy = data.privacy;
      current = 0;
      save();
      renderStory();
      ctx.onUpdated();
    } catch (err) {
      $('story').replaceChildren(...previous);
      toast(err.message, 'error');
    }
  });
}
