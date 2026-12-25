import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { answerNarrator } from './answer-narrator.js';

// Each view is a word; the figure draws it, and marks the letters that a point names.
const STATES = new Map([['one', 'uno'], ['two', 'duo']]);
const POINTS = new Set(['o', 'x']);

const BOXES = {
  drawing: { top: 0, bottom: 50, left: 0, right: 90 },
  first: { top: 20, bottom: 30, left: 40, right: 50 },
  middle: { top: 10, bottom: 45, left: 5, right: 80 },
  last: { top: 25, bottom: 35, left: 30, right: 60 },
};

let document;
let narrator; // the embedding page's window
let sent; // the figure's messages to it
let selected;
let figure;
let capturing; // listeners by type, which linkedom would call last

beforeEach(() => {
  sent = [];
  narrator = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe('*');
      sent.push(data);
    },
  };
  open(narrator);
});

afterEach(() => {
  delete globalThis.document;
  delete globalThis.window;
});

function open(parent) {
  ({ document } = parseHTML(`<main>
    <button id="next"><i>Next</i></button> <input id="field">
    <div id="drawing"><b id="first">o</b><b id="middle">o</b><b id="last">o</b> <button id="inside">Ask</button></div>
  </main>`));
  selected = false;
  document.getSelection = () => ({ isCollapsed: !selected });
  for (const [id, box] of Object.entries(BOXES)) $(`#${id}`).getBoundingClientRect = () => box;

  capturing = {};
  figure = new FigureOfWords();

  globalThis.document = document;
  globalThis.window = new EventTarget();
  window.parent = parent ?? window;
  window.postMessage = () => expect.unreachable('a figure alone has nobody to tell');
  answerNarrator(figure, STATES, POINTS);
}

const $ = (selector) => document.querySelector(selector);

/** A figure that notes what is asked of it. */
class FigureOfWords {
  word = 'visitor’s own';
  mark = null;
  asked = [];

  root = Object.assign($('main'), { addEventListener: listenWithCapture });
  drawing = $('#drawing');

  currentView = () => this.word;

  restoreView = (word) => {
    this.word = word;
    this.asked.push('restore');
  };

  showNarratedView = (word, mark, { isFirst }) => {
    Object.assign(this, { word, mark });
    this.asked.push(isFirst ? 'show first' : 'show');
  };

  endNarration = () => {
    this.mark = null;
    this.asked.push('end');
  };

  standStill = () => this.asked.push('stand still');

  describeView = () => ({
    label: `the word ${this.word}`,
    plot: this.drawing,
    pointed: this.mark === 'o' ? [$('#first'), $('#middle'), $('#last')] : [],
  });
}

function listenWithCapture(type, listener, isCapturing) {
  expect(isCapturing).toBe(true);
  capturing[type] = listener;
}

function dispatch(type, target, details = {}) {
  const { Event } = document.defaultView;

  capturing[type]?.({ target });
  target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), details));
}

const press = (selector, details) => dispatch('click', $(selector), details);

function tell(data, source = narrator) {
  window.dispatchEvent(Object.assign(new Event('message'), { data, source }));
}

const show = (state, point = null) => tell({ narration: 'show', state, point });
const release = (restore) => tell({ narration: 'release', restore });
const messages = () => sent.map(({ narration }) => narration);

test('quiet stills the figure and is answered with every name, and the figure stays the visitor’s', () => {
  tell({ narration: 'quiet' });

  expect(sent).toEqual([{ narration: 'ready', states: ['one', 'two'], points: ['o', 'x'] }]);
  expect(figure.asked).toEqual(['stand still']);
});

describe('a state that is asked for', () => {
  test('is shown and answered with its name and the edges of the plot', () => {
    show('two');

    expect(figure.word).toBe('duo');
    expect(sent).toEqual([{ narration: 'shown', state: 'two', point: null, label: 'the word duo', plot: BOXES.drawing, pointed: null }]);
  });

  test('is answered with the edges that enclose every marked part, whichever part reaches out furthest', () => {
    show('one', 'o');

    expect(sent[0].pointed).toEqual({ top: 10, bottom: 45, left: 5, right: 80 });
  });

  test('is answered without edges when its point marks nothing', () => {
    show('one', 'x');

    expect(sent[0]).toMatchObject({ point: 'x', pointed: null });
  });

  test('is the first only when the figure was the visitor’s until then', () => {
    show('one');
    show('two');
    release(false);
    show('two');

    expect(figure.asked).toEqual(['show first', 'show', 'end', 'show first']);
  });
});

test.each([
  ['a state the figure lacks', { narration: 'show', state: 'three', point: null }],
  ['a state that is not a name', { narration: 'show', state: ['one'], point: null }],
  ['no state', { narration: 'show', point: 'o' }],
  ['a point the figure lacks', { narration: 'show', state: 'one', point: 'y' }],
  ['no point, rather than null', { narration: 'show', state: 'one' }],
  ['another meaning', { narration: 'rewind' }],
  ['an array with the names of a message', Object.assign([], { narration: 'show', state: 'one', point: null })],
  ['a text', 'show'],
  ['nothing', null],
])('a message with %s changes nothing', (_, message) => {
  tell(message);

  expect(figure.asked).toEqual([]);
  expect(sent).toEqual([]);
});

test('only the embedding page is listened to', () => {
  for (const source of [window, null, {}]) {
    tell({ narration: 'quiet' }, source);
    tell({ narration: 'show', state: 'one', point: null }, source);
  }

  expect(figure.asked).toEqual([]);
  expect(sent).toEqual([]);
});

describe('release', () => {
  test('brings back the view that the first state replaced, and ends the narration', () => {
    show('one', 'o');
    show('two');
    release(true);

    expect(figure).toMatchObject({ word: 'visitor’s own', mark: null });
    expect(figure.asked.slice(2)).toEqual(['restore', 'end']);
  });

  test('can keep what is drawn', () => {
    show('one', 'o');
    release(false);

    expect(figure).toMatchObject({ word: 'uno', mark: null });
  });

  test.each([undefined, null, 'true', 1])('that says %p of restoring is none', (restore) => {
    show('one', 'o');
    release(restore);

    expect(figure.mark).toBe('o');
  });

  test('changes nothing of a figure that is the visitor’s', () => {
    release(true);

    expect(figure.asked).toEqual([]);
  });

  test('lets each narration save the view it finds', () => {
    show('one');
    release(true);
    figure.word = 'another';
    show('two');
    release(true);

    expect(figure.word).toBe('another');
  });
});

describe('a visitor who uses a control of a shown figure', () => {
  test.each([
    ['a button', () => press('#next i')],
    ['a button in the drawing', () => press('#inside')],
    ['a form field', () => dispatch('change', $('#field'))],
  ])('takes it over with %s, and the narrator is told once', (_, use) => {
    show('one', 'o');
    use();
    use();

    expect(figure).toMatchObject({ word: 'uno', mark: null });
    expect(messages()).toEqual(['shown', 'input']);
  });

  test('has the marks gone before the control acts', () => {
    let markAtClick;
    $('#next').addEventListener('click', () => { markAtClick = figure.mark; });

    show('one', 'o');
    press('#next');

    expect(markAtClick).toBeNull();
  });

  test.each([true, false])('keeps the figure from what is asked until its release, with restore %p', (restore) => {
    show('one');
    press('#next');
    figure.word = 'made by the visitor';
    show('two', 'o');
    release(restore);

    expect(figure).toMatchObject({ word: 'made by the visitor', mark: null });
    expect(messages()).toEqual(['shown', 'input']);

    show('two');
    expect(figure.word).toBe('duo');
    release(true);
    expect(figure.word).toBe('made by the visitor');
  });
});

test('a visitor who uses a control of their own figure has nobody to tell', () => {
  press('#next');
  dispatch('change', $('#field'));

  expect(sent).toEqual([]);
});

describe('a click on the drawing', () => {
  test('asks for an explanation', () => {
    press('#first');

    expect(messages()).toEqual(['explain']);
  });

  test.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])('asks for none with %s', (key) => {
    press('#first', { [key]: true });

    expect(sent).toEqual([]);
  });

  test('asks for none on a control', () => {
    press('#inside');

    expect(sent).toEqual([]);
  });

  test('asks for none when it takes a selection away or makes one', () => {
    selected = true;
    dispatch('pointerdown', $('#first'));
    selected = false;
    press('#first');

    dispatch('pointerdown', $('#first'));
    selected = true;
    press('#first');

    expect(sent).toEqual([]);
  });

  test('asks for none from the first state until the release', () => {
    show('one');
    press('#first');
    press('#next');
    press('#first');
    expect(messages()).toEqual(['shown', 'input']);

    release(false);
    press('#first');
    expect(messages()).toEqual(['shown', 'input', 'explain']);
  });
});

test('a figure opened alone answers nobody', () => {
  open(null);
  press('#first');
  tell({ narration: 'show', state: 'one', point: null }, window);

  expect(figure.asked).toEqual([]);
});
