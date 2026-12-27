import { afterEach, beforeEach, expect, test } from 'bun:test';
import { Event, parseHTML } from 'linkedom';

import { focusFirstBlockInView } from './focus.js';
import { readSections } from '../spoken.js';

let sections;
let focused;

beforeEach(() => {
  const { document, HTMLElement } = parseHTML('<article><h1>One</h1><p>Two</p><h2>Three</h2></article>');
  globalThis.window = { innerHeight: 800 };
  sections = readSections(document.querySelector('article'));

  // As in a browser, text takes the focus only while it has a tabindex.
  focused = null;
  HTMLElement.prototype.focus = function (options) {
    if (this.hasAttribute('tabindex')) focused = { text: this.textContent, options };
  };
});

afterEach(() => {
  delete globalThis.window;
});

/** Puts the three blocks at these heights of the viewport. */
function layOut(...boxes) {
  sections.flatMap(({ blocks }) => blocks).forEach(({ element }, index) => {
    element.getBoundingClientRect = () => ({ top: boxes[index][0], bottom: boxes[index][1] });
  });
}

test.each([
  ['the first block that starts in view', [[-300, -200], [-100, 50], [100, 200]], 'Three'],
  ['a block at the very top', [[0, 50], [100, 200], [300, 400]], 'One'],
  ['a block that fills the viewport, when none starts in it', [[-300, -200], [-100, 900], [950, 1000]], 'Two'],
  ['the last block, below the end of what is spoken', [[-900, -800], [-700, -600], [-500, -400]], 'Three'],
])('the focus goes to %s, without scrolling', (_, boxes, text) => {
  layOut(...boxes);
  focusFirstBlockInView(sections);

  expect(focused).toEqual({ text, options: { preventScroll: true } });
});

test('the block can take the focus only until it loses it', () => {
  layOut([0, 50], [100, 200], [300, 400]);
  focusFirstBlockInView(sections);
  const { element } = sections[0].blocks[0];
  expect(element.getAttribute('tabindex')).toBe('-1');

  element.dispatchEvent(new Event('blur'));
  expect(element.hasAttribute('tabindex')).toBe(false);
});

test('the words of an explainer, which the page does not show, never take the focus', () => {
  const { document } = parseHTML(`<article><p id="shown">One</p>
    <aside hidden data-narration="explainer" data-for="shown" data-title="T"><p>Unseen</p></aside><p>Two</p></article>`);
  sections = readSections(document.querySelector('article'));
  layOut([-100, -50], [0, 0], [100, 200]);
  focusFirstBlockInView(sections);

  expect(focused.text).toBe('Two');
});

test('in an article whose only words are those of explainers, the focus goes to what they explain', () => {
  const { document } = parseHTML(`<article><div id="card" data-narration="skip"><b>A card</b></div>
    <aside hidden data-narration="explainer" data-for="card" data-title="T"><p>Unseen</p><p>words</p></aside></article>`);
  sections = readSections(document.querySelector('article'));
  document.getElementById('card').getBoundingClientRect = () => ({ top: -100, bottom: 300 });
  focusFirstBlockInView(sections);

  expect(focused).toEqual({ text: 'A card', options: { preventScroll: true } });
});
