// A page to scroll and a voice to follow on it, for the follower's tests.

import { expect, jest } from 'bun:test';
import { parseHTML } from 'linkedom';

import { Follower } from './follow.js';
import { NOTHING_SPOKEN } from '../../timing.js';

export const PAGE_HEIGHT = 5000;
const LINE_HEIGHT = 30;
const FRAME_MS = 10;

export let page;
export let surroundings; // what the follower finds on the page, for a test to set
export let follower;
export let autoScrollSwitch;
export let showCurrentButton;

/** A window that draws a frame when a test says so, and tells of its scrolls a frame later, as a browser does. */
class DrawnPage extends EventTarget {
  scrollY = 0;
  innerHeight = 1000; // so without a bar the band is from 200 to 700 px
  motion = Object.assign(new EventTarget(), { matches: false });
  writes = 0;
  passed = new Set(); // every position it was scrolled to
  now = 0;
  frames = new Map();
  #toldY = 0;

  matchMedia() {
    return this.motion;
  }

  scrollTo({ top }) {
    this.writes += 1;
    this.scrollY = Math.min(Math.max(top, 0), PAGE_HEIGHT - this.innerHeight);
    this.passed.add(this.scrollY);
  }

  drawFrame() {
    this.now += FRAME_MS;

    if (this.scrollY !== this.#toldY) {
      this.#toldY = this.scrollY;
      this.dispatchEvent(new Event('scroll'));
    }

    const callbacks = [...this.frames.values()];
    this.frames.clear();
    callbacks.forEach((callback) => callback(this.now));
  }
}

export function run(ms) {
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    jest.advanceTimersByTime(FRAME_MS);
    page.drawFrame();
  }
}

/** Has the page stand somewhere from the beginning. */
export function openAt(top) {
  visitorScrollsTo(top);
  page.writes = 0;
}

/** The visitor puts the page somewhere, by any means, and leaves it there. */
export function visitorScrollsTo(top) {
  page.scrollY = top;
  run(300);
}

export function send(type, properties) {
  page.dispatchEvent(Object.assign(new Event(type), properties));
}

/** What is spoken now: a word on a line at some height of the page. */
export function spokenAt(top) {
  const ownerDocument = {
    createRange: () => ({
      setStart() {},
      setEnd() {},
      getBoundingClientRect: () => ({ top: top - page.scrollY, bottom: top + LINE_HEIGHT - page.scrollY }),
    }),
  };
  const word = { start: { node: { ownerDocument }, offset: 0 }, end: { node: { ownerDocument }, offset: 0 } };

  return { ...NOTHING_SPOKEN, word, sentence: { first: word, last: word }, lastWord: word };
}

export function elementAt(top, bottom) {
  return { closest: () => null, getBoundingClientRect: () => ({ top: top - page.scrollY, bottom: bottom - page.scrollY }) };
}

export const card = { operatesDemo: false };
export const demo = { operatesDemo: true };

/** What is spoken with a word of an explainer, whose words are nowhere on the page. */
export function explaining(explainer, { point = null, state = null } = {}) {
  return { ...NOTHING_SPOKEN, lastWord: {}, explainer, point, state };
}

/** The demo has answered: its plot and the part it points at stand at these heights of the page. */
export function demoDraws([plotTop, plotBottom], [top, bottom]) {
  surroundings.demoRects = () => ({
    plot: { top: plotTop - page.scrollY, bottom: plotBottom - page.scrollY },
    pointed: { top: top - page.scrollY, bottom: bottom - page.scrollY },
  });
  follower.demoGeometryChanged();
}

/** Whether a button can be seen, pressed and focused. Hidden or not, it must keep its space. */
export function isOffered(button) {
  expect(button.hidden).toBe(false);

  return button.style.visibility !== 'hidden';
}

/** Lays out a page at its top, with a follower that has nothing to follow yet. */
export function openPage() {
  jest.useFakeTimers();

  page = new DrawnPage();
  globalThis.window = page;
  globalThis.requestAnimationFrame = (callback) => {
    const id = page.writes + page.now + page.frames.size + 1;
    page.frames.set(id, callback);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => page.frames.delete(id);

  globalThis.document = parseHTML('<html></html>').document;
  document.getElementById = (id) => surroundings.parts[id];
  Object.defineProperty(document.documentElement, 'scrollHeight', { value: PAGE_HEIGHT });

  surroundings = {
    areaTop: 0,
    demoRects: () => null,
    laterPoints: [],
    parts: { row: elementAt(1000, 1040), last: elementAt(1200, 1240) },
  };
  card.subject = elementAt(900, 1300);
  demo.subject = elementAt(1000, 1800);

  follower = new Follower({
    readingArea: () => ({ top: surroundings.areaTop, height: page.innerHeight - surroundings.areaTop }),
    demoRects: () => surroundings.demoRects(),
    laterPoints: () => surroundings.laterPoints,
  });
  [autoScrollSwitch, showCurrentButton] = follower.control.children;
}

export function closePage() {
  jest.useRealTimers();
  for (const name of ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame']) delete globalThis[name];
}
