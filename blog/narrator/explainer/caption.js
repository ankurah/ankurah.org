// Shows the sentence of an explainer that is being spoken, beside its subject, for visitors who have asked for captions.
// It floats over the page: it takes no space, moves nothing and leaves clear what is pointed at.

import { EDGE_PX } from '../article/following/placement.js';
import { watchedNow } from '../article/following/watched.js';

/**
 * @typedef {import('../spoken.js').Word} Word
 * @typedef {import('../article/following/placement.js').Extent} Extent
 */

const GAP_PX = 10; // to what it stands beside, and to what is pointed at
const SIDE_PX = 12; // to the sides of the viewport

const MOST_LINES = 2;

// A smaller difference is the browser's rounding, and moving the caption by it would bring another.
const MISPLACED_PX = 0.1;

export class Caption {
  #readingArea;
  #demoRects;
  #element = document.createElement('div');
  #isOn = false;
  #spokenNow = null; // while an explainer is being spoken
  #sentence = []; // its words
  #groups = new Map(); // of the words of the sentence, by the number of lines that each group fits into
  #left = 0;
  #top = 0;

  /**
   * @param {object} options
   * @param {() => import('../article/following/placement.js').ReadingArea} options.readingArea
   * @param {() => import('./demo.js').DemoRects | null} options.demoRects
   */
  constructor({ readingArea, demoRects }) {
    this.#readingArea = readingArea;
    this.#demoRects = demoRects;

    this.#element.className = 'narration-caption';
    this.#element.setAttribute('aria-live', 'off');
    this.#element.hidden = true;

    // Also of an element, such as a code sample with long lines, whose scrolling only a capturing listener hears of.
    window.addEventListener('scroll', () => this.place(), { passive: true, capture: true });
  }

  get element() {
    return this.#element;
  }

  /** Whether the visitor has asked for captions. */
  get isOn() {
    return this.#isOn;
  }

  toggle() {
    this.#isOn = !this.#isOn;
    this.place();
  }

  /**
   * @param {import('../timing.js').SpokenNow} spokenNow a word of an explainer
   * @param {Word[]} sentence the words of its sentence
   */
  show(spokenNow, sentence) {
    // It is told with every frame. What else moves the caption asks for its place by itself.
    if (spokenNow.lastWord === this.#spokenNow?.lastWord) return;

    if (sentence !== this.#sentence) {
      this.#groups.clear();
      this.#element.hidden = true; // the sentence before is over, also if this one has to wait for its place
    }

    this.#spokenNow = spokenNow;
    this.#sentence = sentence;
    this.place();
  }

  hide() {
    this.#spokenNow = null;
    this.#element.hidden = true;
  }

  layoutChanged() {
    this.#groups.clear();
    this.place();
  }

  /** Looks where the subject is now, and whether there is room beside it. */
  place() {
    if (!this.#isOn || this.#spokenNow === null) {
      this.#element.hidden = true;
      return;
    }

    const area = this.#readingArea();
    const watched = watchedNow(this.#spokenNow, { area, demoRects: this.#demoRects(), laterPoints: [] });

    // For a moment only, in which the caption would blink.
    if (watched === null) return;

    const subject = this.#spokenNow.explainer.subject.getBoundingClientRect();
    const isInSight = isPartlyIn(area, watched.rect) && !isScrolledAside(watched.rect, subject);
    this.#element.hidden = !isInSight || !this.#placeBeside(watched, subject, area);
  }

  #placeBeside({ rect, context }, subject, area) {
    this.#element.hidden = false;

    for (let lines = MOST_LINES; lines > 0; lines--) {
      this.#write(this.#groupBeingSpoken(lines));
      const { width, height } = this.#element.getBoundingClientRect();
      const top = captionTop(height, { subject, context, pointed: rect, area });

      if (top !== undefined) {
        this.#moveTo((context.left + context.right - width) / 2, top);
        return true;
      }
    }

    return false;
  }

  /** The words of the sentence are shown in groups, if they are too many to be shown at once. */
  #groupBeingSpoken(lines) {
    if (!this.#groups.has(lines)) this.#groups.set(lines, this.#groupsOf(lines));

    return this.#groups.get(lines).find((group) => group.includes(this.#spokenNow.lastWord));
  }

  #groupsOf(lines) {
    const lineHeight = Number.parseFloat(getComputedStyle(this.#element).lineHeight);
    const groups = [];

    // Not measured on the first word, which may take more than one line itself.
    const limit = this.#heightOf([{ text: '0' }]) + (lines - 0.5) * lineHeight;

    for (const word of this.#sentence) {
      const longer = [...(groups.at(-1) ?? []), word];

      if (groups.length > 0 && this.#heightOf(longer) < limit) groups[groups.length - 1] = longer;
      else groups.push([word]);
    }

    return groups;
  }

  #heightOf(words) {
    this.#write(words);

    return this.#element.getBoundingClientRect().height;
  }

  #write(words) {
    const text = words.map(({ text: word }) => word).join(' ');

    if (this.#element.textContent !== text) this.#element.textContent = text;
  }

  /** Moves to a place in the viewport, from which the page then carries it along as it scrolls. */
  #moveTo(left, top) {
    const now = this.#element.getBoundingClientRect();
    const rightmost = document.documentElement.clientWidth - now.width - SIDE_PX;
    const right = Math.max(SIDE_PX, Math.min(left, rightmost)) - now.left;
    const down = top - now.top;

    if (Math.abs(right) < MISPLACED_PX && Math.abs(down) < MISPLACED_PX) return;

    this.#left += right;
    this.#top += down;
    this.#element.style.left = `${this.#left}px`;
    this.#element.style.top = `${this.#top}px`;
  }
}

/**
 * The first place for a caption that is clear of what is pointed at and of the edges of the reading area: above or
 * below the whole subject, then its context, as the plot of a demo, then the part pointed at.
 *
 * @param {number} height
 * @param {{ subject: Extent, context: Extent, pointed: Extent, area: import('../article/following/placement.js').ReadingArea }} around
 * @returns {number | undefined}
 */
export function captionTop(height, { subject, context, pointed, area }) {
  const tops = [subject, context, pointed].flatMap(({ top, bottom }) => [top - GAP_PX - height, bottom + GAP_PX]);

  return tops.find((top) => {
    const isInArea = top >= area.top + EDGE_PX && top + height <= area.top + area.height - EDGE_PX;
    const isClear = top + height <= pointed.top - GAP_PX || top >= pointed.bottom + GAP_PX;

    return isInArea && isClear;
  });
}

function isPartlyIn({ top, height }, rect) {
  return rect.bottom > top && rect.top < top + height;
}

/** Whether a part of a subject that scrolls sideways, as a code sample does, is out of its sight. */
function isScrolledAside(rect, subject) {
  return rect.right <= subject.left || rect.left >= subject.right;
}
