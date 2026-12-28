import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { Event as DomEvent, parseHTML } from 'linkedom';

const PAGE = `<html><body>
  <article>
    <figure data-narration="player"><audio controls data-timing="narration.json"></audio></figure>
    <h2>One two</h2>
    <p id="prose">Three four.</p>
    <pre id="code"><span id="part">x</span></pre>
    <aside hidden data-narration="explainer" data-for="code" data-title="Explaining the code"><p data-point="part">Look here.</p></aside>
    <iframe id="demo"></iframe>
    <aside hidden data-narration="explainer" data-for="demo" data-title="Explaining the demo">
      <p data-state="one" data-point="node-a">State one.</p><p data-state="two">State two.</p>
    </aside>
    <h3>Five six</h3>
  </article></body></html>`;

const TIMING = {
  sound: 'narration.0123.mp3',
  duration_ms: 20000,
  sections: [{
    name: 'one-two',
    blocks: [
      { text: 'One two', words: [[0, 1000], [1000, 2000]] },
      { text: 'Three four.', words: [[4000, 5000], [5000, 6000]] },
      { text: 'Look here.', words: [[7000, 7500], [7500, 8000]] },
      { text: 'State one.', words: [[10000, 11000], [11000, 12000]] },
      { text: 'State two.', words: [[12000, 13000], [13000, 14000]] },
      { text: 'Five six', words: [[15000, 16000], [16000, 17000]] },
    ],
  }],
};

const BAR_HEIGHT = 100;
const BAR_TOP = 300; // of the bar's own place on the page
const FRAME_MS = 10;

// What the demo says.
const READY = { narration: 'ready', states: ['one', 'two'], points: ['node-a'] };
const PLOT = { top: 100, bottom: 500, left: 0, right: 100 };

const GLOBALS = ['getComputedStyle', 'ResizeObserver', 'document', 'window', 'fetch', 'CSS', 'Highlight', 'requestAnimationFrame', 'cancelAnimationFrame'];

let audio;
let page;
let wordTops;
let barHeight;
let toDemo;
let resized; // what is told of each element that gets another size
let originalFetch;
let loads = 0;

/** A window that draws a frame when a test says so, and tells of its scrolls a frame later, as a browser does. */
class DrawnPage extends EventTarget {
  scrollY = 0;
  innerHeight = 1100;
  now = 0;
  frames = new Map();
  passed = []; // every position it was drawn at
  #toldY = 0;

  matchMedia() {
    return Object.assign(new EventTarget(), { matches: false });
  }

  scrollTo({ top }) {
    this.scrollY = Math.max(top, 0);
  }

  requestFrame(callback) {
    this.now += 0.001;
    this.frames.set(this.now, callback);
    return this.now;
  }

  drawFrame() {
    this.now += FRAME_MS;

    if (this.scrollY !== this.#toldY) {
      this.#toldY = this.scrollY;
      this.dispatchEvent(new Event('scroll'));
    }

    const callbacks = [...this.frames.values()];
    this.frames.clear();
    callbacks.forEach((callback) => callback(this.now));
    this.passed.push(this.scrollY);
  }
}

function run(ms) {
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    jest.advanceTimersByTime(FRAME_MS);
    page.drawFrame();
  }
}

function visitorScrollsTo(top) {
  page.scrollY = top;
  run(300);
}

/** An audio element that has loaded, or has not yet, and does at once what it is asked to. */
function makePlayable(element) {
  Object.assign(element, {
    paused: true,
    ended: false,
    error: null,
    readyState: 4,
    played: { length: 0 },
    playbackRate: 1,

    async play() {
      this.paused = false;
      this.send('play');

      if (this.readyState < 3) this.send('waiting');
    },

    pause() {
      if (this.paused) return;

      this.paused = true;
      this.send('pause');
    },

    send(type) {
      this.dispatchEvent(new DomEvent(type));
    },
  });

  let seconds = 0;
  Object.defineProperty(element, 'currentTime', {
    get: () => seconds,
    set(position) {
      seconds = position;
      this.ended = false;
    },
  });

  return element;
}

/** Ranges that know their text and their place on the page, for words that lie in one text node. */
function layOut() {
  document.createRange = () => ({
    setStart(node, offset) { Object.assign(this, { node, offset }); },
    setEnd(node, offset) { this.text = node.data.slice(this.offset, offset); },
    selectNodeContents(element) { this.text = element.textContent; },
    getClientRects() { return [{ ...this.getBoundingClientRect(), left: 0, right: 100, width: 100, height: 20 }]; },

    getBoundingClientRect() {
      const top = wordTops[this.text] - page.scrollY;
      return { top, bottom: top + 20 };
    },
  });
  document.getSelection = () => ({ isCollapsed: true });

  for (const [id, pageTop, height] of [['code', 700, 100], ['demo', 900, 700]]) {
    document.getElementById(id).getBoundingClientRect = () => {
      const top = pageTop - page.scrollY;
      return { top, bottom: top + height, height, left: 0, right: 100 };
    };
  }
}

/** Stands in for the page in the demo's frame. */
function embedDemo() {
  toDemo = [];
  const frame = document.getElementById('demo');
  Object.assign(frame, { clientLeft: 0, clientTop: 0 });
  Object.defineProperty(frame, 'contentWindow', { value: { postMessage: (message) => toDemo.push(message) } });
}

function answerAsDemo(data) {
  page.dispatchEvent(Object.assign(new Event('message'), { source: document.getElementById('demo').contentWindow, data }));
}

/** What the demo was told since the last time this was asked, as in "show one node-a". */
function told() {
  return toDemo.splice(0).map((message) => Object.values(message).map(String).join(' '));
}

async function loadNarrator() {
  loads += 1;
  await import(`./narrator.js?load=${loads}`); // each address is a module of its own, and runs anew

  const element = bar();
  Object.defineProperty(element, 'offsetHeight', { get: () => barHeight });
  element.getBoundingClientRect = () => {
    const placeTop = BAR_TOP - page.scrollY;
    const top = element.hasAttribute('data-open') ? Math.max(placeTop, 0) : placeTop;
    return { top, bottom: top + barHeight };
  };
}

function bar() {
  return document.querySelector('.narration-bar');
}

/** What the bar says of an explainer: its title or the hand-over, as a screen reader is told; null outside every one. */
function explained() {
  return bar().querySelector('.narration-skip').hidden ? null : bar().querySelector('.narration-announcement').textContent;
}

function caption() {
  const element = document.querySelector('.narration-caption');

  return element.hidden ? null : element.textContent;
}

function press(name) {
  bar().querySelector(`.narration-${name}`).click();
}

/** Clicks on the words of a block, which lie on one line. */
function clickWords(selector) {
  const element = document.querySelector(selector);
  const clientY = wordTops[element.textContent] - page.scrollY + 10;
  element.dispatchEvent(Object.assign(new DomEvent('click', { bubbles: true }), { clientX: 50, clientY }));
}

function playOnTo(seconds) {
  audio.currentTime = seconds;
  audio.send('seeked');
}

function marked() {
  return Object.fromEntries([...CSS.highlights].map(([name, { range }]) => [name.replace('narration-', ''), range.text]));
}

function offersShowSentence() {
  return bar().querySelector('.narration-show-current').style.visibility !== 'hidden';
}

beforeEach(async () => {
  jest.useFakeTimers();
  originalFetch = globalThis.fetch;

  const { document, HTMLElement } = parseHTML(PAGE);
  Object.defineProperty(document, 'baseURI', { value: 'https://site.test/blog/post/' });
  Object.defineProperty(document.documentElement, 'scrollHeight', { value: 5000 });
  Object.defineProperty(document, 'fonts', { value: new EventTarget() });

  // linkedom's select cannot be set, and it has no keyboard focus.
  Object.defineProperty(Object.getPrototypeOf(document.createElement('select')), 'value', { value: '', writable: true, configurable: true });
  let focused = null;
  Object.defineProperty(document, 'activeElement', { get: () => focused });
  HTMLElement.prototype.focus = function () { focused = this; };

  page = new DrawnPage();
  Object.assign(globalThis, {
    document,
    window: page,
    fetch: async (url) => ({ ok: String(url) === 'https://site.test/blog/post/narration.json', json: async () => TIMING }),
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(element) { resized.set(element, this.callback); }
    },
    CSS: { highlights: new Map(), supports: () => false },
    Highlight: class { constructor(range) { this.range = range; } },
    requestAnimationFrame: (callback) => page.requestFrame(callback),
    cancelAnimationFrame: (id) => page.frames.delete(id),
    getComputedStyle: () => ({ lineHeight: '30px' }),
  });

  wordTops = { 'One two': 500, One: 500, two: 500, 'Three four.': 600, Three: 600, 'four.': 600, Five: 1700, six: 1700, 'Five six': 1700 };
  barHeight = BAR_HEIGHT;
  resized = new Map();
  layOut();
  embedDemo();
  audio = makePlayable(document.querySelector('audio'));
  await loadNarrator();
});

afterEach(() => {
  jest.useRealTimers();

  for (const name of GLOBALS) delete globalThis[name];
  globalThis.fetch = originalFetch;
});

test('captions are offered on a post that has an explainer, and not on one that has none', async () => {
  const captionsButton = () => bar().querySelector('.narration-captions');
  expect(captionsButton()).not.toBeNull();

  bar().remove();
  for (const explainer of document.querySelectorAll('aside')) explainer.remove();
  await loadNarrator();

  expect(captionsButton()).toBeNull();
});

// In these fixtures each sentence has room for the full 300 ms of quiet audio before its cue.
describe('a click on a sentence', () => {
  test('does nothing before the narration is opened', () => {
    clickWords('#prose');

    expect([audio.paused, audio.currentTime]).toEqual([true, 0]);
  });

  test('moves a voice that is speaking to its start, and it goes on there, with the page', () => {
    wordTops = { ...wordTops, 'Three four.': 900, Three: 900 };
    press('play');
    playOnTo(8);
    run(1000);
    clickWords('#prose');
    run(1000);
    expect(page.scrollY).toBe(600);

    expect([audio.paused, audio.currentTime]).toEqual([false, 3.7]);
    expect(marked()).toEqual({ sentence: 'Three four.' });
    playOnTo(4);
    expect(marked()).toEqual({ sentence: 'Three four.', word: 'Three' });
  });

  test('cues a silent voice there: the marks move, the page stays, and Play goes on from it', () => {
    press('play');
    run(1000);
    press('play');
    wordTops = { ...wordTops, 'Three four.': 900, Three: 900 };
    clickWords('#prose');
    run(1000);
    expect([audio.paused, audio.currentTime, page.scrollY]).toEqual([true, 3.7, 0]);
    expect(marked()).toEqual({ sentence: 'Three four.', word: 'Three' });

    press('play');
    run(1000);
    expect([audio.paused, audio.currentTime, page.scrollY]).toEqual([false, 3.7, 600]);
  });

  test('while the sound is waited for is where the voice will begin', () => {
    audio.readyState = 0;
    press('play');
    clickWords('#prose');

    // The browser drops what it was told before it knew the sound.
    audio.currentTime = 0;
    audio.readyState = 1;
    audio.send('loadedmetadata');

    expect([audio.paused, audio.currentTime]).toEqual([false, 3.7]);
  });

  test('after the end cues it: the page stays where it is until Play', () => {
    wordTops = { ...wordTops, 'Three four.': 900, Three: 900 };
    press('play');
    playOnTo(8);
    Object.assign(audio, { paused: true, ended: true });
    audio.send('pause');
    audio.send('ended');

    clickWords('#prose');
    expect([audio.paused, audio.ended, audio.currentTime]).toEqual([true, false, 3.7]);
    expect(marked().word).toBe('Three');

    run(1000);
    expect(page.scrollY).toBe(0);

    press('play');
    run(1000);
    expect([audio.currentTime, page.scrollY]).toEqual([3.7, 600]);
  });

  test('ends straying', () => {
    press('play');
    visitorScrollsTo(3000);
    expect(offersShowSentence()).toBe(true);

    clickWords('h2');
    expect(offersShowSentence()).toBe(false);
  });
});

test('a printed cue follows the diagram instead of marking the words and clears on exit', () => {
  const prose = document.getElementById('prose');
  const diagram = document.createElement('span');
  diagram.setAttribute('data-narration-diagram', '');
  diagram.getBoundingClientRect = () => ({ top: 400 - page.scrollY, bottom: 600 - page.scrollY });
  prose.prepend(diagram);
  prose.setAttribute('data-narration-card', '');
  prose.setAttribute('data-narration-cue', 'member title');
  wordTops.Three = 2000;
  press('play');
  playOnTo(4);
  run(500);
  expect(marked()).toEqual({});
  expect(diagram.getAttribute('data-cue')).toBe('member title');
  expect(page.scrollY).toBe(0);
  playOnTo(7);
  expect(diagram.hasAttribute('data-cue')).toBe(false);
  expect(marked()).toEqual({ point: 'x' });
});

describe('the marks', () => {
  beforeEach(() => {
    press('play');
    playOnTo(5);
    expect(marked()).toEqual({ sentence: 'Three four.', word: 'four.' });
  });

  test('are gone once the narration is closed, and do not come back when it is moved', () => {
    press('close');
    expect(marked()).toEqual({});

    audio.send('seeked');
    expect(marked()).toEqual({});
  });

  test('are gone at the end', () => {
    Object.assign(audio, { paused: true, ended: true });
    audio.send('pause');
    audio.send('ended');

    expect(marked()).toEqual({});
  });
});

test('the page never scrolls back when the bar comes to stick to the top on the way', () => {
  wordTops = { One: 900, two: 900, Three: 1000, 'four.': 1000 };
  press('play');
  run(1000);
  playOnTo(4);
  run(1000);

  // The band's top is a fifth of the way down the 1000 px below the bar, which at first stands in its own place.
  expect(page.scrollY).toBe(600);
  expect(page.passed).toEqual(page.passed.toSorted((a, b) => a - b));
});

test('a bar that gets another height while the page scrolls leaves the word in the band below it', () => {
  wordTops.One = 2000;
  press('play');
  run(400);
  expect(page.scrollY).toBeGreaterThan(0);

  barHeight = 300;
  page.dispatchEvent(new Event('resize'));
  run(2000);

  // A fifth of the way down the 800 px below the bar.
  expect(wordTops.One - page.scrollY).toBe(300 + 160);
});

test('closing stops a scroll on its way, and closed with auto-scroll off the bar does not promise to scroll', () => {
  wordTops.One = 2000;
  press('play');
  run(400);
  press('close');
  const { scrollY } = page;
  run(1000);
  expect([scrollY > 0, page.scrollY]).toEqual([true, scrollY]);
  expect(bar().querySelector('.narration-hint').textContent).toStartWith('The page scrolls as you listen.');

  press('play');
  bar().querySelector('[role="switch"]').click();
  press('close');
  expect(bar().querySelector('.narration-hint').textContent).toStartWith('Auto-scroll is off.');
});

describe('the slider', () => {
  function slide(type, value) {
    const slider = bar().querySelector('input');
    if (value) slider.value = value;
    slider.dispatchEvent(new DomEvent(type));
  }

  test('moves the marks and the demo while it is dragged, and the page once it is let go', () => {
    press('play');
    answerAsDemo(READY);
    told();
    run(100);
    slide('input', '12');
    run(500);
    slide('input', '15');
    run(500);
    expect([told(), marked().word, page.scrollY]).toEqual([['show two null', 'release true'], 'Five', 0]);

    // The way there is longer than what is read at once.
    slide('change');
    expect(page.scrollY).toBe(1400);
  });
});

test('a pause stops a scroll on its way, and Play goes on with it', () => {
  wordTops.One = 2000;
  press('play');
  run(400);
  press('play');
  const { scrollY } = page;
  run(1000);
  expect([scrollY > 0, page.scrollY]).toEqual([true, scrollY]);

  press('play');
  run(1500);
  expect(page.scrollY).toBe(1700);
});

test('a page laid out anew has the word drawn, and the caption placed, where they belong now', () => {
  CSS.supports = () => true;
  globalThis.getComputedStyle = () => ({
    lineHeight: '30px', position: 'static', overflowX: 'visible', overflowY: 'visible', clipPath: 'none', opacity: '1', filter: 'none',
    mixBlendMode: 'normal', backgroundImage: 'none', backgroundColor: 'rgb(255, 255, 255)',
  });
  const layOutAnew = () => resized.get(document.querySelector('article'))();
  const wordTop = () => document.querySelector('.narration-word-box').style.top;
  const captionElement = document.querySelector('.narration-caption');
  const captionTop = () => Number.parseFloat(captionElement.style.top || 0);
  captionElement.getBoundingClientRect = () => ({ top: captionTop(), left: 0, width: 0, height: 20 });

  press('play');
  expect(wordTop()).toBe('500px');
  wordTops.One = 520;
  layOutAnew();
  expect(wordTop()).toBe('520px');

  press('captions');
  playOnTo(7);
  const before = captionTop();
  document.getElementById('code').getBoundingClientRect = () => ({ top: 710, bottom: 810, left: 0, right: 100 });
  layOutAnew();
  expect(captionTop() - before).toBe(10);
});

test('a page laid out anew is followed, whether its window or its article has another size, or its letters another shape', () => {
  press('play');
  run(1000);
  wordTops.One = 1200;
  resized.get(document.querySelector('article'))();
  run(1500);
  expect(page.scrollY).toBe(900);

  wordTops.One = 2200;
  page.dispatchEvent(new Event('resize'));
  run(1500);
  expect(page.scrollY).toBe(1900);

  wordTops.One = 3200;
  document.fonts.dispatchEvent(new Event('loadingdone'));
  run(1500);
  expect(page.scrollY).toBe(2900);
});

test('closing by keyboard far below the bar’s place puts the focus on the text in view', () => {
  document.querySelector('h2').getBoundingClientRect = () => ({ top: -200, bottom: -100 });
  document.querySelector('#prose').getBoundingClientRect = () => ({ top: 50, bottom: 100 });
  press('play');
  visitorScrollsTo(1000);
  press('close'); // a click without a pointer, as from the keyboard

  expect(document.activeElement).toBe(document.querySelector('#prose'));
});

describe('an explainer', () => {
  test('a card uses its own cue and optional label, and clears them when the voice leaves', () => {
    const card = document.querySelector('#code');
    const prose = document.querySelector('#prose');
    card.setAttribute('data-narration-card', '');
    prose.setAttribute('data-narration-card', '');
    prose.setAttribute('aria-labelledby', 'row-label');
    const label = document.createElement('span');
    label.id = 'row-label';
    label.textContent = 'Row';
    label.getBoundingClientRect = () => ({ top: 540, bottom: 580 });
    prose.before(label);
    press('play');
    playOnTo(4);
    expect(prose.hasAttribute('data-narration-active')).toBe(true);
    expect(label.hasAttribute('data-narration-heading')).toBe(true);
    expect(marked().sentence).toBe('Three four.');
    playOnTo(7);
    expect(card.hasAttribute('data-narration-active')).toBe(true);
    expect(prose.hasAttribute('data-narration-active')).toBe(false);
    expect(document.querySelector('[data-narration-heading]')).toBeNull();
    playOnTo(15);
    expect(document.querySelector('[data-narration-active]')).toBeNull();
  });

  test('marks its heading and keeps the label in view even with captions off', () => {
    const heading = document.querySelector('h2');
    const label = document.querySelector('.narration-section-label');
    heading.getBoundingClientRect = () => ({ top: 540, bottom: 580 });
    press('play');
    playOnTo(7);
    expect(heading.hasAttribute('data-narration-heading')).toBe(true);
    expect(label.hidden).toBe(true);
    heading.getBoundingClientRect = () => ({ top: -100, bottom: -60 });
    page.dispatchEvent(new Event('scroll'));
    expect(label.hidden).toBe(false);
    expect(label.textContent).toBe(heading.textContent.trim());
    playOnTo(15);
    expect(heading.hasAttribute('data-narration-heading')).toBe(false);
    expect(label.hidden).toBe(true);
  });

  test('is told of in the bar and pointed at, without a mark on the article, and gives way to it at the next word there', () => {
    press('play');
    playOnTo(7);
    expect(explained()).toBe('Explaining the code');
    expect([marked(), caption()]).toEqual([{ point: 'x' }, null]);

    playOnTo(9.9);
    expect(marked()).toEqual({ point: 'x' });

    playOnTo(15);
    expect(explained()).toBeNull();
    expect(marked()).toEqual({ sentence: 'Five six', word: 'Five' });
  });

  test('of something in the band moves the page by nothing', () => {
    press('play');
    playOnTo(4);
    run(1000);
    playOnTo(7);
    run(1000);

    expect(new Set(page.passed)).toEqual(new Set([0]));
  });

  test('moves the page by as much as the part of the code that it points at needs', () => {
    wordTops.x = 1500;
    document.getElementById('code').getBoundingClientRect = () => ({ top: 700 - page.scrollY, bottom: 2200 - page.scrollY });
    press('play');
    playOnTo(7);
    run(1500);

    // Its last pixel is brought to seven tenths of the 1000 px below the bar.
    expect(wordTops.x + 20 - page.scrollY).toBe(100 + 700);
  });

  test('moves the page in the same way with captions as without', () => {
    const playThrough = () => {
      const captions = [];
      page.passed = [];
      audio.currentTime = 0;
      press('play');

      for (const seconds of [0, 7, 10, 12, 15]) {
        playOnTo(seconds);
        run(1200); // longer than a demo is waited for, and than any scroll
        captions.push(caption());
      }

      const { passed } = page;
      press('close');
      visitorScrollsTo(0);

      return { passed, captions };
    };

    const without = playThrough();
    expect(without.captions).toEqual([null, null, null, null, null]);

    press('captions');
    const { passed, captions } = playThrough();
    expect(captions).toEqual([null, 'Look here.', 'State one.', 'State two.', null]);
    expect(passed).toEqual(without.passed);
    expect(new Set(passed).size).toBeGreaterThan(10);
  });

  test('has a caption outside the article while captions are on, which moves nothing', () => {
    press('play');
    playOnTo(7);
    press('captions');
    expect(bar().querySelector('.narration-captions').getAttribute('aria-pressed')).toBe('true');
    expect(caption()).toBe('Look here.');
    expect(document.querySelector('article .narration-caption')).toBeNull();

    playOnTo(12);
    run(300);
    expect(caption()).toBe('State two.');

    playOnTo(15);
    expect(caption()).toBeNull();
    expect(page.passed.slice(0, 20)).toEqual(new Array(20).fill(0));
  });

  test('is gone to by a click on its subject, in which a silent voice stays silent; before the narration is opened nothing is', () => {
    const click = () => document.getElementById('part').dispatchEvent(new DomEvent('click', { bubbles: true }));
    click();
    expect(audio.currentTime).toBe(0);

    press('play');
    click();
    expect([audio.paused, audio.currentTime]).toEqual([false, 6.7]);

    playOnTo(1);
    press('play');
    click();
    expect([audio.paused, audio.currentTime]).toEqual([true, 6.7]);
  });

  test.each([['playing', false], ['paused', true]])('is skipped to the first word after it, and the narration stays %s', (_, paused) => {
    press('play');
    playOnTo(11);
    if (paused) press('play');
    press('skip');

    expect([audio.paused, audio.currentTime]).toEqual([paused, 14.7]);
    if (!paused) playOnTo(15);
    expect(marked().word).toBe('Five');
  });

  test('is left by Close, and by the end, as if it had not been', () => {
    const article = () => document.querySelector('article').cloneNode(true);
    const withoutBar = (copy) => { copy.querySelector('.narration-bar').remove(); return copy.outerHTML; };
    const before = withoutBar(article());

    press('play');
    playOnTo(7);
    press('close');
    expect([explained(), marked(), withoutBar(article())]).toEqual([null, {}, before]);

    press('play');
    playOnTo(7);
    Object.assign(audio, { paused: true, ended: true });
    audio.send('pause');
    audio.send('ended');
    expect([explained(), marked(), withoutBar(article())]).toEqual([null, {}, before]);
  });
});

describe('a demo', () => {
  function openNarrator() {
    press('play');
    answerAsDemo(READY);
    told();
  }

  function takeOver() {
    playOnTo(10);
    answerAsDemo({ narration: 'shown', state: 'one', point: 'node-a', label: 'at step 1', plot: PLOT, pointed: null });
    told();
    answerAsDemo({ narration: 'input' });
  }

  test('is told nothing until the narration is opened, and then to be quiet', () => {
    expect(told()).toEqual([]);

    press('play');
    expect(told()).toEqual(['quiet']);
  });

  test('is told to be quiet at once when the native player has already played', async () => {
    bar().remove();
    audio.played = { length: 1 };
    await import('./narrator.js?load=opened');

    expect(told()).toEqual(['quiet']);
  });

  test('is shown the state of the moment after a seek in either direction, also while paused, and given back outside', () => {
    openNarrator();
    press('play');

    for (const seconds of [12.5, 10.5, 11.5, 13, 5, 10, 16]) playOnTo(seconds);
    expect(told()).toEqual(['show two null', 'show one node-a', 'show two null', 'release true', 'show one node-a', 'release true']);
  });

  test.each([
    ['Close', () => press('close')],
    ['the end', () => {
      Object.assign(audio, { paused: true, ended: true });
      audio.send('pause');
      audio.send('ended');
    }],
  ])('is given back by %s', (_, end) => {
    openNarrator();
    playOnTo(10);
    end();

    expect(told()).toEqual(['show one node-a', 'release true']);
  });

  test('that never answers leaves the narration and the following as they are', () => {
    press('play');
    playOnTo(12);

    expect(told()).toEqual(['quiet']);
    expect(explained()).toBe('Explaining the demo');

    // The frame, which is taller than the band, is brought over all of it.
    run(1000);
    expect(page.scrollY).toBe(600);
  });

  test('starts its explainer when its drawing is clicked, but only while the narration is open', () => {
    answerAsDemo({ narration: 'explain' });
    expect(audio.paused).toBe(true);

    openNarrator();
    answerAsDemo({ narration: 'explain' });
    expect([audio.paused, audio.currentTime]).toEqual([false, 9.7]);
  });

  test('that the visitor uses pauses the narration, and is theirs', () => {
    openNarrator();
    takeOver();

    expect([audio.paused, told()]).toEqual([true, ['release false']]);
    expect(explained()).toBe('Narration paused. Resume at step 1');
    expect(marked()).toEqual({});
  });

  test('that the visitor uses during a pause is handed over at once', () => {
    openNarrator();
    playOnTo(10);
    press('play');
    answerAsDemo({ narration: 'input' });

    expect(explained()).toStartWith('Narration paused.');
    expect(marked()).toEqual({});
  });

  test.each([['Resume', 'resume'], ['Play', 'play']])('goes back to the narrated state with %s, and the voice goes on', (_, name) => {
    openNarrator();
    takeOver();
    told();
    press(name);

    expect([audio.paused, told()]).toEqual([false, ['show one node-a']]);
    expect(explained()).toBe('Explaining the demo');
  });

  test('goes back to the narrated state with a seek inside its explainer, even to the same moment, and stays paused', () => {
    openNarrator();
    takeOver();
    told();
    const slider = bar().querySelector('input');
    slider.value = '10';
    slider.dispatchEvent(new DomEvent('input'));

    expect([audio.paused, told(), explained()]).toEqual([true, ['show one node-a'], 'Explaining the demo']);
  });

  test('stays as the visitor has made it when they skip the rest of the explainer, which is not told of again', () => {
    openNarrator();
    takeOver();
    told();
    const announced = [];
    Object.defineProperty(bar().querySelector('.narration-announcement'), 'textContent', { set: (text) => announced.push(text) });
    press('skip');

    expect([told(), announced, marked().word]).toEqual([[], [''], 'Five']);
  });

  test('is followed where it says that it points at, from the visitor’s own place too once they resume', () => {
    openNarrator();
    playOnTo(10);
    const shown = { narration: 'shown', state: 'one', point: 'node-a', label: '', plot: PLOT, pointed: { top: 300, bottom: 340, left: 0, right: 40 } };
    run(200);
    expect(page.scrollY).toBe(0);

    // Its plot, which fits into the band, is brought there whole.
    answerAsDemo(shown);
    run(1000);
    expect(page.scrollY).toBe(600);

    answerAsDemo({ narration: 'input' });
    visitorScrollsTo(3000);
    expect(offersShowSentence()).toBe(false);

    press('resume');
    answerAsDemo(shown);
    expect(page.scrollY).toBe(700);
  });

  test('that the visitor uses after straying from it offers no way back but the one into the explainer', () => {
    openNarrator();
    playOnTo(10);
    answerAsDemo({ narration: 'shown', state: 'one', point: 'node-a', label: '', plot: PLOT, pointed: null });
    visitorScrollsTo(3000);
    expect(offersShowSentence()).toBe(true);

    answerAsDemo({ narration: 'input' });
    expect(offersShowSentence()).toBe(false);
  });

  test('that answers when it is no longer waited for does not move a page on which its explainer was cued', () => {
    openNarrator();
    press('play');
    answerAsDemo({ narration: 'explain' });
    press('captions');
    run(200);
    expect(caption()).toBeNull();

    // From now on its frame is looked at.
    run(100);
    expect([caption(), page.scrollY]).toEqual(['State one.', 0]);

    answerAsDemo({ narration: 'shown', state: 'one', point: 'node-a', label: 'at step 1', plot: PLOT, pointed: null });
    run(1000);
    expect([audio.currentTime, page.scrollY]).toEqual([9.7, 0]);

    answerAsDemo({ narration: 'input' });
    expect(explained()).toBe('Narration paused. Resume at step 1');
  });
});
