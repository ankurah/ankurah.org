// Puts the keyboard focus where the visitor is reading, for when the control that had it has gone out of sight.

import { visibleBlocks } from '../spoken.js';

/** @param {import('../spoken.js').Section[]} sections */
export function focusFirstBlockInView(sections) {
  const elements = elementsToRead(sections);
  const startsInView = (element) => isInViewport(element.getBoundingClientRect().top);
  const reachesIntoView = (element) => element.getBoundingClientRect().bottom > 0;

  // A block that starts above the viewport may have its links there, and the next Tab would scroll back to them.
  const element = elements.find(startsInView) ?? elements.find(reachesIntoView) ?? elements.at(-1);

  // Text can take the focus only while it has a tabindex.
  element.setAttribute('tabindex', '-1');
  element.addEventListener('blur', () => element.removeAttribute('tabindex'), { once: true });
  element.focus({ preventScroll: true });
}

/** The blocks of the article's own text, or in an article without any, what its explainers are about. */
function elementsToRead(sections) {
  const blocks = visibleBlocks(sections);

  if (blocks.length > 0) return blocks.map(({ element }) => element);

  return sections.flatMap((section) => section.blocks.map(({ explainer }) => explainer.subject));
}

function isInViewport(y) {
  return y >= 0 && y < window.innerHeight;
}
