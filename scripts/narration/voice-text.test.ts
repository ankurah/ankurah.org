import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parseHTML } from 'linkedom';

import { readSections } from '../../blog/narrator/spoken.js';
import {
  parsePronunciations,
  PronunciationError,
  PronunciationsFileError,
  readPronunciations,
  type TokenTime,
  tokensOf,
  voiceTextOf,
  wordTimes,
} from './voice-text.ts';

const PRONUNCIATIONS = parsePronunciations('{ "0.10": "oh point ten", "ECS": "E C S" }', 'pronunciations.json');

function voiceTextOfFirstSection(articleHtml: string) {
  const { document } = parseHTML(`<article>${articleHtml}</article>`);

  return voiceTextOf(readSections(document.querySelector('article')!)[0], PRONUNCIATIONS);
}

/** What the voice says for each word of each block. */
function tokensPerWord(articleHtml: string) {
  const { text, tokenSpans } = voiceTextOfFirstSection(articleHtml);
  const tokens = tokensOf(text);

  return tokenSpans.map((block) => block.map(({ first, last }) => tokens.slice(first, last + 1).join(' ')));
}

test('blocks are joined by a blank line', () => {
  expect(voiceTextOfFirstSection('<h1>A title</h1><p>Some\n text.</p>').text).toBe('A title\n\nSome text.');
});

test('a word with a spoken form of several tokens owns them all, and later words keep their place', () => {
  expect(tokensPerWord('<h1>New in 0.10 today</h1><p>And more</p>')).toEqual([
    ['New', 'in', 'oh point ten', 'today'],
    ['And', 'more'],
  ]);
});

test('a spoken form keeps the punctuation around its word', () => {
  expect(tokensPerWord('<p>a system (ECS). It is</p>')).toEqual([['a', 'system', '(E C S).', 'It', 'is']]);
});

test('a word that only contains a listed word is sent as it is', () => {
  expect(voiceTextOfFirstSection('<p>0.10.2 and ECS-like</p>').text).toBe('0.10.2 and ECS-like');
});

test('a word is spoken from the start of its first token to the end of its last, counted from the narration’s start and rounded once', () => {
  const voiceText = voiceTextOfFirstSection('<h1>In 0.10 today</h1><p>More</p>');
  const tokenTimes: TokenTime[] = [[0, 90.4], [100, 190], [200, 290], [300, 390], [400, 490], [500, 590]];

  expect(wordTimes(voiceText, tokenTimes, 1000.3)).toEqual([[[1000, 1091], [1100, 1390], [1400, 1490]], [[1500, 1590]]]);
});

test.each([
  ['two words', '{ "entity component": "x" }'],
  ['a word with punctuation around it', '{ "(ECS)": "E C S" }'],
  ['an empty word', '{ "": "oops" }'],
  ['an empty spoken form', '{ "ECS": " " }'],
  ['a spoken form that is not a string', '{ "0.10": 10 }'],
])('a pronunciation of %s is refused', (_, json) => {
  expect(() => parsePronunciations(json, 'pronunciations.json')).toThrow(PronunciationError);
});

test('a pronunciation that cannot be used is refused by its word', () => {
  expect(() => parsePronunciations('{ "0.10": "oh point ten", "ECS": " " }', 'pronunciations.json')).toThrow('the pronunciation of "ECS" cannot be used');
});

test.each(['null', 'false', '7', '"ECS"', '["E C S"]'])('a pronunciations file that holds %s in place of an object is refused by its name', (json) => {
  expect(() => parsePronunciations(json, 'pronunciations.json')).toThrow(PronunciationsFileError);
  expect(() => parsePronunciations(json, 'pronunciations.json')).toThrow('pronunciations.json: it must hold one object');
});

test('a pronunciations file that is not JSON is refused by its name, with the syntax error as the cause', () => {
  const folder = mkdtempSync(join(tmpdir(), 'pronunciations-'));
  const file = join(folder, 'pronunciations.json');

  try {
    writeFileSync(file, '{ "ECS": "E C S", }');
    readPronunciations(file);
    expect.unreachable();
  } catch (error) {
    expect(error).toBeInstanceOf(PronunciationsFileError);
    expect((error as Error).message).toStartWith(`${file}: it is not valid JSON: `);
    expect((error as Error).cause).toBeInstanceOf(SyntaxError);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

const EXPLAINED = `<h2>Code</h2><pre id="code"><b id="part">x</b></pre>
  <aside hidden data-narration="explainer" data-for="code" data-title="Explaining the code">
    <p data-point="code">New in 0.10. <span data-point="part">One part.</span></p><p>Done.</p>
  </aside><p>Back.</p>`;

test('an explainer gives the voice its paragraphs, each a block, and nothing else', () => {
  expect(voiceTextOfFirstSection(EXPLAINED).text).toBe('Code\n\nNew in oh point ten. One part.\n\nDone.\n\nBack.');
});

test('the words of an explainer own the tokens of their spoken forms', () => {
  expect(tokensPerWord(EXPLAINED)[1]).toEqual(['New', 'in', 'oh point ten.', 'One', 'part.']);
});

test('the state of a demo is not part of the voice text', () => {
  const textIn = (state: string) => voiceTextOfFirstSection(`<iframe id="demo"></iframe>
    <aside hidden data-narration="explainer" data-for="demo" data-title="T"><p data-state="${state}" data-point="a">One</p></aside>`).text;

  expect([textIn('step-1'), textIn('step-2')]).toEqual(['One', 'One']);
});
