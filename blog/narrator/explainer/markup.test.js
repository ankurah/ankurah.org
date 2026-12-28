import { describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { MalformedExplainerError } from './markup.js';
import { NestedBlockError, readSections, UnknownNarrationValueError } from '../spoken.js';

const CARD = '<figure id="card" data-narration="skip"><b id="name">Entity</b><i id="rows">Rows</i></figure>';
const DEMO = '<iframe id="demo" src="/demo.html"></iframe>';

function sectionsOf(articleHtml, outsideHtml = '') {
  return readSections(parseHTML(`<main>${outsideHtml}<article>${articleHtml}</article></main>`).document.querySelector('article'));
}

function explainer(content, attributes = 'data-for="card" data-title="Explaining it"') {
  return `<aside hidden data-narration="explainer" ${attributes}>${content}</aside>`;
}

function onDemo(content) {
  return DEMO + explainer(content, 'data-for="demo" data-title="Explaining the demo"');
}

/** Each word with its point, as in "rows@list". */
function pointsOf({ words }) {
  return words.map(({ text, point }) => (point ? `${text}@${point}` : text)).join(' ');
}

describe('an explainer', () => {
  test('a nested subject must precede its explanation regardless of depth', () => {
    const diagram = `<dl><dt>Edits</dt><dd>${CARD}</dd></dl>`;
    const aside = explainer('<p>Two edits.</p>');
    expect(sectionsOf(diagram + aside)[0].blocks.at(-1).explainer.subject.id).toBe('card');
    expect(() => sectionsOf(aside + diagram)).toThrow('must stand before');
  });

  test('is spoken in document order, in the section it stands in, a block for each paragraph', () => {
    const html = `<h2 id="a">A</h2><p>Before.</p>${CARD}${explainer('<p>The name.</p> <!-- a note --> <p>The rows.</p>')}<p>After.</p><h2 id="b">B</h2>`;

    expect(sectionsOf(html).map(({ blocks }) => blocks.map(({ text }) => text))).toEqual([['A', 'Before.', 'The name.', 'The rows.', 'After.'], ['B']]);
  });

  test('is one object for all its paragraphs, with its subject and title, and is no part of the article’s own blocks', () => {
    const [{ blocks: [before, first, second] }] = sectionsOf(`<p>Before.</p>${CARD}${explainer('<p>One</p><p>Two</p>')}`);

    expect(before.explainer).toBeUndefined();
    expect(first.explainer).toBe(second.explainer);
    expect(first.explainer).toMatchObject({ title: 'Explaining it', operatesDemo: false });
    expect(first.explainer.subject.id).toBe('card');
  });

  test('points at its paragraph’s part, and in a span at the nearest span’s, up to the span’s last word', () => {
    const content = `<p data-point="rows">See the rows <span data-point="name">and the <span data-point="rows">rows'</span> name.</span> Again.</p><p>All of it.</p>`;
    const [{ blocks }] = sectionsOf(CARD + explainer(content));

    expect(blocks.map(pointsOf)).toEqual(["See@rows the@rows rows@rows and@name the@name rows'@rows name.@name Again.@rows", 'All of it.']);
  });

  test('may point at the whole of its subject', () => {
    expect(pointsOf(sectionsOf(CARD + explainer('<p data-point="card">All</p>'))[0].blocks[0])).toBe('All@card');
  });

  test('operates a demo by naming its state in every paragraph, with points that only the demo knows', () => {
    const [{ blocks }] = sectionsOf(onDemo('<p data-state="one" data-point="node-a">One</p><p data-state="one">Two</p>'));

    expect(blocks.map(({ state, explainer: { operatesDemo } }) => [state, operatesDemo])).toEqual([['one', true], ['one', true]]);
    expect(blocks.map(pointsOf)).toEqual(['One@node-a', 'Two']);
  });

  test('has no point from an element around it', () => {
    const html = `<div data-point="name">${CARD}${explainer('<p>All <span data-point="rows">rows</span></p>')}</div>`;

    expect(pointsOf(sectionsOf(html)[0].blocks[0])).toBe('All rows@rows');
  });

  test('may speak about a demo without operating it', () => {
    expect(sectionsOf(onDemo('<p>Try it.</p>'))[0].blocks[0].explainer.operatesDemo).toBe(false);
  });
});

describe('a malformed explainer is an error quoting the element:', () => {
  test.each([
    ['one that is not hidden', '<aside data-narration="explainer" data-for="card" data-title="T"><p>One</p></aside>', '<aside data-narration="explainer" data-for="card" data-title="T">: an explainer is an <aside hidden>'],
    ['one that is no aside', '<div hidden data-narration="explainer"><p>One</p></div>', 'an explainer is an <aside hidden>'],
    ['no title', explainer('<p>One</p>', 'data-for="card"'), 'it needs a data-title'],
    ['a blank title', explainer('<p>One</p>', 'data-for="card" data-title=" "'), 'it needs a data-title'],
    ['no subject', explainer('<p>One</p>', 'data-title="T"'), 'it needs a data-for'],
    ['an unknown subject', explainer('<p>One</p>', 'data-for="cart" data-title="T"'), '<article> holds no element with the id "cart"'],
    ['a subject outside the article', explainer('<p>One</p>', 'data-for="outside" data-title="T"'), '<article> holds no element with the id "outside"'],
    ['no paragraph', explainer(' '), 'it holds no paragraph'],
    ['text in no paragraph', explainer('<p>One</p> stray'), '"stray" stands in no paragraph'],
    ['another element than a paragraph', explainer('<ul id="list"><li>One</li></ul>'), '<ul id="list">: an explainer holds only paragraphs'],
    ['a paragraph without words', explainer('<p data-point="name"> </p>'), '<p data-point="name">: it has no words'],
    ['a link in a paragraph', explainer('<p>See <a href="#rows">the rows</a></p>'), '<a href="#rows">: a paragraph of an explainer holds only text and <span data-point>'],
    ['a span that points at nothing', explainer('<p>See <span>the rows</span></p>'), '<span>: a paragraph of an explainer holds only'],
    ['a pointing span without words', explainer('<p>See <span data-point="rows"> </span></p>'), '<span data-point="rows">: it has no words'],
    ['an empty point', explainer('<p data-point="">One</p>'), '<p data-point="">: its data-point is empty'],
    ['a point outside the subject', explainer('<p data-point="other">One</p>'), '<p data-point="other">: <figure id="card" data-narration="skip"> holds no element with the id "other"'],
    ['a point that starts inside a word', explainer('<p>the re<span data-point="rows">rows</span></p>'), '<span data-point="rows">: it starts or ends inside the word "rerows"'],
    ['a point that ends inside a word', explainer('<p><span data-point="rows">The rows</span>, all</p>'), '<span data-point="rows">: it starts or ends inside the word "rows,"'],
    ['a point on the aside', explainer('<p>One</p>', 'data-for="card" data-title="T" data-point="rows"'), 'data-point belongs on a paragraph'],
    ['a state on a span', onDemo('<p data-state="one">One <span data-point="a" data-state="two">two</span></p>'), 'data-state belongs on a paragraph'],
    ['a state of something that is no demo', explainer('<p data-state="one">One</p>'), '<p data-state="one">: only a demo in an iframe has states, not <figure id="card"'],
    ['an empty state', onDemo('<p data-state="">One</p>'), '<p data-state="">: its data-state is empty'],
    ['a demo’s paragraph without a state', onDemo('<p data-state="one">One</p><p id="second">Two</p>'), '<p id="second">: every paragraph of an explainer that operates a demo needs a data-state'],
    ['a paragraph marked to be skipped', explainer('<p>One</p><p data-narration="skip">Two</p>'), '<p data-narration="skip">: it would be skipped'],
    ['a hidden paragraph', explainer('<p hidden>One</p>'), '<p hidden>: it would be skipped'],
    ['a paragraph whose only words are hidden', explainer('<p><span data-point="rows" hidden>The rows</span></p><p>All</p>'), '<span data-point="rows" hidden>: it would be skipped'],
    ['a span marked to be skipped', explainer('<p>See <span data-point="rows" data-narration="skip">the rows</span></p>'), '<span data-point="rows" data-narration="skip">: it would be skipped'],
    ['one in a skipped element', `<figure data-narration="skip"><b id="inside">x</b>${explainer('<p>One</p>', 'id="lost" data-for="inside" data-title="T"')}</figure>`, 'id="lost" data-for="inside" data-title="T">: it stands in <figure data-narration="skip">, which is skipped'],
    ['one in a skipped part of a block', `<ul><li>Text <div hidden>${explainer('<p>One</p>')}</div></li></ul>`, 'it stands in <div hidden>, which is skipped'],
    ['a point in a demo without any state', onDemo('<p data-point="node-a">One</p>'), 'needs a data-state'],
  ])('%s', (_, html, message) => {
    const page = () => sectionsOf(`${CARD}<p id="other">Other</p>${html}`, '<p id="outside">Outside</p>');

    expect(page).toThrow(MalformedExplainerError);
    expect(page).toThrow(message);
  });

  test('a subject after it, or around it', () => {
    const card = explainer('<p>One</p>');

    expect(() => sectionsOf(card + CARD)).toThrow('its subject <figure id="card" data-narration="skip"> must stand before it');
    expect(() => sectionsOf(`<div id="card">${card}</div>`)).toThrow('its subject <div id="card"> must stand before it');
  });

  test('a subject in another section, but not one in the opening or beside other blocks of its section', () => {
    expect(() => sectionsOf(`${CARD}<h2>A</h2>${explainer('<p>One</p>')}`)).toThrow('its subject <figure id="card" data-narration="skip"> stands in another section');
    expect(() => sectionsOf(`<p>Lead</p>${CARD}${explainer('<p>One</p>')}`)).not.toThrow();
    expect(() => sectionsOf(`<h2>A</h2><p>Text</p>${CARD}${explainer('<p>One</p>')}`)).not.toThrow();
  });

  test('a paragraph with a narration value that is none of those known', () => {
    expect(() => sectionsOf(CARD + explainer('<p data-narration="read">One</p>'))).toThrow(UnknownNarrationValueError);
  });

  test('two for one subject', () => {
    expect(() => sectionsOf(CARD + explainer('<p>One</p>') + explainer('<p>Two</p>'))).toThrow('another explainer is for "card" too');
  });

  test('an id that the page has twice, of a subject or a point', () => {
    expect(() => sectionsOf(CARD + explainer('<p>One</p>'), '<p id="card">Other</p>')).toThrow('more than one element with the id "card"');
    expect(() => sectionsOf(CARD + explainer('<p data-point="rows">One</p>'), '<p id="rows">Other</p>')).toThrow('<p data-point="rows">: the page has more than one element with the id "rows"');
  });

  test('one inside a block of the article’s text', () => {
    expect(() => sectionsOf(`${CARD}<ul><li>Text ${explainer('<p>One</p>')}</li></ul>`)).toThrow(NestedBlockError);
  });
});

test('hidden alone, or of another value, is no explainer', () => {
  expect(sectionsOf('<p>Text</p><aside hidden><p>Unsaid</p></aside>')[0].blocks).toHaveLength(1);
  expect(() => sectionsOf('<aside hidden data-narration="explain"><p>One</p></aside>')).toThrow(UnknownNarrationValueError);
});
