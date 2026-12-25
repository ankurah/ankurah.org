import { afterEach, beforeEach, expect, test } from 'bun:test';

import { OwnScroll } from './own-scroll.js';

const LOWEST = 2000;

let frames;
let events;
let scroll;

beforeEach(() => {
  frames = new Map();
  events = [];
  let asked = 0;

  Object.assign(globalThis, {
    window: {
      scrollY: 1000,

      // As a browser does, it stops at the page's ends and rounds to a pixel of the screen, here half of one.
      scrollTo({ top, behavior }) {
        expect(behavior).toBe('instant');
        this.scrollY = Math.round(Math.min(Math.max(top, 0), LOWEST) * 2) / 2;
      },
    },
    requestAnimationFrame: (callback) => {
      asked += 1;
      frames.set(asked, callback);
      return asked;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  });

  scroll = new OwnScroll({ onLanded: () => events.push('landed'), onDisplaced: () => events.push('displaced') });
});

afterEach(() => {
  for (const name of ['window', 'requestAnimationFrame', 'cancelAnimationFrame']) delete globalThis[name];
});

/** Draws a frame at a time in milliseconds, and says where the page is after it. */
function drawAt(now) {
  const callbacks = [...frames.values()];
  frames.clear();
  callbacks.forEach((callback) => callback(now));

  return window.scrollY;
}

test('begins and ends gently, and tells of its landing once', () => {
  scroll.by(400, { isInstant: false });

  // 560 ms, by the distance.
  expect([5000, 5140, 5280, 5420].map(drawAt)).toEqual([1000, 1062.5, 1200, 1337.5]);
  expect([scroll.isUnderway, scroll.remaining, events]).toEqual([true, 62.5, []]);

  expect(drawAt(5560)).toBe(1400);
  expect([scroll.isUnderway, events, frames.size]).toEqual([false, ['landed'], 0]);
});

test.each([[10, 320], [-32, 320.8], [277, 480], [-960, 924], [1200, 1000]])('of %i px takes about %i ms', (distance, ms) => {
  window.scrollY = distance < 0 ? 1500 : 500;
  scroll.noticeDisplacement();
  scroll.by(distance, { isInstant: false });
  drawAt(0);
  drawAt(ms - 1);
  expect(scroll.isUnderway).toBe(true);

  drawAt(ms + 1);
  expect(scroll.isUnderway).toBe(false);
});

test('at once writes its destination, and nothing after it', () => {
  scroll.by(-300, { isInstant: true });

  expect([window.scrollY, scroll.isUnderway, frames.size, events]).toEqual([700, false, 0, []]);
});

test.each([['at once', true], ['in its time', false]])('%s, writes nothing over a move of the page that nobody has told of', (_, isInstant) => {
  window.scrollY = 1100;
  scroll.by(300, { isInstant });
  drawAt(0);

  expect([window.scrollY, events, scroll.isUnderway]).toEqual([1100, ['displaced'], false]);
});

test('sets out from wherever the page has been put, once that is taken as its place', () => {
  window.scrollY = 1100;
  scroll.takePosition();
  scroll.by(300, { isInstant: true });

  expect([window.scrollY, events]).toEqual([1400, []]);
});

test('notices that the page is moved by less than half a pixel at a time, once that has added up', () => {
  window.scrollY = 1000.3;
  expect(scroll.noticeDisplacement()).toBe(false);

  window.scrollY = 1000.6;
  expect(scroll.noticeDisplacement()).toBe(true);
});

test('that the page is moved during ends where the page was put, before it writes again', () => {
  scroll.by(400, { isInstant: false });
  drawAt(0);
  drawAt(280);
  window.scrollY = 1100;

  expect(drawAt(300)).toBe(1100);
  expect([events, scroll.isUnderway, frames.size]).toEqual([['displaced'], false, 0]);
});

test('takes what the browser made of its own writes for its own, to the last and at the page’s end', () => {
  scroll.by(1010.3, { isInstant: false });

  for (const now of [0, 333, 700, 2000]) {
    drawAt(now);
    expect(scroll.noticeDisplacement()).toBe(false);
  }
  expect(window.scrollY).toBe(LOWEST);

  window.scrollY = 1999.5;
  expect([scroll.noticeDisplacement(), scroll.noticeDisplacement()]).toEqual([true, false]);
});

test('is cancelled where it is, and another takes the place of the one before', () => {
  scroll.by(400, { isInstant: false });
  drawAt(0);
  drawAt(280);
  scroll.cancel();
  expect([drawAt(300), scroll.isUnderway]).toEqual([1200, false]);

  scroll.by(400, { isInstant: false });
  scroll.by(-200, { isInstant: false });
  drawAt(1000);
  expect(drawAt(3000)).toBe(1000);
  expect(events).toEqual(['landed']);
});
