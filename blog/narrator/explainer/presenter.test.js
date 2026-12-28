import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { Event as DomEvent, parseHTML } from 'linkedom';

import { Presenter } from './presenter.js';
import { NOTHING_SPOKEN } from '../timing.js';

const PAGE = '<article><div id="card"><b id="row">Row</b></div><iframe id="demo"></iframe>'
  + '<aside><p data-state="one" data-point="row">One</p><p data-state="two">Two</p></aside></article>';

const PROSE = { ...NOTHING_SPOKEN, word: 'article word', lastWord: 'article word', sentence: 'article sentence' };

let toDemo;
let toControls;
let captions;
let told;
let card;
let demo;
let presenter;

/** The bar's side of the presenter, which notes what it is told. */
const CONTROLS = {
  open: (title) => toControls.push(`open ${title}`),
  showHandOver: (label) => toControls.push(`hand over: ${label}`),
  takeBack: () => toControls.push('take back'),
  close: () => toControls.push('close'),
};

const CAPTION = {
  show: ({ lastWord }, sentence) => captions.push(`${lastWord} in ${sentence}`),
  hide: () => captions.push('hide'),
};

beforeEach(() => {
  jest.useFakeTimers();
  const { document } = parseHTML(PAGE);
  Object.assign(globalThis, {
    document,
    window: new EventTarget(),
    CSS: { highlights: new Map() },
    ResizeObserver: class { observe() {} },
  });

  toDemo = [];
  toControls = [];
  captions = [];
  told = [];
  const frame = document.getElementById('demo');
  Object.defineProperty(frame, 'contentWindow', { value: { postMessage: (message) => toDemo.push(message) } });
  Object.assign(frame, { clientLeft: 0, clientTop: 0, getBoundingClientRect: () => ({ top: 0, left: 0 }) });

  card = { subject: document.getElementById('card'), title: 'Explaining the card', operatesDemo: false };
  demo = { subject: frame, title: 'Explaining the demo', operatesDemo: true, element: document.querySelector('aside') };

  presenter = new Presenter({
    passages: new Map([
      [card, { startMs: 1000, endMs: 2000, sentences: new Map([['sentence', 'its words']]) }],
      [demo, { startMs: 5000, endMs: 9000, sentences: new Map([['sentence', 'its words']]) }],
    ]),
    controls: CONTROLS,
    caption: CAPTION,
    isNarratorOpen: () => true,
    onExplain: (startMs) => told.push(`explain from ${startMs}`),
    onHandOver: () => told.push('hand over'),
    onDemoGeometryChange: () => told.push('geometrychange'),
  });
  answer({ narration: 'ready', states: ['one', 'two'], points: ['row'] });
});

afterEach(() => {
  jest.useRealTimers();

  for (const name of ['document', 'window', 'CSS', 'ResizeObserver']) delete globalThis[name];
});

function answer(data) {
  window.dispatchEvent(Object.assign(new Event('message'), { source: demo.subject.contentWindow, data }));
}

function explaining(explainer, { point = null, state = null } = {}) {
  return { ...NOTHING_SPOKEN, word: 'word', lastWord: 'word', sentence: 'sentence', explainer, point, state };
}

function pointed() {
  return [...document.querySelectorAll('[data-pointed]')].map(({ id }) => id);
}

test('words of the article are marked and followed where they stand, and need nothing else', () => {
  expect(presenter.show(PROSE)).toEqual({ marked: PROSE, followed: PROSE });
  expect([toControls, captions, toDemo, presenter.passage]).toEqual([[], [], [], undefined]);
});

test('a spoken transition uses captions without marking visible text or offering to skip a whole explanation', () => {
  card.captionOnly = true;
  const lead = explaining(card);
  expect(presenter.show(lead)).toEqual({ marked: NOTHING_SPOKEN, followed: lead });
  expect(toControls).toEqual(['close']);
  expect(captions).toContain('word in its words');
  expect(presenter.show(PROSE).marked).toBe(PROSE);
});

test('an explainer is told of once, points at its subject, is followed, and has no words to mark but those of its caption', () => {
  const spokenNow = explaining(card, { point: 'row' });
  expect(presenter.show(spokenNow)).toEqual({ marked: NOTHING_SPOKEN, followed: spokenNow });
  expect(pointed()).toEqual(['row']);
  expect(presenter.passage).toMatchObject({ startMs: 1000, endMs: 2000 });

  presenter.show(explaining(card));
  expect(pointed()).toEqual([]);
  expect(toControls).toEqual(['open Explaining the card']);
  expect(captions).toEqual(['hide', 'word in its words', 'word in its words']);
});

test('the end of an explainer leaves no caption, and points at nothing', () => {
  presenter.show(explaining(card, { point: 'row' }));
  presenter.show(PROSE);

  expect([pointed(), toControls.at(-1), captions.at(-1)]).toEqual([[], 'close', 'hide']);
});

describe('a demo', () => {
  test('is quieted with every other, and shown the state and point of the moment, which are not looked for on the page', () => {
    presenter.quietDemos();
    presenter.show(explaining(demo, { state: 'one', point: 'row' }));

    expect(toDemo).toEqual([{ narration: 'quiet' }, { narration: 'show', state: 'one', point: 'row' }]);
    expect(pointed()).toEqual([]);
  });

  test('is given back as the visitor left it at the end of its explainer, also when another follows', () => {
    presenter.show(explaining(demo, { state: 'one' }));
    presenter.show(explaining(card));

    expect(toDemo.at(-1)).toEqual({ narration: 'release', restore: true });
    expect(toControls.at(-1)).toBe('open Explaining the card');
  });

  test('has its rectangles told only while it is being explained', () => {
    presenter.show(explaining(demo, { state: 'one' }));
    expect(presenter.demoRects).toBeNull();

    const plot = { top: 1, bottom: 2, left: 3, right: 4 };
    answer({ narration: 'shown', state: 'one', point: null, label: 'at step 1', plot, pointed: null });
    expect([told, presenter.demoRects]).toEqual([['geometrychange'], { plot, pointed: null }]);

    presenter.show(PROSE);
    expect(presenter.demoRects).toBeNull();
  });

  test.each([
    ['state', { states: ['one'], points: ['row'] }],
    ['point', { states: ['one', 'two'], points: [] }],
  ])('that lacks a %s of its explainer is shown nothing of it', (_, names) => {
    demo.subject.dispatchEvent(new DomEvent('load'));
    answer({ narration: 'ready', ...names });
    presenter.show(explaining(demo, { state: 'one' }));

    expect(toDemo).toEqual([{ narration: 'quiet' }]);
  });

  test('clicked at another time asks for its explainer, from its start', () => {
    presenter.show(explaining(card));
    answer({ narration: 'explain' });

    expect(told).toEqual(['explain from 5000']);
  });
});

describe('a demo that the visitor takes over', () => {
  beforeEach(() => {
    presenter.show(explaining(demo, { state: 'one' }));
    answer({ narration: 'shown', state: 'one', point: null, label: 'at step 1', plot: { top: 1, bottom: 2, left: 3, right: 4 }, pointed: null });
    told = [];
    toDemo = [];
    answer({ narration: 'input' });
  });

  test('is theirs as they have it, without a caption, and the bar offers the way back to where the narration left it', () => {
    expect(toDemo).toEqual([{ narration: 'release', restore: false }]);
    expect([toControls.at(-1), captions.at(-1)]).toEqual(['hand over: at step 1', 'hide']);
    expect([told, presenter.isExploring]).toEqual([['hand over'], true]);
  });

  test('is neither shown anything nor has words marked or followed, while the voice stays in the explainer', () => {
    expect(presenter.show(explaining(demo, { state: 'two' }))).toEqual({ marked: NOTHING_SPOKEN, followed: NOTHING_SPOKEN });
    expect(toDemo).toHaveLength(1);
  });

  test('does not start its explainer over when its drawing is clicked', () => {
    answer({ narration: 'explain' });

    expect(told).toEqual(['hand over']);
  });

  test('is shown the state of the moment once the narration rejoins, and given back at the end', () => {
    presenter.rejoin(explaining(demo, { state: 'one' }));
    presenter.rejoin(explaining(demo, { state: 'one' }));
    expect(toControls.slice(1)).toEqual(['hand over: at step 1', 'take back']);

    presenter.show(explaining(demo, { state: 'one' }));
    expect(captions.at(-1)).toBe('word in its words');
    presenter.show(PROSE);

    expect(toDemo.slice(1)).toEqual([{ narration: 'show', state: 'one', point: null }, { narration: 'release', restore: true }]);
  });

  test.each([
    ['the article', () => PROSE, 'close'],
    ['another explainer', () => explaining(card), 'open Explaining the card'],
  ])('is not told of again when the narration rejoins in %s', (_, elsewhere, told) => {
    presenter.rejoin(elsewhere());
    presenter.show(elsewhere());

    expect(toControls.slice(1)).toEqual(['hand over: at step 1', told]);
    expect([toDemo.length, presenter.isExploring]).toEqual([1, false]);
  });

  test('stays as they have it when the voice leaves the explainer, and is explained again another time', () => {
    presenter.show(PROSE);
    expect([toDemo.length, presenter.isExploring, toControls.at(-1)]).toEqual([1, false, 'close']);

    presenter.show(explaining(demo, { state: 'two' }));
    expect(toDemo.at(-1)).toEqual({ narration: 'show', state: 'two', point: null });
  });
});
