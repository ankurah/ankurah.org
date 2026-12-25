import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { NOTHING_SPOKEN } from '../timing.js';
import { Caption, captionTop } from './caption.js';

const AREA = { top: 100, height: 700 }; // from 100 to 800
const LINE = 20;
const FRAME = 18; // the padding and the border, above and below together

describe('the place of a caption', () => {
  const box = (top, bottom) => ({ top, bottom });
  const place = (subject, pointed = subject, context = subject) => captionTop(40, { subject, context, pointed, area: AREA });

  test('is above the subject, though something nearer to the point is free', () => {
    expect(place(box(300, 500), box(420, 440))).toBe(250);
    expect(place(box(158, 500), box(420, 440))).toBe(108);
  });

  test('is below the subject when it would come nearer than 8 px to the bar', () => {
    expect(place(box(157, 500), box(200, 220))).toBe(510);
  });

  test('is beside the plot of a demo whose frame leaves no room, above it or else below', () => {
    expect(place(box(110, 790), box(400, 440), box(300, 700))).toBe(250);
    expect(place(box(110, 790), box(400, 440), box(150, 700))).toBe(710);
  });

  test('is else beside the part pointed at, above it or else below, and at last nowhere', () => {
    expect(place(box(110, 790), box(300, 340), box(120, 780))).toBe(250);
    expect(place(box(110, 790), box(150, 190), box(120, 780))).toBe(200);
    expect(place(box(110, 790), box(150, 750), box(120, 780))).toBeUndefined();
  });

  test('is never nearer than 10 px to what is pointed at, even outside the subject', () => {
    expect(place(box(300, 500), box(255, 440))).toBe(510);
  });
});

let element;
let caption;
let words;
let card;
let row;
let demoRects;
let page;

beforeEach(() => {
  ({ document: globalThis.document } = parseHTML('<html><body></body></html>'));
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 400 });
  page = new ScrollingPage();
  globalThis.window = page;
  globalThis.getComputedStyle = () => ({ lineHeight: `${LINE}px` });

  card = { top: 300, bottom: 500, left: 50, right: 250 };
  row = { top: 400, bottom: 440 };
  document.getElementById = () => ({ closest: () => null, getBoundingClientRect: () => onScreen(row) });
  demoRects = null;

  caption = new Caption({ readingArea: () => AREA, demoRects: () => demoRects });
  element = caption.element;
  layOutCaption({ charactersPerLine: 10 });

  words = 'This is a sentence of eight whole words.'.split(' ').map((text) => ({ text }));
});

/** A window that hears of a scroll inside an element only while the event is on its way there, since it does not bubble. */
class ScrollingPage extends EventTarget {
  scrollY = 0;
  #capturing = [];

  addEventListener(type, listener, options) {
    super.addEventListener(type, listener, options);

    if (type === 'scroll' && options?.capture) this.#capturing.push(listener);
  }

  elementScrolls() {
    this.#capturing.forEach((listener) => listener(new Event('scroll')));
  }
}

afterEach(() => {
  for (const name of ['document', 'window', 'getComputedStyle']) delete globalThis[name];
});

function onScreen(rect) {
  return { ...rect, top: rect.top - page.scrollY, bottom: rect.bottom - page.scrollY };
}

/** Lays the caption out as a browser would, in letters of 10 px, on the page at the place that it is given. */
function layOutCaption({ charactersPerLine }) {
  element.getBoundingClientRect = () => {
    const lines = Math.ceil(element.textContent.length / charactersPerLine);
    const top = Number.parseFloat(element.style.top || 0) - page.scrollY;
    const left = Number.parseFloat(element.style.left || 0);
    return { top, left, width: Math.min(element.textContent.length, charactersPerLine) * 10, height: FRAME + lines * LINE };
  };
}

/** Counts what is asked of the caption's layout, and what is written into its style, from now on. */
function countLayoutWork() {
  const work = { reads: 0, writes: 0 };
  const { getBoundingClientRect } = element;
  element.getBoundingClientRect = () => {
    work.reads += 1;
    return getBoundingClientRect();
  };
  const { left, top } = element.style;
  const style = { left, top };
  Object.defineProperty(element, 'style', {
    value: Object.defineProperties({}, Object.fromEntries(['left', 'top'].map((side) => [side, {
      get: () => style[side],
      set(value) { work.writes += 1; style[side] = value; },
    }]))),
  });

  return work;
}

function speak(wordIndex, explainer = { subject: { getBoundingClientRect: () => onScreen(card) }, operatesDemo: false }) {
  caption.show({ ...NOTHING_SPOKEN, word: words[wordIndex], lastWord: words[wordIndex], explainer, point: 'row' }, words);
}

function shown() {
  return element.hidden ? null : element.textContent;
}

test('nothing is shown until captions are asked for, then at once, and no longer than the explainer or the wish lasts', () => {
  speak(0);
  expect(shown()).toBeNull();

  caption.toggle();
  expect(shown()).toBe('This is a sentence');

  caption.hide();
  caption.place();
  expect(shown()).toBeNull();

  speak(0);
  expect(shown()).not.toBeNull();
  caption.toggle();
  expect(shown()).toBeNull();
});

test('the one who asks for it is told whether captions are on now', () => {
  expect(caption.isOn).toBe(false);
  caption.toggle();
  expect(caption.isOn).toBe(true);
  caption.toggle();
  expect(caption.isOn).toBe(false);
});

test('it is not announced word by word', () => {
  expect(element.getAttribute('aria-live')).toBe('off');
});

describe('switched on', () => {
  beforeEach(() => caption.toggle());

  test('a long sentence is shown in groups of whole words, each as long as two lines hold, by the word being spoken', () => {
    const texts = words.map((_, index) => { speak(index); return shown(); });

    expect([...new Set(texts)]).toEqual(['This is a sentence', 'of eight whole', 'words.']);
    expect(texts[3]).toBe('This is a sentence');
    expect(texts[7]).toBe('words.');

    speak(0);
    expect(shown()).toBe('This is a sentence');
  });

  test('a first word that takes two lines leaves no room for a third', () => {
    words = 'Internationalised words follow.'.split(' ').map((text) => ({ text }));
    const texts = words.map((_, index) => { speak(index); return shown(); });

    expect(texts).toEqual(['Internationalised', 'words follow.', 'words follow.']);
  });

  test('told of the same word again, as with every frame, it measures and writes nothing', () => {
    speak(0);
    const work = countLayoutWork();
    speak(0);
    speak(0);
    expect(work).toEqual({ reads: 0, writes: 0 });

    speak(4);
    expect(work.reads).toBeGreaterThan(0);
  });

  test('it is not moved by what the browser has rounded off its place', () => {
    speak(0);
    const { getBoundingClientRect } = element;
    element.getBoundingClientRect = () => {
      const rect = getBoundingClientRect();
      return { ...rect, top: rect.top - 0.01, left: rect.left - 0.01 };
    };
    const work = countLayoutWork();
    speak(1);
    expect(work.writes).toBe(0);

    card = { ...card, top: 300.5 };
    speak(2);
    expect(element.style.top).toBe('232.51px');

    card = { ...card, right: 270 };
    speak(3);
    expect(element.style.left).toBe('110.01px');
  });

  test('it stands above the middle of the subject', () => {
    speak(0);

    expect([element.style.left, element.style.top]).toEqual(['100px', `${300 - 10 - 58}px`]);
  });

  test.each([
    ['left', { left: 0, right: 40 }, '12px'],
    ['right', { left: 350, right: 400 }, '288px'],
  ])('it keeps 12 px from the %s side of the viewport', (_, sides, left) => {
    Object.assign(card, sides);
    speak(0);

    expect(element.style.left).toBe(left);
  });

  test('it has one line where two do not fit', () => {
    card = { ...card, top: 110, bottom: 790 };
    row = { top: 150, bottom: 750 };
    speak(0);
    expect(shown()).toBeNull();

    row = { top: 160, bottom: 750 };
    caption.place();
    expect(shown()).toBe('This is a');
  });

  test('it goes with the page, and is placed anew when that takes it out of the reading area', () => {
    speak(0);
    page.scrollY = 100;
    page.dispatchEvent(new Event('scroll'));
    expect(element.style.top).toBe('232px');

    page.scrollY = 150;
    page.dispatchEvent(new Event('scroll'));
    expect(element.style.top).toBe('510px');
  });

  test('it is hidden once what is pointed at is out of sight, and comes back with it', () => {
    speak(0);
    page.scrollY = 340;
    page.dispatchEvent(new Event('scroll'));
    expect(shown()).toBeNull();

    page.scrollY = 339;
    page.dispatchEvent(new Event('scroll'));
    expect(shown()).toBe('This is a sentence');
  });

  test.each([
    ['left', { left: -80, right: 50 }, { left: -79, right: 51 }],
    ['right', { left: 250, right: 380 }, { left: 249, right: 379 }],
  ])('it is hidden once what is pointed at has been scrolled out of its subject on the %s, and comes back with it', (_, outside, partlyIn) => {
    Object.assign(row, { left: 60, right: 190 });
    speak(0);
    Object.assign(row, outside);
    page.elementScrolls();
    expect(shown()).toBeNull();

    Object.assign(row, partlyIn);
    page.elementScrolls();
    expect(shown()).toBe('This is a sentence');
  });

  test('it is measured anew when the layout has changed', () => {
    speak(0);
    layOutCaption({ charactersPerLine: 20 });
    caption.layoutChanged();

    expect(shown()).toBe('This is a sentence of eight whole words.');
  });

  test('beside a demo it waits for the demo’s answer, and then keeps clear of what that points at', () => {
    const demo = { subject: { getBoundingClientRect: () => ({ top: 90, bottom: 790, left: 0, right: 400 }) }, operatesDemo: true };
    speak(0, demo);
    expect(shown()).toBeNull();

    demoRects = { plot: { top: 200, bottom: 700, left: 0, right: 400 }, pointed: { top: 210, bottom: 250 } };
    caption.place();
    expect([shown(), element.style.top]).toEqual(['This is a sentence', '132px']);

    demoRects = null;
    speak(1, demo);
    expect(shown()).toBe('This is a sentence');
  });

  test('beside a demo asked for the point of another sentence it is hidden until the demo has answered', () => {
    const demo = { subject: { getBoundingClientRect: () => ({ top: 300, bottom: 700, left: 0, right: 400 }) }, operatesDemo: true };
    demoRects = { plot: { top: 310, bottom: 690, left: 0, right: 400 }, pointed: { top: 320, bottom: 360 } };
    speak(0, demo);
    expect(shown()).toBe('This is a sentence');

    demoRects = null;
    words = [{ text: 'Another.' }];
    speak(0, demo);
    expect(shown()).toBeNull();

    demoRects = { plot: { top: 310, bottom: 690, left: 0, right: 400 }, pointed: { top: 500, bottom: 540 } };
    caption.place();
    expect(shown()).toBe('Another.');
  });
});
