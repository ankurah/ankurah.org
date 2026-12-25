// The voice text of a section: what is sent to the voice, and which of its tokens speak which word of the page.

import { readFileSync } from 'node:fs';

import type { Section } from '../../blog/narrator/spoken.js';
import type { WordTime } from '../../blog/narrator/timing.js';
import { NarrationError } from './narration-error.ts';

/** The spoken form of each word the voice would misread. */
export type Pronunciations = Map<string, string>;

/** Indexes, in the voice text's tokens, of the first and last token that speak a word. */
export type TokenSpan = { first: number; last: number };

/** When a token is spoken, in milliseconds from the start of the recording. */
export type TokenTime = [start_ms: number, end_ms: number];

export type VoiceText = {
  text: string;
  /** The tokens of each word of each block. */
  tokenSpans: TokenSpan[][];
};

export class PronunciationError extends NarrationError {
  override name = 'PronunciationError';

  constructor(readonly word: string, reason: string) {
    super(`the pronunciation of "${word}" cannot be used: ${reason}`);
  }
}

/** A pronunciations file is no list of words with their spoken forms. */
export class PronunciationsFileError extends NarrationError {
  override name = 'PronunciationsFileError';

  constructor(readonly file: string, reason: string, options?: ErrorOptions) {
    super(`${file}: ${reason}`, options);
  }
}

export function readPronunciations(file: string): Pronunciations {
  return parsePronunciations(readFileSync(file, 'utf8'), file);
}

export function parsePronunciations(json: string, file: string): Pronunciations {
  const spokenForms = parseJson(json, file);

  if (typeof spokenForms !== 'object' || spokenForms === null || Array.isArray(spokenForms)) {
    throw new PronunciationsFileError(file, 'it must hold one object, with each word and its spoken form');
  }

  const pronunciations = new Map(Object.entries(spokenForms as Record<string, unknown>));

  for (const [word, spokenForm] of pronunciations) {
    if (word === '' || /\s/.test(word) || splitPunctuation(word).core !== word) {
      throw new PronunciationError(word, 'it must be one word, without punctuation around it');
    }

    if (typeof spokenForm !== 'string') throw new PronunciationError(word, 'its spoken form is not a string');
    if (tokensOf(spokenForm).length === 0) throw new PronunciationError(word, 'its spoken form is empty');
  }

  return pronunciations as Pronunciations;
}

export function voiceTextOf(section: Section, pronunciations: Pronunciations): VoiceText {
  let tokenCount = 0;

  const blocks = section.blocks.map(({ words }) => {
    const spokenForms = words.map(({ text }) => spokenFormOf(text, pronunciations));

    const tokenSpans = spokenForms.map((spokenForm) => {
      const first = tokenCount;
      tokenCount += tokensOf(spokenForm).length;

      return { first, last: tokenCount - 1 };
    });

    return { text: spokenForms.join(' '), tokenSpans };
  });

  return {
    text: blocks.map(({ text }) => text).join('\n\n'),
    tokenSpans: blocks.map(({ tokenSpans }) => tokenSpans),
  };
}

export function tokensOf(text: string): string[] {
  return text.match(/\S+/g) ?? [];
}

/** When each word of each block is spoken in the joined narration, where the section's take begins at `takeStartMs`. */
export function wordTimes({ tokenSpans }: VoiceText, tokenTimes: TokenTime[], takeStartMs: number): WordTime[][] {
  const inNarration = (ms: number) => Math.round(takeStartMs + ms);

  return tokenSpans.map((block) =>
    block.map(({ first, last }) => [inNarration(tokenTimes[first][0]), inNarration(tokenTimes[last][1])]),
  );
}

function spokenFormOf(word: string, pronunciations: Pronunciations): string {
  const { before, core, after } = splitPunctuation(word);

  return before + (pronunciations.get(core) ?? core) + after;
}

function parseJson(json: string, file: string): unknown {
  try {
    return JSON.parse(json);
  } catch (error) {
    throw new PronunciationsFileError(file, `it is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
}

function splitPunctuation(word: string) {
  const [, before, core, after] = word.match(/^(\p{P}*)(.*?)(\p{P}*)$/u)!;

  return { before, core, after };
}
