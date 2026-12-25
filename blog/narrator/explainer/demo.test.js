import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { Event as DomEvent, parseHTML } from 'linkedom';

import { Demo } from './demo.js';

const PLOT = { top: 100, bottom: 300, left: 10, right: 200 };
const FRAME = { top: 500, bottom: 1200, left: 50, right: 400 };
const READY = { narration: 'ready', states: ['one', 'two'], points: ['a'] };
const NODE = { top: 120, bottom: 140, left: 20, right: 40 };

let frame;
let sent;
let said;
let isOpen;
let demo;
let frameResized;

beforeEach(() => {
  jest.useFakeTimers();
  globalThis.window = new EventTarget();
  globalThis.ResizeObserver = class {
    constructor(callback) { frameResized = callback; }
    observe(element) { expect(element).toBe(frame); }
  };

  sent = [];
  frame = parseHTML('<iframe></iframe>').document.querySelector('iframe');
  const contentWindow = { postMessage: (message, origin) => sent.push([message, origin]) };
  Object.defineProperty(frame, 'contentWindow', { get: () => (frame.isConnected ? contentWindow : null) });
  Object.assign(frame, { clientLeft: 2, clientTop: 3, getBoundingClientRect: () => FRAME });

  isOpen = true;
  demo = new Demo(frame, { states: ['one', 'two'], points: ['a'], mustBeQuiet: () => isOpen });
  said = [];
  for (const type of ['geometrychange', 'input', 'explain']) demo.addEventListener(type, () => said.push(type));
});

afterEach(() => {
  jest.useRealTimers();
  delete globalThis.window;
  delete globalThis.ResizeObserver;
});

function answer(data, source = frame.contentWindow) {
  window.dispatchEvent(Object.assign(new Event('message'), { source, data }));
}

function answerShown(state, point, label = `at ${state}`) {
  answer({ narration: 'shown', state, point, label, plot: PLOT, pointed: point && NODE });
}

/** What the demo was told since the last time this was asked. */
function told() {
  return sent.splice(0).map(([message]) => message);
}

test('quiet may cross to another origin, and changes nothing by itself', () => {
  demo.quiet();

  expect(sent).toEqual([[{ narration: 'quiet' }, '*']]);
});

describe('a demo that is ready', () => {
  beforeEach(() => answer(READY));

  test('is asked once for each change of state or point', () => {
    demo.show('one', null);
    demo.show('one', null);
    demo.show('one', 'a');
    demo.show('one', 'a');
    demo.show('two', 'a');

    expect(told()).toEqual([
      { narration: 'show', state: 'one', point: null },
      { narration: 'show', state: 'one', point: 'a' },
      { narration: 'show', state: 'two', point: 'a' },
    ]);
  });

  test('is asked for a state again after a release', () => {
    demo.show('one', 'a');
    demo.release({ restore: true });
    demo.show('one', 'a');

    expect(told().map(({ narration, restore }) => [narration, restore])).toEqual([['show', undefined], ['release', true], ['show', undefined]]);
  });

  test('is released once, as told, and only when it was shown something', () => {
    demo.release({ restore: true });
    demo.show('one', null);
    told();
    demo.release({ restore: false });
    demo.release({ restore: true });

    expect(told()).toEqual([{ narration: 'release', restore: false }]);
  });

  test('is asked where things are now when its frame gets another size, but only while it is shown something', () => {
    frameResized();
    demo.show('one', 'a');
    told();
    frameResized();
    expect(told()).toEqual([{ narration: 'show', state: 'one', point: 'a' }]);

    demo.release({ restore: true });
    told();
    frameResized();
    expect(told()).toEqual([]);
  });

  test('gives its label and its rectangles, moved to where its frame is, inside the border', () => {
    expect([demo.label, demo.rects]).toEqual([null, null]);

    demo.show('one', 'a');
    answerShown('one', 'a', '“Leaves first” at step 1');

    expect(said).toEqual(['geometrychange']);
    expect(demo.label).toBe('“Leaves first” at step 1');
    expect(demo.rects).toEqual({
      plot: { top: 603, bottom: 803, left: 62, right: 252 },
      pointed: { top: 623, bottom: 643, left: 72, right: 92 },
    });

    demo.show('one', null);
    answerShown('one', null);
    expect(demo.rects.pointed).toBeNull();

    demo.release({ restore: true });
    expect(demo.rects).toBeNull();
  });

  test.each([
    ['another state', () => demo.show('two', 'a'), 'two'],
    ['the same again, for a frame of another size', () => frameResized(), 'one'],
  ])('is not looked at where it was once it is asked for %s, until it answers', (_, ask, state) => {
    demo.show('one', 'a');
    answerShown('one', 'a');
    ask();
    expect(demo.rects).toBeNull();

    answerShown(state, 'a');
    expect(demo.rects.pointed.top).toBe(623);
  });

  test('is looked at as a whole when it has not answered for 250 ms, and where it says once it does', () => {
    demo.show('one', 'a');
    jest.advanceTimersByTime(249);
    expect([demo.rects, said]).toEqual([null, []]);

    jest.advanceTimersByTime(1);
    expect([demo.rects, said]).toEqual([{ plot: FRAME, pointed: null }, ['geometrychange']]);

    answerShown('one', 'a');
    expect([demo.rects.pointed.top, said]).toEqual([623, ['geometrychange', 'geometrychange']]);
  });

  test('has 250 ms for each thing it is asked for, and none once it is released or has answered', () => {
    demo.show('one', 'a');
    jest.advanceTimersByTime(200);
    demo.show('two', 'a');
    jest.advanceTimersByTime(200);
    expect(said).toEqual([]);

    answerShown('two', 'a');
    jest.advanceTimersByTime(1000);
    expect(said).toEqual(['geometrychange']);

    demo.show('one', 'a');
    demo.release({ restore: true });
    jest.advanceTimersByTime(1000);
    expect(said).toEqual(['geometrychange']);
  });

  test('that says so again is asked nothing anew, and gets no longer to answer', () => {
    demo.show('one', 'a');
    told();
    jest.advanceTimersByTime(200);
    answer(READY);
    expect(told()).toEqual([]);

    jest.advanceTimersByTime(50);
    expect([demo.rects, said]).toEqual([{ plot: FRAME, pointed: null }, ['geometrychange']]);

    answerShown('one', 'a');
    answer(READY);
    expect(demo.rects.pointed.top).toBe(623);
  });

  test('is looked at where its newest answer says, when one from before a resize comes first', () => {
    demo.show('one', 'a');
    frameResized();
    answerShown('one', 'a');
    answer({ narration: 'shown', state: 'one', point: 'a', label: 'at one', plot: PLOT, pointed: { ...NODE, top: 220, bottom: 240 } });

    expect(demo.rects.pointed.top).toBe(723);
  });

  test.each([
    ['no plot', { plot: undefined }],
    ['a plot that is no object', { plot: null }],
    ['a plot without a side', { plot: { top: 100, bottom: 300, left: 10 } }],
    ['a plot at no number', { plot: { ...PLOT, top: NaN } }],
    ['an endless plot', { plot: { ...PLOT, bottom: Infinity } }],
    ['an edge that is text', { plot: { ...PLOT, right: '200' } }],
    ['a plot upside down', { plot: { ...PLOT, top: 301 } }],
    ['a plot turned left to right', { plot: { ...PLOT, left: 201 } }],
    ['nothing said of what is pointed at', { pointed: undefined }],
    ['a pointed part without sides', { pointed: {} }],
  ])('that answers with %s has not answered', (_, malformed) => {
    demo.show('one', 'a');
    answer({ narration: 'shown', state: 'one', point: 'a', label: 'at one', plot: PLOT, pointed: NODE, ...malformed });
    expect([demo.rects, demo.label, said]).toEqual([null, null, []]);

    jest.advanceTimersByTime(250);
    expect(demo.rects).toEqual({ plot: FRAME, pointed: null });
  });

  test('has no label when it gives one that is no text, and is looked at where it says all the same', () => {
    demo.show('one', 'a');
    answerShown('one', 'a', { step: 1 });

    expect([demo.label, demo.rects.pointed.top]).toEqual([null, 623]);
  });

  test('may send an answer that names nothing after its release', () => {
    demo.show('one', 'a');
    demo.release({ restore: true });

    expect(() => answer({ narration: 'shown' })).not.toThrow();
    expect(said).toEqual([]);
  });

  test('that is taken off the page is told nothing more, and is nowhere to be looked at', () => {
    demo.show('one', 'a');
    answerShown('one', 'a');
    told();
    frame.remove();
    frameResized();
    demo.quiet();
    demo.show('two', 'a');
    jest.advanceTimersByTime(1000);
    expect([demo.rects, demo.label]).toEqual([null, null]);

    answer({ narration: 'shown', state: 'two', point: 'a', label: 'at two', plot: PLOT, pointed: NODE }, null);
    expect(demo.label).toBeNull();

    demo.release({ restore: true });
    expect(told()).toEqual([]);
  });

  test('is not believed about a state or point that is no longer wanted', () => {
    demo.show('one', 'a');
    demo.show('two', 'a');
    answerShown('one', 'a');
    answerShown('two', null);
    expect([demo.label, said]).toEqual([null, []]);

    demo.release({ restore: true });
    answerShown('two', 'a');
    expect([demo.label, said]).toEqual([null, []]);
  });

  test('tells of the visitor’s input only while it is shown a state, and of a click to explain only when not', () => {
    answer({ narration: 'input' });
    answer({ narration: 'explain' });
    demo.show('one', null);
    answer({ narration: 'explain' });
    answer({ narration: 'input' });

    expect(said).toEqual(['explain', 'input']);
  });

  test('is quieted and shown the state of the moment anew when its frame loads another page', () => {
    demo.show('one', 'a');
    answerShown('one', 'a');
    told();

    frame.dispatchEvent(new DomEvent('load'));
    demo.show('two', 'a');
    expect([told(), demo.rects]).toEqual([[{ narration: 'quiet' }], null]);

    answer(READY);
    expect(told()).toEqual([{ narration: 'show', state: 'two', point: 'a' }]);
  });
});

test('a demo whose frame loads during a passage is asked for the same again once it is ready, and has 250 ms from the load', () => {
  answer(READY);
  demo.show('one', 'a');
  answerShown('one', 'a');
  told();

  frame.dispatchEvent(new DomEvent('load'));
  expect([demo.rects, demo.label]).toEqual([null, null]);

  // Sent by the page before.
  answerShown('one', 'a');
  answer({ narration: 'input' });
  expect([demo.rects, demo.label, said]).toEqual([null, null, ['geometrychange']]);

  jest.advanceTimersByTime(200);
  answer(READY);
  expect(told()).toEqual([{ narration: 'quiet' }, { narration: 'show', state: 'one', point: 'a' }]);

  jest.advanceTimersByTime(50);
  expect(demo.rects).toEqual({ plot: FRAME, pointed: null });

  answerShown('one', 'a');
  expect(demo.rects.pointed.top).toBe(623);
});

test.each([
  ['a state', { states: ['one'], points: ['a'] }],
  ['a point', { states: ['one', 'two'], points: ['b'] }],
  ['any names', {}],
  ['names in a list', { states: 'one two', points: 'a' }],
])('a demo that is ready without %s that its explainer asks for is never operated', (_, names) => {
  answer({ narration: 'ready', ...names });
  demo.show('one', 'a');
  jest.advanceTimersByTime(250);
  answerShown('one', 'a');
  expect([demo.rects, demo.label]).toEqual([{ plot: FRAME, pointed: null }, null]);

  demo.release({ restore: true });
  expect(told()).toEqual([]);
});

test('a demo that is not ready is told nothing but to be quiet, until it says that it is', () => {
  demo.show('one', 'a');
  demo.release({ restore: true });
  demo.show('two', null);
  expect(told()).toEqual([]);

  answer(READY);
  expect(told()).toEqual([{ narration: 'show', state: 'two', point: null }]);
});

test('a frame that loads while no narrator is open may play by itself', () => {
  isOpen = false;
  frame.dispatchEvent(new DomEvent('load'));

  expect(told()).toEqual([]);
});

test.each([
  ['from another window', { narration: 'ready' }, {}],
  ['that is not of the narration', { type: 'digest-figure-height', height: 700 }, undefined],
  ['that is no object', null, undefined],
])('a message %s is ignored', (_, data, source) => {
  answer(data, source);
  demo.show('one', null);

  expect([told(), said]).toEqual([[], []]);
});

test('a demo that never says that it is ready is looked at as a whole, as long as it is wanted', () => {
  demo.show('one', 'a');
  jest.advanceTimersByTime(250);
  expect([demo.rects, said]).toEqual([{ plot: FRAME, pointed: null }, ['geometrychange']]);

  demo.release({ restore: true });
  expect(demo.rects).toBeNull();
});
