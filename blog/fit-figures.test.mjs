import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { parseHTML } from 'linkedom';

const SCRIPT = await readFile(new URL('./fit-figures.js', import.meta.url), 'utf8');

let observers; // of the figures' sizes
let paints;

beforeEach(() => {
  observers = [];
  paints = new Map();
});

function paint() {
  const callbacks = [...paints.values()];
  paints.clear();
  for (const fn of callbacks) fn();
}

class ResizeObserver {
  figures = new Map(); // each with the box that is watched

  constructor(callback) {
    this.callback = callback;
    observers.push(this);
  }

  observe(figure, { box } = {}) {
    assert.ok(figure, 'an observer refuses to observe nothing');
    this.figures.set(figure, box);
  }

  disconnect() {
    this.figures.clear();
  }
}

function openPost(...pagesInFrames) {
  const { document } = parseHTML(`<article>${'<iframe data-fit-figure></iframe>'.repeat(pagesInFrames.length)}</article>`);
  const frames = [...document.querySelectorAll('iframe')];

  frames.forEach((frame, index) => { frame.contentDocument = pagesInFrames[index]; });
  runInNewContext(SCRIPT, {
    document, ResizeObserver,
    requestAnimationFrame(fn) {
      const id = Symbol();
      paints.set(id, fn);
      return id;
    },
    cancelAnimationFrame(id) { paints.delete(id); },
  });

  return { frames, load: (frame) => frame.dispatchEvent(new document.defaultView.Event('load')) };
}

function pageWithFigure() {
  return parseHTML('<body><main></main></body>').document;
}

const watchersOf = (page) => observers.filter(({ figures }) => figures.has(page.querySelector('main')));

function resize(page, height) {
  const figure = page.querySelector('main');

  figure.getBoundingClientRect = () => ({ height });
  for (const { callback } of watchersOf(page)) callback([{ target: figure }]);
}

test('each frame follows its own figure, as it grows and as it shrinks again', () => {
  const pages = [pageWithFigure(), pageWithFigure()];
  const { frames } = openPost(...pages);

  resize(pages[0], 281.2);
  resize(pages[1], 700);
  assert.equal(frames[0].style.height ?? '', '');
  paint();
  assert.deepEqual(frames.map(({ style }) => style.height), ['282px', '700px']);

  resize(pages[0], 542);
  resize(pages[0], 281);
  assert.equal(paints.size, 1);
  paint();
  assert.deepEqual(frames.map(({ style }) => style.height), ['281px', '700px']);
});

test('a queued resize from the previous document cannot resize a new figure', () => {
  const page = pageWithFigure();
  const { frames: [frame], load } = openPost(page);
  resize(page, 450);
  frame.contentDocument = pageWithFigure();
  load(frame);
  assert.equal(paints.size, 0);
  resize(frame.contentDocument, 320);
  paint();
  assert.equal(frame.style.height, '320px');
});

test('a figure is watched with its border and padding, which its height includes', () => {
  const page = pageWithFigure();
  openPost(page);

  assert.equal(watchersOf(page)[0].figures.get(page.querySelector('main')), 'border-box');
});

for (const [when, firstPage] of [['was there at once', pageWithFigure()], ['had yet to load', parseHTML('<body></body>').document]]) {
  test(`a frame whose figure ${when} follows the figure of each page that it loads, and no other`, () => {
    const { frames: [frame], load } = openPost(firstPage);
    const pages = [firstPage];

    for (const height of [300, 400]) {
      pages.push(pageWithFigure());
      frame.contentDocument = pages.at(-1);
      load(frame);
      resize(pages.at(-1), height);
      paint();
      assert.equal(frame.style.height, `${height}px`);
    }

    assert.deepEqual(pages.map((page) => watchersOf(page).length), [0, 0, 1]);
  });
}

test('a figure that is already there when its frame tells of the load is watched once', () => {
  const page = pageWithFigure();
  const { frames, load } = openPost(page);
  load(frames[0]);

  assert.equal(watchersOf(page).length, 1);
});

test('a frame keeps the height of the style sheet when its figure is not drawn or out of reach', () => {
  const page = pageWithFigure();
  const { frames, load } = openPost(page, null);

  resize(page, 0);
  load(frames[1]);
  paint();
  assert.deepEqual(frames.map(({ style }) => style.height ?? ''), ['', '']);
});

test('a frame that does not ask for it is left alone', () => {
  const { document } = parseHTML('<iframe></iframe>');
  document.querySelector('iframe').contentDocument = pageWithFigure();
  runInNewContext(SCRIPT, { document, ResizeObserver });

  assert.deepEqual(observers, []);
});

test('every post with a figure in a frame has the frame fitted, by a script of that page', async () => {
  const entries = await readdir(new URL('.', import.meta.url), { withFileTypes: true });
  const posts = entries.filter((entry) => entry.isDirectory() && entry.name !== 'narrator').map(({ name }) => name);
  const fitted = [];

  for (const post of posts) {
    const { document } = parseHTML(await readFile(new URL(`./${post}/index.html`, import.meta.url), 'utf8'));
    const frames = [...document.querySelectorAll('iframe')];
    if (frames.length === 0) continue;

    assert.ok(frames.every((frame) => frame.hasAttribute('data-fit-figure')), post);
    assert.equal(document.querySelectorAll('script[type="module"][src="/blog/fit-figures.js"]').length, 1, post);
    fitted.push(post);
  }

  assert.ok(fitted.length > 0);
});
