import { describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import {
  DuplicateSectionError,
  NestedBlockError,
  readSections,
  SkippedInsideWordError,
  UndecidedTextError,
  UnknownNarrationValueError,
  visibleBlocks,
  UnnamedSectionError,
  WordlessHeadingError,
} from './spoken.js';

function sectionsOf(articleHtml) {
  return readSections(parseHTML(`<article>${articleHtml}</article>`).document.querySelector('article'));
}

function textsOf(articleHtml) {
  return sectionsOf(articleHtml).flatMap(({ blocks }) => blocks.map(({ text }) => text));
}

describe('what is spoken', () => {
  test('headings, paragraphs, list and definition items, captions and quotes are read in page order', () => {
    const html = `
      <div><h1>One</h1></div><p>Two</p><ul><li>Three</li></ul>
      <dl><div><dt>Four</dt><dd>Five</dd></div></dl>
      <figure><figcaption>Six</figcaption></figure><blockquote>Seven</blockquote><h3>Eight</h3><h4>Nine</h4>`;

    expect(textsOf(html)).toEqual(['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']);
  });

  test.each([
    '<pre>code</pre>',
    '<iframe>fallback</iframe>',
    '<details><summary>More</summary><p>folded</p></details>',
    '<svg><text>label</text></svg>',
    '<script>run()</script>',
    '<style>p {}</style>',
    '<noscript><p>no script</p></noscript>',
    '<button>press</button>',
    '<select><option>one</option></select>',
    '<textarea>draft</textarea>',
    '<audio>fallback</audio>',
    '<video>fallback</video>',
    '<canvas>fallback</canvas>',
    '<object>fallback</object>',
    '<div aria-hidden="true">arrow</div>',
    '<div hidden>unseen</div>',
    '<p data-narration="skip">a date</p>',
    '<figure data-narration="player"><figcaption>Listen</figcaption></figure>',
  ])('%s is skipped', (skipped) => {
    expect(textsOf(`<p>before</p>${skipped}<p>after</p>`)).toEqual(['before', 'after']);
  });

  test('a skipped element inside a paragraph is left out of its text', () => {
    expect(textsOf('<p>Read on <span aria-hidden="true">↓</span> below</p>')).toEqual(['Read on below']);
  });

  test('a skipped element at the edge of a word is left out of it', () => {
    expect(textsOf('<p><button>+</button>one<sup data-narration="skip">1</sup> two</p>')).toEqual(['one two']);
  });

  test.each(['<sup data-narration="skip">1</sup>', '<br hidden>'])('%s inside a word is an error naming it and the word', (skipped) => {
    expect(() => sectionsOf(`<p>a rea${skipped}<em>der</em> of</p>`)).toThrow(SkippedInsideWordError);
    expect(() => sectionsOf(`<p>a rea${skipped}<em>der</em> of</p>`)).toThrow('inside the word "reader"');
  });

  test.each(['<p data-narration="read">text</p>', '<p>some <em data-narration="">text</em></p>'])('%s is an error: the value is none of those known', (html) => {
    expect(() => sectionsOf(html)).toThrow(UnknownNarrationValueError);
  });

  test('text that is neither spoken nor skipped is an error naming its element', () => {
    expect(() => sectionsOf('<div class="note">stray</div>')).toThrow(UndecidedTextError);
    expect(() => sectionsOf('<div class="note">stray</div>')).toThrow('"stray" in <div class="note">');
  });

  test('a spoken block inside another is an error naming both', () => {
    expect(() => sectionsOf('<ul><li id="outer"><p>inner</p></li></ul>')).toThrow(NestedBlockError);
    expect(() => sectionsOf('<ul><li id="outer"><p>inner</p></li></ul>')).toThrow('<p> is a spoken block inside another, <li id="outer">');
  });
});

describe('words', () => {
  test('whitespace of any length and kind separates words and is collapsed in the text', () => {
    const [{ blocks: [block] }] = sectionsOf('<p>\n  five\n\t short&nbsp;words\u202fin\u2009all </p>');

    expect(block.text).toBe('five short words in all');
    expect(block.words.map(({ text }) => text)).toEqual(['five', 'short', 'words', 'in', 'all']);
  });

  test('a line break separates words, inside an inline element too', () => {
    expect(textsOf('<p>one<br>two <em>three<br>four</em></p>')).toEqual(['one two three four']);
  });

  test('a word that spans inline elements is one word, from its first text node to its last', () => {
    const [{ blocks: [block] }] = sectionsOf('<p>assign <strong>any<em>thing</em></strong>. Next</p>');
    const word = block.words[1];

    expect(word.text).toBe('anything.');
    expect([word.start.node.data, word.start.offset]).toEqual(['any', 0]);
    expect([word.end.node.data, word.end.offset]).toEqual(['. Next', 1]);
  });

  test('a word knows its place in its text node', () => {
    const [{ blocks: [block] }] = sectionsOf('<p>one two three</p>');
    const { start, end } = block.words[1];

    expect(start.node.data.slice(start.offset, end.offset)).toBe('two');
  });
});

describe('sections', () => {
  test('a spoken prefix brings the whole card into view without reading its code', () => {
    const [{ blocks: [lead, prose] }] = sectionsOf('<div data-narration-card><pre>example</pre><p data-narration-prefix="Here,">one two.</p></div>');
    expect(lead.explainer.subject).toBe(prose.element.parentElement);
    expect([lead.text, prose.text]).toEqual(['Here,', 'one two.']);
  });

  test('a section can keep its name without speaking the heading, and a lead-in is captioned separately', () => {
    const sections = sectionsOf('<h1>Release</h1><h2 id="changes" data-narration="section">What’s new</h2>' +
      '<h3 data-narration-prefix="Let’s start with">Models</h3><p data-narration="skip">Just on the page.</p>');
    expect(sections.map(s => s.name)).toEqual(['opening', 'changes']);
    const [lead, title] = sections[1].blocks;
    expect(lead.text).toBe('Let’s start with');
    expect(lead.explainer.captionOnly).toBe(true);
    expect(lead.explainer.subject).toBe(title.element);
    expect(visibleBlocks(sections).map(b => b.text)).toEqual(['Release', 'Models']);
  });

  test('a silent section heading still needs spoken content and a join needs a previous block', () => {
    expect(() => sectionsOf('<h2 data-narration="section">Empty</h2>')).toThrow(WordlessHeadingError);
    expect(() => sectionsOf('<p data-narration-join="with">Nothing</p>')).toThrow('preceding block');
  });

  test('the part before the first h2 is the opening, and each h2 starts a section', () => {
    const sections = sectionsOf('<h1>Title</h1><p>Lead</p><h2 id="why">Why</h2><p>Because</p><h3>Detail</h3>');

    expect(sections.map(({ name, blocks }) => [name, blocks.length])).toEqual([['opening', 2], ['why', 3]]);
  });

  test('an h2 without an id is named by a slug of its text', () => {
    expect(sectionsOf('<h2>More highlights from 0.10!</h2>')[0].name).toBe('more-highlights-from-0-10');
  });

  test.each(['<h2><img alt="Why"></h2>', '<h2 data-narration="skip">Why</h2>'])('%s is an error: none of its words are spoken', (heading) => {
    expect(() => sectionsOf(`<p>Lead</p>${heading}<p>Because</p>`)).toThrow(WordlessHeadingError);
  });

  test('an h2 without an id whose text gives no name is an error', () => {
    expect(() => sectionsOf('<h2>!!!</h2>')).toThrow(UnnamedSectionError);
    expect(sectionsOf('<h2 id="wow">!!!</h2>')[0].name).toBe('wow');
  });

  test('two sections of one name are an error', () => {
    expect(() => sectionsOf('<h2 id="why">Why</h2><p>text</p><h2>Why?</h2>')).toThrow(DuplicateSectionError);
  });

  test('an h2 may not take the name of the opening', () => {
    expect(() => sectionsOf('<p>Lead</p><h2>Opening</h2>')).toThrow('two sections are named "opening"');
  });
});
