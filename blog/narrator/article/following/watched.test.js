import { afterEach, beforeEach, expect, test } from 'bun:test';

import { NOTHING_SPOKEN } from '../../timing.js';
import { correction } from './placement.js';
import { watchedNow } from './watched.js';

const AREA = { top: 100, height: 500 }; // from 100 to 600, its band from 200 to 450
const WITHOUT_DEMO = { area: AREA, demoRects: null, laterPoints: [] };

let parts;

beforeEach(() => {
  parts = {};
  globalThis.document = { getElementById: (id) => parts[id] };
});

afterEach(() => {
  delete globalThis.document;
});

function elementAt(top, bottom) {
  return { closest: () => null, getBoundingClientRect: () => ({ top, bottom }) };
}

/** A word on a line of 30 px; a range over two words reaches from the first to the last. */
function wordAt(top) {
  const ownerDocument = {
    createRange: () => ({
      setStart({ top: start }) { this.start = start; },
      setEnd({ top: end }) { this.end = end; },
      getBoundingClientRect() { return { top: this.start, bottom: this.end + 30 }; },
    }),
  };
  const position = { node: { top, ownerDocument }, offset: 0 };

  return { start: position, end: position };
}

function explaining(subject, { operatesDemo = false, point = null } = {}) {
  return { ...NOTHING_SPOKEN, lastWord: {}, explainer: { subject, operatesDemo }, point };
}

test('nothing is watched while nothing is spoken', () => {
  expect(watchedNow(NOTHING_SPOKEN, WITHOUT_DEMO)).toBeNull();
});

test('in the article it is the last word begun', () => {
  const sentence = { first: wordAt(100), last: wordAt(160) };

  expect(watchedNow({ ...NOTHING_SPOKEN, lastWord: wordAt(130), sentence }, WITHOUT_DEMO)).toEqual({
    rect: { top: 130, bottom: 160 }, context: null, later: [], leftBehind: null,
  });
});

test('after an explainer its subject is watched too, with the whole sentence', () => {
  const sentence = { first: wordAt(300), last: wordAt(360) };
  const justExplained = { subject: elementAt(50, 280) };

  expect(watchedNow({ ...NOTHING_SPOKEN, lastWord: wordAt(300), sentence, justExplained }, WITHOUT_DEMO).leftBehind).toEqual({
    subject: { top: 50, bottom: 280 }, sentence: { top: 300, bottom: 390 },
  });
});

test('in an explainer it is the part pointed at, with those of later in their order, and the subject around them', () => {
  parts = { row: elementAt(120, 150), last: elementAt(200, 230), hidden: elementAt(0, 0) };
  const watched = watchedNow(explaining(elementAt(100, 250), { point: 'row' }), { ...WITHOUT_DEMO, laterPoints: ['last', null, 'hidden'] });

  expect(watched).toEqual({
    rect: { top: 120, bottom: 150 },
    context: { top: 100, bottom: 250 },
    // The subject stands in for no part, and for one that is not displayed.
    later: [{ top: 200, bottom: 230 }, { top: 100, bottom: 250 }, { top: 100, bottom: 250 }],
    leftBehind: null,
  });
});

function watchDemo(demoRects) {
  return watchedNow(explaining(elementAt(50, 600), { operatesDemo: true, point: 'node-a' }), { area: AREA, demoRects, laterPoints: ['node-b'] });
}

test('in a demo it is what the demo points at, or else its plot, and nothing until the demo has answered', () => {
  const plot = { top: 150, bottom: 400 };
  const pointed = { top: 200, bottom: 240 };

  expect(watchDemo(null)).toBeNull();
  expect(watchDemo({ plot, pointed })).toEqual({ rect: pointed, context: plot, later: [plot], leftBehind: null });
  expect(watchDemo({ plot, pointed: null }).rect).toBe(plot);
});

test.each([
  ['is brought into the band whole with the part pointed at, if it fits there', { top: 400, bottom: 650 }, 200],
  ['is only kept in view, if it is too tall for the band', { top: 400, bottom: 700 }, 108],
])('the plot of a demo %s', (_, plot, distance) => {
  const watched = watchDemo({ plot, pointed: { top: 440, bottom: 480 } });

  expect(correction(watched, AREA, [-Infinity, Infinity])).toBe(distance);
});
