// Points at a part of the article, without adding to its elements.

import { canHighlight, setHighlight } from './highlight.js';

export class Pointer {
  #target = null;

  /** Points at an element and no longer at the one before; null points at nothing. */
  pointAt(target) {
    if (target === this.#target) return;

    this.#clear();
    this.#target = target;

    if (target === null) return;

    // Code keeps its lines and colours, so a point marks its characters; anything else is marked as a whole.
    if (isCode(target) && canHighlight()) setHighlight('narration-point', contentsOf(target), 2);
    else target.setAttribute('data-pointed', '');
  }

  #clear() {
    setHighlight('narration-point', null);
    this.#target?.removeAttribute('data-pointed');
  }
}

/** The box around what a point at an element marks, over all its lines; null for one that is not displayed. */
export function boxOfPoint(target) {
  const box = (isCode(target) ? contentsOf(target) : target).getBoundingClientRect();

  return box.bottom > box.top ? box : null;
}

function isCode(element) {
  return element.closest('pre, code') !== null;
}

function contentsOf(element) {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);

  return range;
}
