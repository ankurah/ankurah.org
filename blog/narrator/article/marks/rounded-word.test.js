import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

import { addFragment, RoundedWord } from './rounded-word.js';
import { readSections } from '../../spoken.js';

const PLAIN = {
  transform: 'none', translate: 'none', rotate: 'none', scale: 'none', position: 'static', clipPath: 'none',
  overflowX: 'visible', overflowY: 'visible', contain: 'none', contentVisibility: 'visible', maskImage: 'none', opacity: '1', filter: 'none', mixBlendMode: 'normal',
  backgroundImage: 'none', backgroundColor: 'rgba(0, 0, 0, 0)',
};

let preference;
let styles; // of elements by their name, where they are not plain
let fragments; // the boxes [left, right, top, bottom] of each stretch of text
let canBlend;
let changes;
let rounded;

beforeEach(() => {
  globalThis.document = parseHTML('<html><body><article><p>Plain (<code>inline</code>), done.</p></article></body></html>').document;
  document.createRange = () => ({
    setStart(node, offset) { Object.assign(this, { node, offset, commonAncestorContainer: node.parentElement }); },

    setEnd(node, offset) {
      if (node === this.node) this.text = node.data.slice(this.offset, offset);
      else this.commonAncestorContainer = document.querySelector('p');
    },

    getClientRects() { return fragments[this.text].map(([left, right, top, bottom]) => ({ left, right, top, bottom })); },
  });

  styles = {};
  globalThis.getComputedStyle = ({ localName }) => ({ ...PLAIN, ...styles[localName] });

  preference = Object.assign(new EventTarget(), { matches: false });
  globalThis.window = {
    matchMedia(query) {
      expect(query).toBe('(forced-colors: active), (prefers-contrast: more)');
      return preference;
    },
  };

  canBlend = true;
  globalThis.CSS = { highlights: new Map(), supports: (...declaration) => canBlend && declaration.join(': ') === 'mix-blend-mode: multiply' };

  fragments = { Plain: [[10.25, 50.5, 200, 219]], '(': [[60, 66, 200, 219]], inline: [[70, 110, 201, 218]], '),': [[114, 122, 200, 219]] };
  changes = 0;
  rounded = new RoundedWord(() => { changes += 1; });
  rounded.element.getBoundingClientRect = () => ({ left: -5, top: -1000 }); // the page has scrolled down by 1000 px
});

afterEach(() => {
  for (const name of ['document', 'window', 'getComputedStyle', 'CSS']) delete globalThis[name];
});

function wordNamed(text) {
  const [{ blocks: [{ words }] }] = readSections(document.querySelector('article'));

  return words.find((word) => word.text === text);
}

function drawn() {
  return [...rounded.element.children].map(({ style }) => [style.left, style.top, style.width, style.height]);
}

test('a word is drawn at its place on the page, in its exact size, and goes with the next', () => {
  expect(rounded.draw(wordNamed('Plain'))).toBe(true);
  expect(drawn()).toEqual([['15.25px', '1200px', '40.25px', '19px']]);

  expect(rounded.draw(null)).toBe(false);
  expect(drawn()).toEqual([]);
});

test('a box has rounded corners, and fades out on all sides in its own colour', () => {
  rounded.draw(wordNamed('Plain'));
  const [{ className }] = rounded.element.children;
  const styleSheet = readFileSync(new URL('../../narrator.css', import.meta.url), 'utf8');
  const [, rule] = styleSheet.split(`\n.${className} {`);
  const declarations = rule.slice(0, rule.indexOf('}'));
  const [, colour] = /background: (.+);/.exec(declarations);

  expect(declarations).toMatch(/border-radius: [1-9]\d*px;/);
  expect(declarations).toMatch(/box-shadow: 0 0 [1-9]\d*px /);
  expect(declarations).toContain(`px ${colour};`);
});

test('its boxes are kept from screen readers', () => {
  expect(rounded.element.getAttribute('aria-hidden')).toBe('true');
});

test('a word partly in inline code is measured by its letters, piece by piece, without the padding of the code', () => {
  expect(rounded.draw(wordNamed('(inline),'))).toBe(true);
  expect(drawn().map(([left, , width]) => [left, width])).toEqual([['65px', '6px'], ['75px', '40px'], ['119px', '8px']]);
});

test('the surfaces under a word in several pieces are each looked at once', () => {
  const looked = [];
  const { getComputedStyle } = globalThis;
  globalThis.getComputedStyle = (element) => {
    looked.push(element.localName);
    return getComputedStyle(element);
  };
  rounded.draw(wordNamed('(inline),'));

  expect(looked).toEqual(['p', 'article', 'body', 'html', 'code']);
});

test('a word that wraps has a box on each line, and fragments without a size have none', () => {
  fragments.Plain = [[300, 330, 200, 219], [0, 0, 230, 249], [10, 40, 230, 249], [10, 40, 260, 260]];
  rounded.draw(wordNamed('Plain'));

  expect(drawn().map(([left, top]) => [left, top])).toEqual([['305px', '1200px'], ['15px', '1230px']]);
});

describe('fragments', () => {
  const box = (left, right, top, bottom) => ({ left, right, top, bottom });
  const merged = (...fragmentsInOrder) => {
    const boxes = [];
    fragmentsInOrder.forEach((fragment) => addFragment(boxes, fragment));
    return boxes;
  };

  test('that touch, or lie within a pixel, are one box around both', () => {
    expect(merged(box(10, 20, 100, 119), box(21, 40, 102, 121))).toEqual([box(10, 40, 100, 121)]);
    expect(merged(box(10, 20, 100, 119), box(21.5, 40, 100, 119))).toHaveLength(2);
  });

  test('that share half the height of the lower one are on one line, and others are not', () => {
    expect(merged(box(10, 20, 100, 120), box(20, 40, 115, 125))).toEqual([box(10, 40, 100, 125)]);
    expect(merged(box(10, 20, 100, 120), box(20, 40, 116, 126))).toHaveLength(2);
  });

  test('are joined by a later one that fills the gap between them', () => {
    expect(merged(box(10, 20, 100, 119), box(30, 40, 100, 119), box(20, 30, 100, 119))).toEqual([box(10, 40, 100, 119)]);
  });
});

describe('nothing is drawn, so that the browser’s own mark serves,', () => {
  test.each([
    ['without the highlight API', () => { globalThis.CSS = { supports: () => true }; }],
    ['where colours cannot be multiplied', () => { canBlend = false; }],
    ['with forced colours or more contrast', () => { preference.matches = true; }],
    ['for a word without a measure', () => { fragments.Plain = []; }],
    ['on a dark surface', () => { styles.p = { backgroundColor: 'rgb(16, 30, 56)' }; }],
    ['on a surface that is half there', () => { styles.p = { backgroundColor: 'rgba(255, 255, 255, 0.5)' }; }],
    ['on a colour of another kind', () => { styles.article = { backgroundColor: 'oklch(0.9 0 0)' }; }],
    ['on a page that is dark itself', () => { styles.html = { backgroundColor: 'rgb(16, 30, 56)' }; }],
    ['on a page that is transformed as a whole', () => { styles.html = { transform: 'matrix(1, 0, 0, 1, 0, 0)' }; }],
    ['on an image', () => { styles.article = { backgroundImage: 'linear-gradient(red, blue)' }; }],
    ['in an element that is transformed', () => { styles.article = { transform: 'matrix(1, 0, 0, 1, 0, 0)' }; }],
    ['in an element that is turned', () => { styles.article = { rotate: '3deg' }; }],
    ['in an element that scrolls', () => { styles.p = { overflowX: 'auto' }; }],
    ['in an element that is clipped', () => { styles.p = { overflowY: 'hidden' }; }],
    ['in an element that is clipped to a shape', () => { styles.p = { clipPath: 'circle(50%)' }; }],
    ...['paint', 'layout paint', 'strict', 'content'].map((contain) => [
      `in an element that contains what it paints, as ${contain}`, () => { styles.p = { contain }; },
    ]),
    ['in an element that is painted only near the viewport', () => { styles.p = { contentVisibility: 'auto' }; }],
    ['in an element behind a mask', () => { styles.p = { maskImage: 'linear-gradient(black, transparent)' }; }],
    ['in an element that stays where it is in the viewport', () => { styles.article = { position: 'fixed' }; }],
    ['in an element that does not scroll with the page', () => { styles.p = { position: 'sticky' }; }],
    ['in an element that is faded', () => { styles.p = { opacity: '0.8' }; }],
    ['in an element that is filtered', () => { styles.p = { filter: 'invert(1)' }; }],
    ['in an element with a blending of its own', () => { styles.p = { mixBlendMode: 'screen' }; }],
  ])('%s', (_, change) => {
    rounded.draw(wordNamed('Plain'));
    expect(drawn()).toHaveLength(1);

    change();
    expect(rounded.draw(wordNamed('Plain'))).toBe(false);
    expect(drawn()).toEqual([]);
  });

  test('when only a part of the word stands on such a surface', () => {
    styles.code = { backgroundColor: 'rgb(16, 30, 56)' };

    expect(rounded.draw(wordNamed('(inline),'))).toBe(false);
  });
});

test('inline code on a pale ground is drawn on, and so is a page that hides what overflows it, and an element that contains only its layout', () => {
  styles = {
    code: { backgroundColor: 'rgb(237, 243, 250)' },
    p: { contain: 'layout style' },
    body: { backgroundColor: 'rgb(255, 255, 255)', overflowX: 'hidden' },
    html: { overflowY: 'scroll' },
  };

  expect(rounded.draw(wordNamed('(inline),'))).toBe(true);
});

test('code in a block of its own is not drawn on, whatever its ground', () => {
  const word = wordNamed('Plain');
  const pre = document.createElement('pre');
  document.querySelector('p').replaceWith(pre);
  pre.append(word.start.node);

  expect(rounded.draw(word)).toBe(false);
});

test('a visitor’s other wish for contrast is told at once', () => {
  preference.dispatchEvent(new Event('change'));

  expect(changes).toBe(1);
});
