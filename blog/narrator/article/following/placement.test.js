import { describe, expect, test } from 'bun:test';

import { correction, isInPlaceAfter, isInSight } from './placement.js';

const AREA = { top: 100, height: 500 }; // from 100 to 600, its band from 200 to 450
const ANYWHERE = [-Infinity, Infinity];

function box(top, bottom) {
  return { top, bottom };
}

function toWord(top, { leftBehind = null, travel = ANYWHERE } = {}) {
  return correction({ rect: box(top, top + 30), context: null, later: [], leftBehind }, AREA, travel);
}

function toPart(rect, { context = rect, later = [], travel = ANYWHERE } = {}) {
  return correction({ rect, context, later, leftBehind: null }, AREA, travel);
}

describe('anything', () => {
  test.each([198, 200, 420, 422])('at %i px, in the band or two pixels out of it, stays there', (top) => {
    expect([toWord(top), toPart(box(top, top + 30))]).toEqual([0, 0]);
  });

  test('that the page cannot bring into the band goes as near as it can', () => {
    expect([toWord(700, { travel: [-50, 40] }), toPart(box(110, 140), { travel: [-50, 40] })]).toEqual([40, -50]);
    expect([toWord(700, { travel: [-50, 0] }), toWord(110, { travel: [0, 40] })]).toEqual([0, 0]);
  });

  test('stays where it is when the bar leaves no room', () => {
    expect(correction({ rect: box(0, 30), context: null, later: [], leftBehind: null }, { top: 100, height: 0 }, ANYWHERE)).toBe(0);
  });
});

describe('a word', () => {
  test.each([[423, 223], [190, -10], [1000, 800]])('at %i px goes to the band’s top', (top, distance) => {
    expect(toWord(top)).toBe(distance);
  });

  test('after an explainer comes up only as far as the whole subject stays in view above its sentence', () => {
    // The subject's top may come to 108, eight pixels below the bar.
    expect(toWord(450, { leftBehind: { subject: box(300, 400), sentence: box(420, 480) } })).toBe(192);
  });

  test('after an explainer goes no further than to the band’s top, though the subject would have room', () => {
    expect(toWord(450, { leftBehind: { subject: box(430, 440), sentence: box(450, 480) } })).toBe(250);
  });

  test.each([
    ['is too long for the band', box(420, 700)],
    ['would end below the band', box(420, 645)],
  ])('after an explainer goes to the band’s top when its sentence %s', (_, sentence) => {
    expect(toWord(450, { leftBehind: { subject: box(300, 400), sentence } })).toBe(250);
  });

  test('after an explainer goes no less far for a sentence that would cover the band', () => {
    expect(toWord(450, { leftBehind: { subject: box(340, 400), sentence: box(420, 700) } })).toBe(250);
  });

  test('after an explainer is in no need to move while it is in the band, wherever the subject is', () => {
    expect(toWord(300, { leftBehind: { subject: box(20, 90), sentence: box(300, 330) } })).toBe(0);
  });
});

describe('a part of a subject', () => {
  test.each([[53, 53], [54, 54], [67, 67]])('%i px below the band goes that far', (below, distance) => {
    expect(toPart(box(396 + below, 450 + below))).toBe(distance);
  });

  test('above the band goes down to it', () => {
    expect(toPart(box(150, 190))).toBe(-50);
  });

  test('taller than the band has only to cover it', () => {
    expect(toPart(box(150, 500))).toBe(0);
  });

  test('taller than the reading area goes no further than to cover the band, whatever is around it or comes later', () => {
    expect(toPart(box(260, 760), { context: box(250, 800), later: [box(500, 520)] })).toBe(60);
  });

  test('goes far enough for its whole subject to be seen', () => {
    // The subject's bottom comes to 592, eight pixels above the end of the reading area.
    expect(toPart(box(440, 480), { context: box(420, 720) })).toBe(128);
  });

  test('of a subject that cannot be seen whole goes the least distance', () => {
    expect(toPart(box(440, 480), { context: box(420, 920) })).toBe(30);
  });

  test('goes far enough for the parts spoken of later, which then need no scroll of their own', () => {
    const later = [box(500, 540), box(560, 600)];

    expect(toPart(box(440, 480), { context: box(400, 1000), later })).toBe(150);
    for (const { top, bottom } of later) expect(toPart(box(top - 150, bottom - 150))).toBe(0);
  });

  test('looks no further ahead than to the first part that does not fit with it', () => {
    const later = [box(500, 540), box(900, 940), box(560, 600)];

    expect(toPart(box(440, 480), { context: box(400, 1000), later })).toBe(90);
  });

  test('in the band does not move for the parts spoken of later, or for its subject', () => {
    expect(toPart(box(300, 340), { context: box(20, 900), later: [box(500, 540)] })).toBe(0);
  });

  test('taller than the band is brought whole into view, if it fits there', () => {
    expect(toPart(box(300, 760))).toBe(168);
    expect(toPart(box(300, 760), { context: box(290, 1200) })).toBe(168);
  });
});

test('a scroll under way leads to a good place, or not', () => {
  expect([198, 298, 300, 302].map((distance) => isInPlaceAfter(distance, box(500, 530), AREA, ANYWHERE))).toEqual([true, true, true, true]);
  expect([75, 303].map((distance) => isInPlaceAfter(distance, box(500, 530), AREA, ANYWHERE))).toEqual([false, false]);
  expect(isInPlaceAfter(40, box(500, 530), AREA, [-50, 40])).toBe(true);
});

describe('in sight', () => {
  test.each([
    ['whole, away from the edges', box(108, 592), true],
    ['two pixels nearer to an edge', box(106, 300), true],
    ['nearer to the top than that', box(105, 300), false],
    ['nearer to the bottom than that', box(400, 595), false],
    ['too tall, but over the whole area', box(50, 700), true],
    ['too tall, and leaving a part of the area', box(150, 800), false],
  ])('is a thing that is %s: %p', (_, rect, isSeen) => {
    expect(isInSight(rect, AREA, ANYWHERE)).toBe(isSeen);
  });

  test('is a thing at the end of the page, where it can be brought no nearer', () => {
    expect(isInSight(box(570, 600), AREA, [-900, 0])).toBe(true);
    expect(isInSight(box(570, 600), AREA, [-900, 30])).toBe(false);
  });
});
