// Turns a plain click in a spoken block into a jump to the start of the sentence clicked, and one on a subject into a
// jump to the start of its explainer, which the pointer over it says.

import { isSkipped, rangeOver, visibleBlocks } from '../spoken.js';

// How far above or below its letters a line can be clicked, at least.
const LEAST_REACH_PX = 5;

// Set on the page's root, for the style sheet, while a click would start an explainer.
const OVER_SUBJECT_ATTRIBUTE = 'data-narration-over-subject';

const CONTROL_SELECTOR = 'a, button, input, select, textarea, label, summary, audio, video';

/**
 * @param {Element} article
 * @param {object} options
 * @param {import('../spoken.js').Section[]} options.sections
 * @param {import('../timing.js').Timeline} options.timeline
 * @param {() => boolean} options.canJump
 * @param {(ms: number) => void} options.onJump
 */
export function listenForJumps(article, { sections, timeline, canJump, onJump }) {
  const blocksByElement = new Map(visibleBlocks(sections).map((block) => [block.element, block]));
  const explainerStarts = new Map([...timeline.passages]
    .filter(([explainer]) => !explainer.captionOnly)
    .map(([{ subject }, { startMs }]) => [subject, startMs]));
  let hadSelectionOnPress = false;

  // Pressing the button already takes a selection away, so the click itself comes too late to see it.
  article.addEventListener('pointerdown', () => { hadSelectionOnPress = isTextSelected(); });

  article.addEventListener('click', (event) => {
    if (!canJump() || !isPlainClick(event) || hadSelectionOnPress || isTextSelected()) return;

    const startMs = explainerStartAround(event.target, explainerStarts) ?? sentenceStartAt(event);

    if (startMs !== undefined) onJump(startMs);
  });

  const showOverSubject = (isOver) => document.documentElement.toggleAttribute(OVER_SUBJECT_ATTRIBUTE, isOver);

  article.addEventListener('pointerover', ({ target }) => {
    showOverSubject(canJump() && explainerStartAround(target, explainerStarts) !== undefined);
  });
  article.addEventListener('pointerleave', () => showOverSubject(false));

  function sentenceStartAt({ target, clientX, clientY }) {
    const block = blockAround(target, blocksByElement);

    return block && startOfLineAt(timeline.sentenceStartsOf(block.words), reachOfLines(block.element), clientX, clientY);
  }
}

/** When the explainer of the subject that a click falls in starts, or undefined outside every subject. */
function explainerStartAround(target, explainerStarts) {
  let element = target;

  while (element !== null && !explainerStarts.has(element)) element = element.parentElement;

  return explainerStarts.get(element);
}

/** The spoken block that a click falls in, or undefined, as for a click on a part of the block that is skipped. */
function blockAround(target, blocksByElement) {
  let element = target;

  while (element !== null && !blocksByElement.has(element)) {
    if (isSkipped(element)) return undefined;

    element = element.parentElement;
  }

  return blocksByElement.get(element);
}

function isPlainClick({ target, defaultPrevented, altKey, ctrlKey, metaKey, shiftKey }) {
  return !defaultPrevented && !altKey && !ctrlKey && !metaKey && !shiftKey && !target.closest(CONTROL_SELECTOR);
}

function isTextSelected() {
  return !document.getSelection().isCollapsed;
}

/**
 * When the sentence begins that has a line at a point, or undefined where no line is. Beside a line, and between two
 * paragraphs, is nothing to click.
 *
 * @param {Map<import('../timing.js').Sentence, number>} sentenceStarts
 */
function startOfLineAt(sentenceStarts, reach, x, y) {
  let nearest = { distance: Infinity, startMs: undefined };

  for (const [{ first, last }, startMs] of sentenceStarts) {
    for (const { left, right, top, bottom, width, height } of rangeOver(first, last).getClientRects()) {
      const distance = Math.max(0, top - y, y - bottom);

      if (width > 0 && height > 0 && x >= left && x <= right && distance <= reach(height) && distance < nearest.distance) {
        nearest = { distance, startMs };
      }
    }
  }

  return nearest.startMs;
}

/** How far above and below its letters a line of an element reaches, so that lines leave no gap between them. */
function reachOfLines(element) {
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight) || 0; // which may be "normal"

  return (height) => Math.max(LEAST_REACH_PX, Math.ceil((lineHeight - height) / 2));
}
