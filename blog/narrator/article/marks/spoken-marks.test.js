import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { SpokenMarks } from './spoken-marks.js';
import { readSections } from '../../spoken.js';
import { NOTHING_SPOKEN } from '../../timing.js';

let words;
let preference;
let lineTop;

beforeEach(() => {
  lineTop = 100;
  // Without blending, both marks are the browser's own.
  globalThis.CSS = { highlights: new Map(), supports: () => false };
  preference = Object.assign(new EventTarget(), { matches: false });
  globalThis.window = { matchMedia: () => preference };
  globalThis.getComputedStyle = () => ({
    position: 'static', overflowX: 'visible', overflowY: 'visible', clipPath: 'none', opacity: '1', filter: 'none', mixBlendMode: 'normal',
    backgroundImage: 'none', backgroundColor: 'rgb(255, 255, 255)',
  });
  globalThis.Highlight = class {
    constructor(range) {
      this.range = range;
    }
  };

  globalThis.document = parseHTML('<html><body><article><p>It works. Really</p></article></body></html>').document;
  [{ blocks: [{ words }] }] = readSections(document.querySelector('article'));

  // A range that knows its text, for words that lie in one text node.
  document.createRange = () => ({
    setStart(node, offset) { this.start = offset; },
    setEnd(node, offset) { this.text = node.data.slice(this.start, offset); },
    getClientRects() { return [{ left: 0, right: 10, top: lineTop, bottom: lineTop + 20 }]; },
  });
});

afterEach(() => {
  for (const name of ['CSS', 'Highlight', 'document', 'window', 'getComputedStyle']) delete globalThis[name];
});

function markedTexts() {
  return Object.fromEntries([...CSS.highlights].map(([name, { range }]) => [name, range.text]));
}

test('the word and its whole sentence are marked, the word above the sentence', () => {
  new SpokenMarks().show({ word: words[1], sentence: { first: words[0], last: words[1] } });

  expect(markedTexts()).toEqual({ 'narration-sentence': 'It works.', 'narration-word': 'works.' });
  expect(CSS.highlights.get('narration-word').priority).toBeGreaterThan(CSS.highlights.get('narration-sentence').priority);
});

test('the marks move with the word, and in a silence only the sentence stays marked', () => {
  const marks = new SpokenMarks();
  const sentence = { first: words[0], last: words[1] };

  marks.show({ word: words[0], sentence });
  marks.show({ word: words[1], sentence });
  expect(markedTexts()['narration-word']).toBe('works.');

  marks.show({ word: null, sentence });
  expect(markedTexts()).toEqual({ 'narration-sentence': 'It works.' });
});

test('nothing stays marked when nothing is spoken', () => {
  const marks = new SpokenMarks();

  marks.show({ word: words[2], sentence: { first: words[2], last: words[2] } });
  marks.show(NOTHING_SPOKEN);

  expect(markedTexts()).toEqual({});
});

test('a mark that has not changed is not made again', () => {
  const marks = new SpokenMarks();
  const spokenNow = { word: words[0], sentence: { first: words[0], last: words[1] } };

  marks.show(spokenNow);
  const before = ['narration-sentence', 'narration-word'].map((name) => CSS.highlights.get(name));
  marks.show(spokenNow);

  expect(CSS.highlights.size).toBe(2);
  expect(CSS.highlights.get('narration-sentence')).toBe(before[0]);
  expect(CSS.highlights.get('narration-word')).toBe(before[1]);
});

test('a browser without the highlight API marks nothing and does not fail', () => {
  globalThis.CSS = { supports: () => false };

  expect(() => new SpokenMarks().show({ word: words[0], sentence: { first: words[0], last: words[1] } })).not.toThrow();
});

describe('a word that can be drawn with rounded corners', () => {
  let marks;

  beforeEach(() => {
    CSS.supports = () => true;
    marks = new SpokenMarks();
    marks.overlay.getBoundingClientRect = () => ({ left: 0, top: 0 });
    marks.show({ word: words[1], sentence: { first: words[0], last: words[1] } });
  });

  function drawnTops() {
    return [...marks.overlay.children].map(({ style }) => style.top);
  }

  test('is drawn in place of the browser’s own mark, above that of the sentence, and goes with a silence', () => {
    expect([drawnTops(), markedTexts()]).toEqual([['100px'], { 'narration-sentence': 'It works.' }]);

    marks.show({ word: null, sentence: { first: words[0], last: words[1] } });
    expect(drawnTops()).toEqual([]);
  });

  test('is drawn anew where it stands after the layout has changed', () => {
    lineTop = 300;
    marks.layoutChanged();

    expect(drawnTops()).toEqual(['300px']);
  });

  test('has the browser’s own mark back once the visitor asks for more contrast', () => {
    preference.matches = true;
    preference.dispatchEvent(new Event('change'));

    expect([drawnTops(), markedTexts()['narration-word']]).toEqual([[], 'works.']);
  });
});
