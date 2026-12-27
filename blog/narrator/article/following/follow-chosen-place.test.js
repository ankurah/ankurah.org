// The visitor chooses another place for the voice, which the page goes to at once, or once a silent voice speaks.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  autoScrollSwitch, closePage, demo, demoDraws, explaining, follower, isOffered, openPage, page, run,
  showCurrentButton, spokenAt, visitorScrollsTo,
} from './follow.test-support.js';

beforeEach(openPage);
afterEach(closePage);

describe('a place that the visitor chose for the voice', () => {
  test('just after scrolling is gone to, and the scroll no longer counts', () => {
    follower.setSpokenNow(spokenAt(400));
    page.scrollY = 1500;
    run(50);
    follower.follow();
    run(30);
    expect(page.scrollY).toBe(200);

    run(1000);
    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([200, false]);
  });

  test('is gone to over a scroll that the page has not told of yet', () => {
    follower.setSpokenNow(spokenAt(400));
    page.scrollY = 3000;
    follower.follow();

    expect(page.scrollY).toBe(200);
  });

  test('and then scrolled away from is no reason to jump to what is spoken of later', () => {
    follower.beginSeek();
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    follower.follow();
    visitorScrollsTo(600);
    demoDraws([1000, 1400], [1100, 1140]);
    expect(isOffered(showCurrentButton)).toBe(false);

    follower.setSpokenNow(spokenAt(3000));
    run(200);
    expect(page.scrollY).toBeLessThan(2000);
  });

  test('is waited for while they still choose, and then gone to, at once if it is far', () => {
    for (const top of [2000, 4000, 3000]) {
      follower.beginSeek();
      follower.setSpokenNow(spokenAt(top));
      run(200);
    }
    expect(page.writes).toBe(0);

    follower.follow();
    expect([page.scrollY, page.writes]).toEqual([2800, 1]);
  });

  test('no further than the height read at once is gone to in a scroll that can be followed', () => {
    follower.beginSeek();
    follower.setSpokenNow(spokenAt(1200));
    follower.follow();
    run(300);
    expect(page.scrollY).toBeLessThan(1000);

    run(1000);
    expect(page.scrollY).toBe(1000);
  });

  test('in a demo is gone to at once when the demo has answered', () => {
    follower.beginSeek();
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    follower.follow();
    demoDraws([3000, 3300], [3100, 3140]);

    expect([page.scrollY, page.writes]).toEqual([2600, 1]);
  });

  test('ends straying, and what the visitor had placed; following that is turned off stays off', () => {
    follower.setSpokenNow(spokenAt(400));
    visitorScrollsTo(2000);
    follower.follow();
    run(1000);
    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([200, false]);

    visitorScrollsTo(300);
    follower.follow();
    run(1000);
    expect(page.scrollY).toBe(200);

    autoScrollSwitch.click();
    follower.beginSeek();
    follower.setSpokenNow(spokenAt(3000));
    follower.follow();
    run(1000);
    expect([page.scrollY, follower.isOn]).toEqual([200, false]);
  });
});

describe('a place cued on the page while the voice is silent', () => {
  function cue(spokenNow) {
    follower.beginSeek();
    follower.setSpokenNow(spokenNow);
    follower.cue();
  }

  test.each([
    ['following', () => {}],
    ['strayed', () => visitorScrollsTo(2500)],
    ['already cued', () => cue(spokenAt(3500))],
  ])('leaves the page where it is, whether it was %s, and offers the switch, on', (_, prepare) => {
    follower.setSpokenNow(spokenAt(400));
    prepare();
    const { scrollY } = page;
    cue(spokenAt(3000));
    run(1000);

    expect([page.scrollY, isOffered(showCurrentButton), autoScrollSwitch.getAttribute('aria-checked')]).toEqual([scrollY, false, 'true']);
  });

  test('stops a scroll that was under way', () => {
    follower.setSpokenNow(spokenAt(1000));
    run(300);
    const { scrollY } = page;
    cue(spokenAt(300));
    run(1000);

    expect(page.scrollY).toBe(scrollY);
  });

  test('is not moved by a late answer of the demo, nor by a new layout', () => {
    cue(explaining(demo, { state: 'one', point: 'node-a' }));
    demoDraws([3000, 3300], [3100, 3140]);
    follower.layoutChanged();
    run(1000);

    expect(page.writes).toBe(0);
  });

  test('is gone to when the voice starts', () => {
    cue(spokenAt(1100));
    follower.voiceStarted();
    run(1000);
    expect(page.scrollY).toBe(900);

    follower.setSpokenNow(spokenAt(2000));
    run(1000);
    expect(page.scrollY).toBe(1800);
  });

  test('is judged again once the visitor scrolls', () => {
    cue(spokenAt(1100));
    visitorScrollsTo(20);
    expect(isOffered(showCurrentButton)).toBe(true);
  });

  test.each([
    ['the recording has ended', () => follower.stop()],
    ['a seek with the slider while paused', () => {
      follower.beginSeek();
      follower.setSpokenNow(spokenAt(500));
      follower.follow();
    }],
  ])('after %s holds the page through a small scroll and a new layout, until the voice starts', (_, happen) => {
    follower.setSpokenNow(spokenAt(400));
    follower.voicePaused();
    happen();
    cue(spokenAt(600));
    visitorScrollsTo(40);
    page.innerHeight = 500; // the word is out of sight now
    follower.layoutChanged();
    run(1000);
    expect(page.scrollY).toBe(40);

    follower.voiceStarted();
    run(1000);
    expect(page.scrollY).toBe(500);
  });

  test('is judged by a scroll that has not settled yet when the voice starts, and the visitor stays where they went', () => {
    cue(spokenAt(400));
    page.scrollY = 2000;
    run(100);
    follower.voiceStarted();
    run(1000);

    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([2000, true]);
  });

  test('with following turned off leaves it off', () => {
    autoScrollSwitch.click();
    cue(spokenAt(3000));

    expect(follower.isOn).toBe(false);
  });
});
