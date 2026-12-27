// The visitor scrolls while the voice speaks: they have placed what is spoken of themselves, or have strayed from it.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  PAGE_HEIGHT, autoScrollSwitch, card, closePage, demo, demoDraws, elementAt, explaining, follower, isOffered, openAt,
  openPage, page, run, send, showCurrentButton, spokenAt, surroundings, visitorScrollsTo,
} from './follow.test-support.js';

beforeEach(openPage);
afterEach(closePage);

describe('the visitor’s own scroll', () => {
  beforeEach(() => {
    follower.setSpokenNow(spokenAt(900));
  });

  test.each([
    ['of the page itself, as with the scrollbar', () => { page.scrollY += 50; }],
    ['begun with the wheel', () => send('wheel', { deltaY: 5 })],
    ['begun with a finger', () => send('touchmove')],
    ['begun with a key', () => send('keydown', { key: 'PageDown' })],
  ])('%s, stops the page’s at once, which then writes nothing', (_, act) => {
    run(200);
    act();
    const { writes, scrollY } = page;
    run(150);

    expect([page.writes, page.scrollY]).toEqual([writes, scrollY]);
  });

  test('that came to nothing lets the page go on', () => {
    run(200);
    send('wheel', { deltaY: 5 });
    run(1500);

    expect(page.scrollY).toBe(700);
  });

  test('that leaves the word in sight is taken as the place for its line, in the band or not', () => {
    run(1000);
    page.writes = 0;
    visitorScrollsTo(100); // the word's line ends at 830 px, below the band
    follower.setSpokenNow(spokenAt(905));
    run(1000);
    expect([page.writes, isOffered(showCurrentButton)]).toEqual([0, false]);

    follower.setSpokenNow(spokenAt(930));
    run(1000);
    expect(page.scrollY).toBe(730);
  });

  test('that was taken as a place for the word is good no longer once a new layout has put the word out of sight', () => {
    run(1000);
    visitorScrollsTo(100); // the word's line ends at 830 px
    page.innerHeight = 600;
    follower.layoutChanged();
    run(1000);

    expect(page.scrollY).toBe(900 - 120);
  });

  test('that takes the word out of sight is straying, and no later word pulls the visitor back', () => {
    visitorScrollsTo(1500);
    expect([isOffered(showCurrentButton), isOffered(autoScrollSwitch)]).toEqual([true, false]);

    follower.setSpokenNow(spokenAt(1800));
    follower.setSpokenNow(spokenAt(3000));
    run(1000);
    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([1500, true]);
  });

  test('is judged once it has settled, against the word of that moment', () => {
    page.scrollY = 1500;
    run(100);
    expect(isOffered(showCurrentButton)).toBe(false);

    follower.setSpokenNow(spokenAt(1900));
    run(300);
    expect(isOffered(showCurrentButton)).toBe(false);

    follower.setSpokenNow(spokenAt(2300));
    run(1000);
    expect(page.scrollY).toBe(2100);
  });

  test('back to where the word is in sight ends straying', () => {
    visitorScrollsTo(2000);
    visitorScrollsTo(880);
    expect(isOffered(showCurrentButton)).toBe(false);

    follower.setSpokenNow(spokenAt(2400));
    run(1500);
    expect(page.scrollY).toBe(2200);
  });

  test('to the end of the page is not straying from a word that can be brought no higher', () => {
    follower.setSpokenNow(spokenAt(4970));
    run(2000);
    visitorScrollsTo(3900);
    expect(isOffered(showCurrentButton)).toBe(true);

    visitorScrollsTo(PAGE_HEIGHT - 1000);
    expect(isOffered(showCurrentButton)).toBe(false);
  });
});

describe('a visitor in an explainer', () => {
  beforeEach(() => {
    openAt(700);
    card.subject = elementAt(900, 2500);
    surroundings.parts = { row: elementAt(1000, 1040), last: elementAt(2300, 2340) };
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    page.writes = 0;
  });

  test('who has placed the part pointed at in sight has it left there, up to the next point', () => {
    visitorScrollsTo(150); // the part is at 850 to 890 px, below the band
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(1000);
    expect([page.writes, isOffered(showCurrentButton)]).toEqual([0, false]);

    follower.setSpokenNow(explaining(card, { point: 'last' }));
    run(1500);
    expect(page.scrollY).toBe(2340 - 700);
  });

  test('who has placed one part in sight has the next brought into the band, though it is in sight too', () => {
    surroundings.parts.last = elementAt(1050, 1090);
    visitorScrollsTo(150);
    follower.setSpokenNow(explaining(card, { point: 'last' }));
    run(1000);

    expect(page.scrollY).toBe(1090 - 700);
  });

  test('who has strayed is not called back by a change of point, not even to one that is in sight', () => {
    visitorScrollsTo(1800);
    expect([isOffered(showCurrentButton), showCurrentButton.textContent]).toEqual([true, 'Show example']);
    expect(showCurrentButton.getAttribute('aria-label')).toBe('Show example and resume auto-scroll');

    follower.setSpokenNow(explaining(card, { point: 'last' }));
    run(1000);
    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([1800, true]);

    follower.setSpokenNow(spokenAt(1900));
    run(1000);
    expect([page.scrollY, showCurrentButton.textContent, isOffered(showCurrentButton)]).toEqual([1800, 'Show sentence', true]);
  });

  test('who asks for the example is brought to the point of the moment, and followed from there', () => {
    visitorScrollsTo(200);
    visitorScrollsTo(1500);
    follower.setSpokenNow(explaining(card, { point: 'last' }));
    showCurrentButton.click();
    run(1000);

    expect([page.scrollY, isOffered(showCurrentButton)]).toEqual([1640, false]);
  });

  test('who scrolls while the demo is still drawing is judged once it has said where', () => {
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    visitorScrollsTo(3000);
    expect(isOffered(showCurrentButton)).toBe(false);

    demoDraws([1100, 1500], [1200, 1240]);
    run(1000);
    expect([isOffered(showCurrentButton), page.scrollY]).toEqual([true, 3000]);
  });
});
