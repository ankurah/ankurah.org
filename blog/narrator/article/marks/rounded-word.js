// Draws the word being spoken with rounded corners, which the browser's own marks cannot have: as boxes over the page,
// outside the article, that tint the text like a marker pen. Where that would not look right it draws nothing, and the
// browser's mark serves.

import { canHighlight } from './highlight.js';

/** @typedef {{ left: number, right: number, top: number, bottom: number }} Box */

const PLAIN_MARKS = '(forced-colors: active), (prefers-contrast: more)';

const SHOW_TEXT = 4; // NodeFilter.SHOW_TEXT

// Fragments nearer than this belong to one box, if they are on one line.
const TOUCHING_PX = 1;

// The least of a colour's channels at which dark text stands on it, and the tint does not make it muddy.
const PALE = 200;

export class RoundedWord {
  #element = document.createElement('div');
  #preference = window.matchMedia(PLAIN_MARKS);

  /** @param {() => void} onPreferenceChange the visitor's wish for contrast has changed, so the word is to be drawn anew */
  constructor(onPreferenceChange) {
    this.#element.className = 'narration-word-boxes';
    this.#element.setAttribute('aria-hidden', 'true');
    this.#preference.addEventListener('change', onPreferenceChange);
  }

  get element() {
    return this.#element;
  }

  /**
   * Draws a word in place of the one before.
   *
   * @param {import('../../spoken.js').Word | null} word
   * @returns {boolean} whether it is drawn
   */
  draw(word) {
    const boxes = word !== null && this.#isPossible() ? boxesOf(word) : [];
    const origin = boxes.length > 0 && this.#element.getBoundingClientRect();

    this.#element.replaceChildren(...boxes.map(({ left, right, top, bottom }) => {
      const box = document.createElement('span');
      box.className = 'narration-word-box';
      Object.assign(box.style, {
        left: `${left - origin.left}px`,
        top: `${top - origin.top}px`,
        width: `${right - left}px`,
        height: `${bottom - top}px`,
      });

      return box;
    }));

    return boxes.length > 0;
  }

  /** The tint needs the browser's mark of the sentence below it, and gives way where marks must stand out more. */
  #isPossible() {
    return canHighlight() && CSS.supports('mix-blend-mode', 'multiply') && !this.#preference.matches;
  }
}

/**
 * Around the letters of a word: one box for each line, or for each part of a line that stands by itself.
 *
 * @returns {Box[]} none for a word on a surface that boxes over the page would not suit
 */
function boxesOf(word) {
  const boxes = [];
  const plainElements = new Set(); // the pieces of a word share most of what they stand on

  for (const { node, start, end } of textsOf(word)) {
    if (!isOnPlainSurface(node.parentElement, plainElements)) return [];

    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);

    for (const { left, right, top, bottom } of range.getClientRects()) {
      if (right > left && bottom > top) addFragment(boxes, { left, right, top, bottom });
    }
  }

  return boxes;
}

/** The stretches of text that a word consists of. Ranges over elements would add the padding of inline code. */
function* textsOf({ start, end }) {
  if (start.node === end.node) {
    yield { node: start.node, start: start.offset, end: end.offset };
    return;
  }

  const whole = document.createRange();
  whole.setStart(start.node, start.offset);
  whole.setEnd(end.node, end.offset);

  const walker = document.createTreeWalker(whole.commonAncestorContainer, SHOW_TEXT);
  walker.currentNode = start.node;

  for (let node = start.node; ; node = walker.nextNode()) {
    yield { node, start: node === start.node ? start.offset : 0, end: node === end.node ? end.offset : node.length };

    if (node === end.node) return;
  }
}

/** Joins a fragment with the boxes that it touches on its line, which may then touch others. */
export function addFragment(boxes, fragment) {
  const index = boxes.findIndex((box) => isTouching(box, fragment));

  if (index === -1) {
    boxes.push(fragment);
    return;
  }

  const [box] = boxes.splice(index, 1);

  addFragment(boxes, {
    left: Math.min(box.left, fragment.left),
    right: Math.max(box.right, fragment.right),
    top: Math.min(box.top, fragment.top),
    bottom: Math.max(box.bottom, fragment.bottom),
  });
}

function isTouching(box, other) {
  const overlap = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
  const gap = Math.max(box.left, other.left) - Math.min(box.right, other.right);

  return overlap >= Math.min(box.bottom - box.top, other.bottom - other.top) / 2 && gap <= TOUCHING_PX;
}

/**
 * Whether boxes that lie over the page and move with it would look like marks on the text of an element.
 *
 * @param {Element} element
 * @param {Set<Element>} plainElements those already found to be so, with all that is around them; it adds to them
 */
function isOnPlainSurface(element, plainElements) {
  if (element.closest('pre')) return false;

  for (let ancestor = element; ancestor !== null && !plainElements.has(ancestor); ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);

    if (!staysInPlace(style) || !isPale(style)) return false;

    // What the page as a whole does with its overflow, the boxes go along with.
    const isPage = ancestor === document.body || ancestor === document.documentElement;

    if (!isPage && canCutOff(style)) return false;

    plainElements.add(ancestor);
  }

  return true;
}

/** Whether an element can hide a part of its text that boxes over the page would still show. */
function canCutOff({ overflowX, overflowY, clipPath, maskImage, contain, contentVisibility }) {
  return overflowX !== 'visible' || overflowY !== 'visible' || isSet(clipPath) || isSet(maskImage)
    || /paint|strict|content/.test(contain) || contentVisibility === 'auto';
}

function staysInPlace({ transform, translate, rotate, scale, position }) {
  return ![transform, translate, rotate, scale].some(isSet) && position !== 'fixed' && position !== 'sticky';
}

/** Whether a property that is "none" by default has another value. A browser that lacks it has none to tell. */
function isSet(value) {
  return value !== undefined && value !== 'none';
}

/** Whether nothing but a pale colour, if anything, is drawn behind the text, and the text itself is drawn as usual. */
function isPale({ backgroundColor, backgroundImage, opacity, filter, mixBlendMode }) {
  if (backgroundImage !== 'none' || opacity !== '1' || filter !== 'none' || mixBlendMode !== 'normal') return false;

  const colour = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(backgroundColor);

  if (colour === null) return false;

  const [red, green, blue, opaqueness = 1] = colour.slice(1).map((part) => (part === undefined ? undefined : Number(part)));

  return opaqueness === 0 || (opaqueness === 1 && Math.min(red, green, blue) >= PALE);
}
