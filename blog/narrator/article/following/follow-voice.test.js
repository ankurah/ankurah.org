// The voice starts, pauses, stops, or has nothing to say.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { NOTHING_SPOKEN } from '../../timing.js';
import {
  closePage, demo, demoDraws, explaining, follower, isOffered, openPage, page, run, send, showCurrentButton, spokenAt,
  visitorScrollsTo,
} from './follow.test-support.js';

beforeEach(openPage);
afterEach(closePage);

describe('the voice', () => {
  test('that starts leaves a visitor who has strayed where they are', () => {
    follower.setSpokenNow(spokenAt(400));
    visitorScrollsTo(2000);
    follower.voiceStarted();
    run(1000);

    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([2000, true]);
  });

  test('that pauses stops the page where it is, and brings it on when it starts again', () => {
    follower.setSpokenNow(spokenAt(1000));
    run(300);
    follower.voicePaused();
    const { scrollY } = page;
    run(1000);
    expect(page.scrollY).toBe(scrollY);

    follower.voiceStarted();
    run(1000);
    expect(page.scrollY).toBe(800);
  });

  test.each([
    ['a new layout', () => { page.innerHeight -= 20; follower.layoutChanged(); }, 804],
    ['a turn of the wheel that moves nothing', () => send('wheel', { deltaY: 5 }), 800],
  ])('that pauses during a scroll holds the page there, also through %s, until it starts again', (_, happen, landing) => {
    follower.setSpokenNow(spokenAt(1000));
    run(300);
    follower.voicePaused();
    const { scrollY } = page;
    happen();
    run(1000);
    expect(page.scrollY).toBe(scrollY);

    follower.voiceStarted();
    run(1000);
    expect(page.scrollY).toBe(landing);
  });

  test('that pauses before the demo has answered holds the page through the answer, until it starts again', () => {
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    follower.voicePaused();
    demoDraws([1100, 1500], [1200, 1240]);
    run(1000);
    expect(page.scrollY).toBe(0);

    follower.voiceStarted();
    run(1000);
    expect(page.scrollY).toBe(800);
  });

  test('that is paused lets the visitor choose a place for it, which is gone to, also when a demo answers late', () => {
    follower.setSpokenNow(spokenAt(300));
    follower.voicePaused();
    follower.beginSeek();
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    follower.follow();
    run(200);
    demoDraws([1100, 1500], [1200, 1240]);
    run(1000);

    expect(page.scrollY).toBe(800);
  });

  test('that is paused still tells whether the visitor has scrolled its place out of sight', () => {
    follower.setSpokenNow(spokenAt(300));
    follower.voicePaused();
    visitorScrollsTo(2000);
    expect(isOffered(showCurrentButton)).toBe(true);
  });

  test('that begins again after it has stopped is followed, though the visitor scrolled just before', () => {
    follower.setSpokenNow(spokenAt(400));
    follower.stop();
    page.scrollY = 2000;
    run(100);
    follower.setSpokenNow(spokenAt(400));
    follower.voiceStarted();
    run(2000);

    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([200, false]);
  });

  test('that has stopped leaves nothing to scroll to or stray from, and ends straying', () => {
    follower.setSpokenNow(spokenAt(1000));
    run(300);
    follower.voicePaused();
    follower.stop();
    const { scrollY } = page;
    run(1000);
    expect(page.scrollY).toBe(scrollY);

    visitorScrollsTo(3000);
    expect(isOffered(showCurrentButton)).toBe(false);

    follower.setSpokenNow(spokenAt(2000));
    run(1500);
    expect(page.scrollY).toBe(1800);
  });

  test('that has nothing to say for a while leaves no way back, but a visitor who has strayed stays so', () => {
    follower.setSpokenNow(spokenAt(400));
    visitorScrollsTo(2000);
    follower.setSpokenNow(NOTHING_SPOKEN);
    expect(isOffered(showCurrentButton)).toBe(false);

    follower.setSpokenNow(spokenAt(900));
    run(1000);
    expect([isOffered(showCurrentButton), page.scrollY]).toEqual([true, 2000]);
  });
});
