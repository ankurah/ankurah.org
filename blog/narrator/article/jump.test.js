import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Event, parseHTML } from 'linkedom';

import { listenForJumps } from './jump.js';
import { readSections } from '../spoken.js';
import { Timeline } from '../timing.js';

const PAGE = `
  <article>
    <h1>One two</h1>
    <p>Three. <a href="/">Four</a> and <em>re-entry</em></p>
    <p id="changed">New text</p>
    <p id="indented"> Six</p>
    <pre>code</pre>
    <ul><li>Seven <span data-narration="skip">not <b>said</b></span></li></ul>
    <p id="wrapped">One two. Three four. Five.</p>
  </article>`;

const TIMING = {
  sound: 'narration.mp3',
  duration_ms: 10000,
  sections: [{
    name: 'opening',
    blocks: [
      { text: 'One two', words: [[0, 1500], [2000, 2500]] },
      { text: 'Three. Four and re-entry', words: [[3000, 3500], [4000, 4200], [4200, 4500], [4500, 5000]] },
      { text: 'Old text', words: [[5000, 5500], [5500, 6000]] },
      { text: 'Six', words: [[6000, 7000]] },
      { text: 'Seven', words: [[7000, 8000]] },
      { text: 'One two. Three four. Five.', words: [[8000, 8200], [8200, 8400], [8400, 8600], [8600, 8800], [9000, 9200]] },
    ],
  }],
};

let isOpen;
let selected;
let lines;
let jumps;

beforeEach(() => {
  globalThis.document = parseHTML(PAGE).document;
  document.getSelection = () => ({ isCollapsed: !selected });

  isOpen = true;
  selected = false;
  jumps = [];

  layOut();

  const article = document.querySelector('article');
  const sections = readSections(article);

  listenForJumps(article, {
    sections,
    timeline: new Timeline(sections, TIMING),
    canJump: () => isOpen,
    onJump: (ms) => jumps.push(ms),
  });
});

afterEach(() => {
  delete globalThis.document;
  delete globalThis.getComputedStyle;
});

/**
 * Lays out text in lines of 20 px, 30 px apart, by the boxes that a test gives for the text of a range. Other text is a
 * line of its own, from 0 to 100 px across and 40 to 60 px down.
 */
function layOut() {
  lines = {};
  globalThis.getComputedStyle = () => ({ lineHeight: '30px' });
  document.createRange = () => ({
    setStart(node, offset) { Object.assign(this, { node, offset }); },
    setEnd(node, offset) { this.text = node === this.node ? node.data.slice(this.offset, offset) : null; },
    getClientRects() { return (lines[this.text] ?? [[0, 100, 40]]).map(([left, right, top, height = 20]) => boxOf(left, right, top, height)); },
  });
}

function boxOf(left, right, top, height) {
  return { left, right, top, bottom: top + height, width: right - left, height };
}

function press(selector) {
  document.querySelector(selector).dispatchEvent(new Event('pointerdown', { bubbles: true }));
}

/** Clicks on an element at a point of the viewport. */
function click(selector, [clientX, clientY] = [30, 50], properties = {}) {
  const event = new Event('click', { bubbles: true, cancelable: true });
  document.querySelector(selector).dispatchEvent(Object.assign(event, { clientX, clientY, ...properties }));
}

test('a click on a word jumps to the start of its sentence, which may be the recording’s own', () => {
  press('h1');
  click('h1');
  expect(jumps).toEqual([0]);

  click('#indented');
  expect(jumps).toEqual([0, 6000]);
});

describe('in a paragraph that wraps', () => {
  // The first sentence stands on the first line, the second goes on in the second line, and the third ends that.
  beforeEach(() => {
    lines = {
      'One two.': [[0, 50, 100]],
      'Three four.': [[60, 200, 100], [0, 40, 130]],
      'Five.': [[50, 90, 130]],
    };
  });

  test.each([
    ['on the first sentence', [25, 110], 8000],
    ['on the first line of the second', [150, 110], 8400],
    ['on the second line of the second', [10, 140], 8400],
    ['five pixels above the letters', [25, 95], 8000],
    ['five pixels below the letters', [10, 155], 8400],
    ['between two lines, nearer to the upper', [25, 124], 8000],
    ['between two lines, nearer to the lower', [25, 127], 8400],
    ['halfway between two lines, which is on the one read first,', [25, 125], 8000],
  ])('a click %s jumps to its sentence', (_, point, startMs) => {
    click('#wrapped', point);

    expect(jumps).toEqual([startMs]);
  });

  test.each([
    ['right of a short last line', [91, 140]],
    ['between two sentences', [55, 110]],
    ['above the first line', [25, 94]],
    ['below the last line', [10, 156]],
  ])('a click %s does nothing', (_, point) => {
    click('#wrapped', point);

    expect(jumps).toEqual([]);
  });

  test('lines reach half the space between them, however much that is, and five pixels at least', () => {
    globalThis.getComputedStyle = () => ({ lineHeight: '43px' });
    click('#wrapped', [25, 88]);
    click('#wrapped', [25, 87]);
    expect(jumps).toEqual([8000]);

    globalThis.getComputedStyle = () => ({ lineHeight: 'normal' });
    click('#wrapped', [25, 95]);
    click('#wrapped', [25, 94]);
    expect(jumps).toEqual([8000, 8000]);
  });

  test('a fragment without a size is not clicked', () => {
    lines = { 'One two.': [[0, 50, 100, 0]], 'Three four.': [], 'Five.': [] };
    click('#wrapped', [25, 100]);

    expect(jumps).toEqual([]);
  });
});

test('a click on a link in a spoken block does not jump', () => {
  click('a');

  expect(jumps).toHaveLength(0);
});

test('a click on a skipped part of a spoken block does not jump, and one beside it does', () => {
  click('li span');
  click('li b');
  expect(jumps).toHaveLength(0);

  click('li');
  expect(jumps).toEqual([7000]);
});

test('a click outside the spoken blocks, also between two of them, does not jump', () => {
  click('pre');
  click('article');

  expect(jumps).toHaveLength(0);
});

test('a click on a word of a block that has no times does not jump', () => {
  click('#changed');

  expect(jumps).toHaveLength(0);
});

test('before the narration is opened a click does not jump', () => {
  isOpen = false;
  click('h1');

  expect(jumps).toHaveLength(0);
});

test('a click that ends a selection of text does not jump', () => {
  press('h1');
  selected = true;
  click('h1');

  expect(jumps).toHaveLength(0);
});

test('a click that takes a selection away does not jump, and the next click does', () => {
  selected = true;
  press('h1');
  selected = false;
  click('h1');
  expect(jumps).toHaveLength(0);

  press('h1');
  click('h1');
  expect(jumps).toEqual([0]);
});

test.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])('a click with the %s does not jump', (key) => {
  click('h1', undefined, { [key]: true });

  expect(jumps).toHaveLength(0);
});

test('a click that something else has already handled does not jump', () => {
  document.querySelector('h1').addEventListener('click', (event) => event.preventDefault());
  click('h1');

  expect(jumps).toHaveLength(0);
});

test.each([
  ['a skipped figure', '#label', 6000],
  ['the figure itself', '#figure', 6000],
  ['code', '#part', 7000],
])('a click on the subject of an explainer, %s, jumps to the start of the explainer', (_, selector, startMs) => {
  listenOnExplainedPage();
  press(selector);
  click(selector);

  expect(jumps).toEqual([startMs]);
});

test('a click on a subject keeps the rules of every other: open, plain, on no control, and with no text selected', () => {
  listenOnExplainedPage();

  click('#code', undefined, { metaKey: true });
  click('#button');
  isOpen = false;
  click('#code');
  isOpen = true;
  selected = true;
  click('#code');
  selected = false;

  expect(jumps).toEqual([]);
});

test('the page says while the pointer is over a subject that a click would start its explainer', () => {
  listenOnExplainedPage();
  const over = (selector, type = 'pointerover') => {
    document.querySelector(selector).dispatchEvent(new Event(type, { bubbles: true }));
    return document.documentElement.hasAttribute('data-narration-over-subject');
  };

  expect([over('#part'), over('article'), over('#label')]).toEqual([true, false, true]);
  expect(over('article', 'pointerleave')).toBe(false);

  isOpen = false;
  expect(over('#part')).toBe(false);
});

test('a subject whose explainer does not match the timing is as if it had none', () => {
  listenOnExplainedPage((html) => html.replace('The code.', 'This code.'));
  click('#part');

  expect(jumps).toEqual([]);
});

function listenOnExplainedPage(change = (html) => html) {
  const html = change(`<html><body><article>
    <figure id="figure" data-narration="skip"><svg><text id="label">x</text></svg><button id="button">Press</button></figure>
    <aside hidden data-narration="explainer" data-for="figure" data-title="T"><p>The figure.</p></aside>
    <pre id="code"><span id="part">x</span></pre>
    <aside hidden data-narration="explainer" data-for="code" data-title="T"><p>The code.</p></aside></article></body></html>`);
  const blocks = [{ text: 'The figure.', words: [[6000, 6400], [6400, 6800]] }, { text: 'The code.', words: [[7000, 7400], [7400, 7800]] }];

  globalThis.document = parseHTML(html).document;
  document.getSelection = () => ({ isCollapsed: !selected });
  layOut();

  const article = document.querySelector('article');
  const sections = readSections(article);
  const timeline = new Timeline(sections, { sound: 'narration.mp3', duration_ms: 8000, sections: [{ name: 'opening', blocks }] });
  listenForJumps(article, { sections, timeline, canJump: () => isOpen, onJump: (ms) => jumps.push(ms) });
}
