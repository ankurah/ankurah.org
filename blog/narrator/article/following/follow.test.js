// While the voice speaks and the visitor leaves the page alone, what is spoken of is kept in its place.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { NOTHING_SPOKEN } from '../../timing.js';
import {
  card, closePage, demo, demoDraws, elementAt, explaining, follower, openAt, openPage, page, run, spokenAt,
  surroundings,
} from './follow.test-support.js';

beforeEach(openPage);
afterEach(closePage);

describe('the words of the article', () => {
  test('in the band, below the bar, move nothing', () => {
    surroundings.areaTop = 100;

    for (const top of [280, 700]) {
      follower.setSpokenNow(spokenAt(top));
      run(500);
    }

    expect(page.writes).toBe(0);
  });

  test('out of the band bring their line to its top, in a scroll that takes its time', () => {
    follower.setSpokenNow(spokenAt(900));
    run(400);
    expect(page.scrollY).toBeGreaterThan(200);
    expect(page.scrollY).toBeLessThan(600);

    run(600);
    expect(page.scrollY).toBe(700);
  });

  test('a long way off are scrolled to as any other, however long the way', () => {
    follower.setSpokenNow(spokenAt(4000));
    run(300);
    expect(page.scrollY).toBeLessThan(2000);

    run(800);
    expect(page.scrollY).toBe(3800);
  });

  test('wait for a scroll under way, and are looked at when it has landed', () => {
    follower.setSpokenNow(spokenAt(900));
    run(300);
    follower.setSpokenNow(spokenAt(1900));
    run(2000);

    expect(page.passed.has(700)).toBe(true);
    expect(page.scrollY).toBe(1700);
  });

  test('that the timing does not match stop the scroll to the word before them', () => {
    follower.setSpokenNow(spokenAt(900));
    run(200);
    follower.setSpokenNow(NOTHING_SPOKEN);
    const { scrollY } = page;
    run(1000);

    expect([scrollY > 0, page.scrollY]).toEqual([true, scrollY]);
  });

  test('are still in their place in a silence, and after a jump into one', () => {
    follower.setSpokenNow({ ...spokenAt(900), word: null });
    run(1000);

    expect(page.scrollY).toBe(700);
  });
});

describe('an explainer', () => {
  test('of a card that stands in the band moves the page by nothing, nor do its points', () => {
    openAt(700);
    follower.setSpokenNow(spokenAt(950));

    for (const point of [null, 'row', 'last']) {
      follower.setSpokenNow(explaining(card, { point }));
      run(1000);
    }

    expect([page.scrollY, page.writes]).toEqual([700, 0]);
  });

  test('watches the part pointed at, and not its subject', () => {
    openAt(700);
    card.subject = elementAt(600, 1900);
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(1000);
    expect(page.writes).toBe(0);

    surroundings.parts.row = elementAt(1450, 1490);
    follower.setSpokenNow(explaining(card, { point: 'last' }));
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(1000);
    expect(page.scrollY).toBe(790);
  });

  test('that has to move the page goes at once far enough for its later points', () => {
    surroundings.laterPoints = ['last'];
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(1000);
    expect(page.scrollY).toBe(540);

    surroundings.laterPoints = [];
    page.writes = 0;
    follower.setSpokenNow(explaining(card, { point: 'last' }));
    run(1000);
    expect(page.writes).toBe(0);
  });

  test('that goes on to another point stops the scroll to the one before, and measures anew', () => {
    card.subject = elementAt(1000, 3000);
    surroundings.parts = { row: elementAt(1500, 1540), last: elementAt(1000, 1040) };
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(550);
    const { scrollY } = page;
    expect(scrollY).toBeGreaterThan(400);

    follower.setSpokenNow(explaining(card, { point: 'last' }));
    run(1000);
    expect(page.scrollY).toBe(scrollY);
  });

  test('that goes on to a point well placed already stops there, though the way led to a good place for it too', () => {
    surroundings.laterPoints = ['last'];
    surroundings.parts = { row: elementAt(1200, 1240), last: elementAt(1000, 1040) };
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(400);
    const { scrollY } = page;
    expect(scrollY).toBeGreaterThan(340);

    follower.setSpokenNow(explaining(card, { point: 'last' }));
    run(1000);
    expect(page.scrollY).toBe(scrollY);
  });

  test('does not measure with every word while it points at the same', () => {
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(1000);
    surroundings.parts.row = elementAt(3000, 3040);
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    run(1000);

    expect(page.scrollY).toBeLessThan(1000);
  });

  test('ended, keeps its subject in view above the sentence that follows it, if that fits', () => {
    openAt(700);
    follower.setSpokenNow(explaining(card, { point: 'row' }));
    follower.setSpokenNow({ ...spokenAt(1450), justExplained: card });
    run(1000);

    expect(page.scrollY).toBe(900 - 8);
  });
});

describe('a demo', () => {
  test('is waited for, and then scrolled to once', () => {
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    run(200);
    expect(page.writes).toBe(0);

    demoDraws([1100, 1500], [1200, 1240]);
    run(1000);
    const { scrollY } = page;
    expect(scrollY).toBe(800);

    demoDraws([1100, 1500], [1400, 1440]);
    run(1000);
    expect(page.scrollY).toBe(scrollY);
  });

  test('that is asked for another state stops the scroll to the one before until it has answered', () => {
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    demoDraws([1100, 1500], [1200, 1240]);
    run(300);
    const { scrollY } = page;
    surroundings.demoRects = () => null;
    follower.setSpokenNow(explaining(demo, { state: 'two', point: 'node-a' }));
    run(200);

    expect([scrollY > 0, page.scrollY]).toEqual([true, scrollY]);
  });

  test('whose answer finds the page on a good way lets it go on, and else turns it', () => {
    page.innerHeight = 700;
    demoDraws([1000, 2000], [1400, 1440]);
    follower.setSpokenNow(explaining(demo, { state: 'one', point: 'node-a' }));
    run(300);
    const { writes } = page;
    demoDraws([1000, 2000], [1390, 1430]);
    expect(page.frames.size).toBe(1);
    run(1000);
    expect([page.scrollY, page.writes > writes]).toEqual([950, true]);

    follower.setSpokenNow(explaining(demo, { state: 'two', point: 'node-b' }));
    demoDraws([1000, 2000], [1900, 1940]);
    run(100);
    demoDraws([1000, 2000], [1000, 1040]);
    run(1000);
    expect(page.scrollY).toBe(860);
  });
});
