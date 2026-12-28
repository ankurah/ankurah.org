import { describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { readSections } from './spoken.js';
import { NOTHING_SPOKEN, Timeline } from './timing.js';

const PAGE = '<h2 id="a">Hello there</h2><p>It works. Does it?</p><h2 id="b">Last words</h2>';

const TIMING = {
  sound: 'narration.mp3',
  duration_ms: 9000,
  sections: [
    {
      name: 'a',
      blocks: [
        { text: 'Hello there', words: [[100, 400], [400, 900]] },
        { text: 'It works. Does it?', words: [[2000, 2200], [2200, 2900], [3000, 3300], [3300, 3600]] },
      ],
    },
    { name: 'b', blocks: [{ text: 'Last words', words: [[5000, 5500], [5500, 6000]] }] },
  ],
};

function read(articleHtml, timing = TIMING) {
  const { document } = parseHTML(`<article>${articleHtml}</article>`);
  const sections = readSections(document.querySelector('article'));

  return { sections, timeline: new Timeline(sections, timing) };
}

function wordAt(timeline, ms) {
  return timeline.spokenAt(ms).word?.text ?? null;
}

function sentenceAt(timeline, ms) {
  const { sentence } = timeline.spokenAt(ms);

  return sentence && [sentence.first.text, sentence.last.text];
}

test('speech-only transitions do not create extra sentence stops or mark the following text early', () => {
  const page = '<h1>News</h1><p data-narration-join="with">Details</p><p data-narration-prefix="Next,">More. End.</p>';
  const blocks = ['News', 'with', 'Details', 'Next,', 'More. End.'].map((text, index) => ({
    text, words: text.split(' ').map((_, offset) => [(index + offset) * 500, (index + offset) * 500 + 300]),
  }));
  const { timeline, sections } = read(page, { duration_ms: 3000, sections: [{ name: 'opening', blocks }] });
  expect(timeline.spokenAt(500).explainer.captionOnly).toBe(true);
  expect(timeline.spokenAt(1000).explainer).toBeNull();
  expect(timeline.spokenAt(1000).justExplained).toBeNull();
  expect(timeline.nextSentenceStart(0)).toBe(1500);
  expect(timeline.previousSentenceStart(2600)).toBe(1500);
  expect([...timeline.sentenceStartsOf(sections[0].blocks[4].words).values()]).toEqual([1500, 2500]);
});

test('sentence jumps use only the available gap with a margin after the previous word', () => {
  const { timeline } = read(PAGE);
  expect(timeline.leadInBefore(100)).toBe(100);
  expect(timeline.leadInBefore(400)).toBe(0);
  expect(timeline.leadInBefore(1800)).toBe(0);
  expect(timeline.leadInBefore(2000)).toBe(300);
  expect(timeline.leadInBefore(3000)).toBe(50);
});

describe('the word at a time', () => {
  const { timeline } = read(PAGE);

  test('is the one being spoken, from its start on', () => {
    expect(wordAt(timeline, 100)).toBe('Hello');
    expect(wordAt(timeline, 399)).toBe('Hello');
    expect(wordAt(timeline, 400)).toBe('there');
    expect(wordAt(timeline, 5600)).toBe('words');
  });

  test('is none before the first word', () => {
    expect(timeline.spokenAt(99)).toEqual(NOTHING_SPOKEN);
  });

  test('stays 300 ms into a silence and then clears, while its sentence stays', () => {
    expect(wordAt(timeline, 1199)).toBe('there');
    expect(wordAt(timeline, 1200)).toBeNull();
    expect(sentenceAt(timeline, 1200)).toEqual(['Hello', 'there']);
  });

  test('gives way at once when the next word begins', () => {
    expect(wordAt(timeline, 3000)).toBe('Does');
  });
});

describe('the last word begun', () => {
  const { timeline } = read(PAGE.replace('Last words', 'Other words'));
  const lastWordAt = (ms) => timeline.spokenAt(ms).lastWord?.text ?? null;

  test('is the word being spoken, and stays through the silence after it, also between blocks', () => {
    expect(lastWordAt(400)).toBe('there');
    expect(lastWordAt(1999)).toBe('there');
    expect(lastWordAt(2000)).toBe('It');
    expect(lastWordAt(4999)).toBe('it?');
  });

  test('is none before the first word and in a block the timing does not match', () => {
    expect(lastWordAt(99)).toBeNull();
    expect(lastWordAt(5000)).toBeNull();
    expect(lastWordAt(8000)).toBeNull();
  });
});

describe('the sentence at a time', () => {
  test('ends at a full stop or question mark, and at the end of its block', () => {
    const { timeline } = read(PAGE);

    expect(sentenceAt(timeline, 2000)).toEqual(['It', 'works.']);
    expect(sentenceAt(timeline, 3300)).toEqual(['Does', 'it?']);
    expect(sentenceAt(timeline, 5000)).toEqual(['Last', 'words']);
  });

  test.each(['works.”', 'works!)', 'works?"'])('ends at %s, with its closing quote or bracket', (last) => {
    const { document } = parseHTML(`<article><p>It ${last} More</p></article>`);
    const sections = readSections(document.querySelector('article'));
    const words = [[0, 1], [1, 2], [2, 3]];
    const blocks = [{ text: `It ${last} More`, words }];
    const timeline = new Timeline(sections, { sound: 'narration.mp3', duration_ms: 3, sections: [{ name: 'opening', blocks }] });

    expect(sentenceAt(timeline, 0)).toEqual(['It', last]);
  });
});

test.each([
  ['Ask Dr. Kim now.', ['Ask', 'now.']],
  ['Small ones (e.g. a node) work.', ['Small', 'work.']],
  ['Compare “Mr. Ito” vs. Rust.', ['Compare', 'Rust.']],
  ['Nodes, peers, etc. all sync.', ['Nodes,', 'sync.']],
  ['Ask Andr. Then go.', ['Ask', 'Andr.']],
])('the first sentence of "%s" is %p: an abbreviation does not end one', (text, sentence) => {
  const words = text.split(' ').map((_, index) => [index, index + 1]);
  const timing = { sound: 'narration.mp3', duration_ms: words.length, sections: [{ name: 'opening', blocks: [{ text, words }] }] };
  const { document } = parseHTML(`<article><p>${text}</p></article>`);

  expect(sentenceAt(new Timeline(readSections(document.querySelector('article')), timing), 0)).toEqual(sentence);
});

describe('a page out of step with the timing', () => {
  test('leaves a block whose text differs unmarked, and marks the others', () => {
    const { timeline } = read(PAGE.replace('It works.', 'It worked.'));

    expect(wordAt(timeline, 400)).toBe('there');
    expect(timeline.spokenAt(2300)).toEqual(NOTHING_SPOKEN);
    expect(wordAt(timeline, 5000)).toBe('Last');
  });

  test('leaves a section the page no longer has unmarked', () => {
    const { timeline } = read('<h2 id="b">Last words</h2>');

    expect(timeline.spokenAt(400)).toEqual(NOTHING_SPOKEN);
    expect(wordAt(timeline, 5000)).toBe('Last');
  });

  test('leaves a block without times unmarked, and marks the others', () => {
    const timing = structuredClone(TIMING);
    timing.sections[0].blocks[1].words = [];
    const { timeline } = read(PAGE, timing);

    expect([400, 2300, 5000].map((ms) => wordAt(timeline, ms))).toEqual(['there', null, 'Last']);
    expect(timeline.nextSentenceStart(400)).toBe(5000);
  });

  test('confines a new paragraph’s effect to its own section', () => {
    const { timeline } = read(PAGE.replace('<p>', '<p>New.</p><p>'));

    expect(timeline.spokenAt(2000).word).toBeNull();
    expect(wordAt(timeline, 5000)).toBe('Last');
  });
});

describe('the start of a sentence', () => {
  test('is told with each sentence that some words belong to, of which a word of an unmarked block has none', () => {
    const { sections, timeline } = read(PAGE.replace('Hello', 'Goodbye'));
    const [heading, paragraph] = sections[0].blocks;

    const starts = timeline.sentenceStartsOf([...heading.words, ...paragraph.words]);
    expect([...starts.values()]).toEqual([2000, 3000]);
    expect([...starts.keys()]).toEqual([2000, 3000].map((ms) => timeline.spokenAt(ms).sentence));
  });

  // The sentences start at 100, 2000, 3000 and 5000 ms.
  test.each([
    [99, undefined, 100],
    [100, 100, 2000],
    [1500, 100, 2000],
    [2000, 100, 3000],
    [2300, 100, 3000],
    [3000, 2000, 5000],
    [4900, 2000, 5000],
    [5600, 3000, undefined],
  ])('at %i ms is %p for the sentence before and %p for the one after', (ms, previous, next) => {
    const { timeline } = read(PAGE);

    expect(timeline.previousSentenceStart(ms)).toBe(previous);
    expect(timeline.nextSentenceStart(ms)).toBe(next);
  });

  test('passes over a block the timing does not match', () => {
    const { timeline } = read(PAGE.replace('It works.', 'It worked.'));

    expect(timeline.nextSentenceStart(100)).toBe(5000);
    expect(timeline.previousSentenceStart(5000)).toBe(100);
  });

  test('from inside a block the timing does not match is that of the nearest sentence on either side', () => {
    const { timeline } = read(PAGE.replace('Last words', 'Other words'));

    expect(timeline.previousSentenceStart(5600)).toBe(3000);
    expect(timeline.nextSentenceStart(5600)).toBeUndefined();

    const { timeline: gapInside } = read(PAGE.replace('It works.', 'It worked.'));
    expect([gapInside.previousSentenceStart(2300), gapInside.nextSentenceStart(2300)]).toEqual([100, 5000]);
  });

  test('that several sentences share is one stop', () => {
    const { document } = parseHTML('<article><p>One. Two. Three. Four.</p></article>');
    const sections = readSections(document.querySelector('article'));
    const blocks = [{ text: 'One. Two. Three. Four.', words: [[0, 1000], [1000, 1000], [1000, 3000], [3000, 4000]] }];
    const timeline = new Timeline(sections, { sound: 'narration.mp3', duration_ms: 4000, sections: [{ name: 'opening', blocks }] });

    expect([timeline.previousSentenceStart(3000), timeline.previousSentenceStart(1000)]).toEqual([1000, 0]);
    expect([timeline.nextSentenceStart(0), timeline.nextSentenceStart(1000)]).toEqual([1000, 3000]);
    expect([...timeline.sentenceStartsOf(sections[0].blocks[0].words).values()]).toEqual([0, 1000, 1000, 3000]);
  });
});

describe('an explainer', () => {
  const EXPLAINED = `
    <p>Look here.</p><pre id="code"><span id="part">x</span></pre>
    <aside hidden data-narration="explainer" data-for="code" data-title="Explaining the code">
      <p data-point="code">All this. <span data-point="part">One part.</span></p>
      <p>Done.</p>
    </aside>
    <p>Back again. More text.</p>`;

  const EXPLAINED_TIMING = {
    sound: 'narration.mp3',
    duration_ms: 9000,
    sections: [{
      name: 'opening',
      blocks: [
        { text: 'Look here.', words: [[0, 400], [400, 800]] },
        { text: 'All this. One part.', words: [[1000, 1400], [1400, 1800], [2000, 2400], [2400, 2800]] },
        { text: 'Done.', words: [[3000, 3400]] },
        { text: 'Back again. More text.', words: [[5000, 5400], [5400, 5800], [6000, 6400], [6400, 6800]] },
      ],
    }],
  };

  function explained(articleHtml = EXPLAINED, timing = EXPLAINED_TIMING) {
    const sections = readSections(parseHTML(`<article>${articleHtml}</article>`).document.querySelector('article'));

    return { sections, explainer: sections[0].blocks[1].explainer, timeline: new Timeline(sections, timing) };
  }

  function retimed(change) {
    const timing = structuredClone(EXPLAINED_TIMING);
    change(timing.sections[0].blocks);

    return timing;
  }

  test('is spoken from its first word up to the next word of the article, also in the silences between', () => {
    const { timeline, explainer } = explained();
    const isExplaining = (ms) => timeline.spokenAt(ms).explainer === explainer;

    expect([900, 999, 1000, 2900, 4999, 5000].map(isExplaining)).toEqual([false, false, true, true, true, false]);

    const { startMs, endMs } = timeline.passages.get(explainer);
    expect([startMs, endMs]).toEqual([1000, 5000]);
  });

  test('at the end of the recording lasts until its end', () => {
    const { timeline, explainer } = explained(EXPLAINED.replace(/<p>Back.*<\/p>/, ''), retimed((blocks) => blocks.pop()));

    expect(timeline.passages.get(explainer).endMs).toBe(9000);
  });

  test('has the point of the last word begun, whichever way the voice came there', () => {
    const { timeline } = explained();
    const points = [0, 1400, 1999, 2000, 2950, 3000, 2000, 1000].map((ms) => timeline.spokenAt(ms).point);

    expect(points).toEqual([null, 'code', 'code', 'part', 'part', null, 'part', 'code']);
  });

  test('points after a word of it at the rest of its parts, each told once', () => {
    const { timeline } = explained(EXPLAINED.replace('Done.', '<span data-point="code">Done.</span>'));
    const pointsAfter = (ms) => timeline.pointsAfter(timeline.spokenAt(ms));

    expect([1000, 2000, 2400, 3000].map(pointsAfter)).toEqual([['code', 'part'], ['part', 'code'], ['code'], []]);
    expect([pointsAfter(500), pointsAfter(5000)]).toEqual([[], []]);
  });

  test('that ends with its whole subject says so', () => {
    const { timeline } = explained();

    expect(timeline.pointsAfter(timeline.spokenAt(2400))).toEqual([null]);
  });

  test('has the state of its paragraph’s demo', () => {
    const html = EXPLAINED.replace(/<pre.*<\/pre>/, '<iframe id="code"></iframe>').replace('<p data-point="code">', '<p data-state="one">').replace('<p>Done', '<p data-state="two">Done');
    const { timeline } = explained(html);

    expect([500, 1000, 2950, 3000, 4000, 1000, 5000].map((ms) => timeline.spokenAt(ms).state)).toEqual([null, 'one', 'one', 'two', 'two', 'one', null]);
  });

  test('has its sentences, with the words of each', () => {
    const { timeline, explainer } = explained();
    const { sentences } = timeline.passages.get(explainer);

    expect([...sentences.values()].map((words) => words.map(({ text }) => text))).toEqual([['All', 'this.'], ['One', 'part.'], ['Done.']]);
    expect([...sentences.keys()][1]).toBe(timeline.spokenAt(2400).sentence);
  });

  test('is stepped through by sentence too', () => {
    const { timeline } = explained();

    expect([timeline.nextSentenceStart(400), timeline.nextSentenceStart(1000), timeline.nextSentenceStart(3000)]).toEqual([1000, 2000, 5000]);
    expect([timeline.previousSentenceStart(5000), timeline.previousSentenceStart(1000)]).toEqual([3000, 0]);
  });

  test('is told of during the whole sentence that follows it, and in no other', () => {
    const { timeline, explainer } = explained();

    expect([500, 1000, 5000, 5400, 6000].map((ms) => timeline.spokenAt(ms).justExplained === explainer)).toEqual([false, false, true, true, false]);
  });

  test.each([
    ['a paragraph has other words', EXPLAINED.replace('Done.', 'Finished.'), EXPLAINED_TIMING],
    ['a paragraph has another number of times than words', EXPLAINED, retimed((blocks) => blocks[1].words.pop())],
    ['a paragraph has no times', EXPLAINED, retimed((blocks) => { blocks[2].words = []; })],
    ['the timing has a paragraph less', EXPLAINED.replace(/<p>Back.*<\/p>/, ''), retimed((blocks) => blocks.splice(2, 2))],
  ])('is not spoken at all when %s', (_, html, timing) => {
    const { timeline, explainer } = explained(html, timing);

    expect(timeline.passages.has(explainer)).toBe(false);
    expect([1000, 2400, 3000].map((ms) => timeline.spokenAt(ms))).toEqual([NOTHING_SPOKEN, NOTHING_SPOKEN, NOTHING_SPOKEN]);
    expect(wordAt(timeline, 400)).toBe('here.');
    expect(timeline.nextSentenceStart(400)).not.toBe(1000);
  });
});
