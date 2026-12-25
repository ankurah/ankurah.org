import { afterEach, beforeEach, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { boxOfPoint, Pointer } from './pointer.js';

const ARTICLE = `<article>
  <dl id="card"><div id="first"><dt>One</dt></div><div id="second"><dt>Two <code id="inline">x</code></dt></div></dl>
  <pre id="code"><code>fetch(<span id="predicate">"a = ?"</span>)</code></pre></article>`;

let document;
let pointer;

beforeEach(() => {
  globalThis.CSS = { highlights: new Map() };
  globalThis.Highlight = class { constructor(range) { this.range = range; } };
  ({ document } = parseHTML(ARTICLE));
  document.createRange = () => ({ selectNodeContents(element) { this.contentsOf = element.id; } });
  pointer = new Pointer();
});

afterEach(() => {
  delete globalThis.CSS;
  delete globalThis.Highlight;
});

function pointAt(id) {
  pointer.pointAt(id && document.getElementById(id));
}

function pointed() {
  return {
    elements: [...document.querySelectorAll('[data-pointed]')].map(({ id }) => id),
    text: CSS.highlights.get('narration-point')?.range.contentsOf ?? null,
  };
}

test('an element is pointed at by its attribute, one at a time', () => {
  pointAt('first');
  expect(pointed()).toEqual({ elements: ['first'], text: null });

  pointAt('second');
  expect(pointed()).toEqual({ elements: ['second'], text: null });
});

test.each(['predicate', 'code', 'inline'])('code (%s) is pointed at by a mark over its characters, above those of the spoken words', (id) => {
  pointAt(id);

  expect(pointed()).toEqual({ elements: [], text: id });
  expect(CSS.highlights.get('narration-point').priority).toBe(2);
});

test('pointing at nothing leaves the article as it was, whatever was pointed at', () => {
  const before = document.querySelector('article').outerHTML;

  for (const id of ['first', 'predicate', null]) pointAt(id);
  expect(pointed()).toEqual({ elements: [], text: null });

  for (const id of ['predicate', 'first', null]) pointAt(id);
  expect(pointed()).toEqual({ elements: [], text: null });
  expect(document.querySelector('article').outerHTML).toBe(before);
});

test('a point that stays is not marked again', () => {
  pointAt('predicate');
  const mark = CSS.highlights.get('narration-point');
  pointAt('predicate');

  expect(CSS.highlights.get('narration-point')).toBe(mark);
});

test('a browser without the highlight API points at every part by its attribute', () => {
  globalThis.CSS = {};
  pointAt('predicate');
  expect([...document.querySelectorAll('[data-pointed]')].map(({ id }) => id)).toEqual(['predicate']);

  pointAt('first');
  expect([...document.querySelectorAll('[data-pointed]')].map(({ id }) => id)).toEqual(['first']);
});

test('the box of a point goes around what it marks: the characters of code, and any other element whole', () => {
  document.createRange = () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ top: 10, bottom: 50 }) });
  const [row, predicate] = ['first', 'predicate'].map((id) => document.getElementById(id));
  row.getBoundingClientRect = () => ({ top: 100, bottom: 140 });
  expect([boxOfPoint(row), boxOfPoint(predicate)]).toEqual([{ top: 100, bottom: 140 }, { top: 10, bottom: 50 }]);

  row.getBoundingClientRect = () => ({ top: 0, bottom: 0 });
  expect(boxOfPoint(row)).toBeNull();
});
