// The page is laid out anew under what is spoken of, or the visitor wants less motion.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  closePage, follower, isOffered, openPage, page, run, send, showCurrentButton, spokenAt,
} from './follow.test-support.js';

beforeEach(openPage);
afterEach(closePage);

describe('a page laid out anew', () => {
  test('is measured 100 ms after the last change', () => {
    follower.setSpokenNow(spokenAt(600));
    page.innerHeight = 600;
    follower.layoutChanged();
    run(90);
    follower.layoutChanged();
    run(90);
    expect(page.writes).toBe(0);

    run(1000);
    expect(page.scrollY).toBe(480);
  });

  test('is not measured for a new word either before then', () => {
    follower.layoutChanged();
    follower.setSpokenNow(spokenAt(900));
    run(90);
    expect([page.writes, page.frames.size]).toEqual([0, 0]);

    run(1000);
    expect(page.scrollY).toBe(700);
  });

  test('lets a scroll go on that still leads to a good place, and stops any other', () => {
    const line = { top: 1000 };
    const spoken = spokenAt(0);
    spoken.lastWord.start.node.ownerDocument.createRange = () => ({
      setStart() {}, setEnd() {}, getBoundingClientRect: () => ({ top: line.top - page.scrollY, bottom: line.top + 30 - page.scrollY }),
    });
    follower.setSpokenNow(spoken);
    run(200);
    follower.layoutChanged();
    expect(page.frames.size).toBe(1);

    line.top = 3000;
    follower.layoutChanged();
    expect(page.frames.size).toBe(0);

    run(1500);
    expect(page.scrollY).toBe(2800);
  });

  test('that moves by itself is not the visitor’s scroll, but one that they began before is', () => {
    follower.setSpokenNow(spokenAt(400));
    follower.layoutChanged();
    page.scrollY = 1000;
    run(1000);
    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([200, false]);

    send('touchmove');
    follower.layoutChanged();
    page.scrollY = 1000;
    run(50);
    send('touchend', { touches: [] });
    run(1000);
    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([1000, true]);
  });
});

describe('reduced motion', () => {
  test('does not write over a scroll of the visitor’s that the page has not told of yet', () => {
    page.motion.matches = true;
    follower.setSpokenNow(spokenAt(400));
    page.scrollY = 1500;
    follower.setSpokenNow(spokenAt(900));
    expect([page.scrollY, page.writes]).toEqual([1500, 0]);

    run(1000);
    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([1500, true]);
  });

  test('goes everywhere at once', () => {
    page.motion.matches = true;
    follower.setSpokenNow(spokenAt(900));

    expect([page.scrollY, page.writes]).toEqual([700, 1]);
  });

  test('asked for during a scroll ends it at its place', () => {
    follower.setSpokenNow(spokenAt(900));
    run(200);
    page.motion.matches = true;
    page.motion.dispatchEvent(new Event('change'));

    expect([page.scrollY, page.frames.size]).toEqual([700, 0]);
  });
});
