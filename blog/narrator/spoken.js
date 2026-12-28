// Which words of a post are spoken, with their positions in the page. The timings of a post's recording
// follow the sections, blocks and words that this module finds.

import { isExplainer, MalformedExplainerError, pointAround, readExplainer, refuseSubjectBefore } from './explainer/markup.js';
import { openingTag, SpokenMarkupError } from './markup-error.js';

/**
 * @typedef {{ node: Text, offset: number }} Position
 * @typedef {{ text: string, start: Position, end: Position, point?: string | null }} Word
 * @typedef {{ element: Element, text: string, words: Word[], explainer?: Explainer, state?: string | null, continuePrevious?: boolean }} SpokenBlock
 *   A paragraph of an explainer knows its explainer and the state of the demo it shows, and its words what they point at.
 * @typedef {import('./explainer/markup.js').Explainer} Explainer
 * @typedef {{ name: string, blocks: SpokenBlock[] }} Section
 */

export const PLAYER_FIGURE_SELECTOR = 'figure[data-narration="player"]';

const SPOKEN_BLOCK_SELECTOR = 'h1, h2, h3, h4, p, li, dt, dd, figcaption, blockquote';

const SKIPPED_SUBTREE_SELECTOR = [
  'pre, iframe, details, svg, canvas, audio, video, object, button, select, textarea',
  'script, noscript, style, template, [aria-hidden="true"], [hidden], [data-narration]',
].join(', ');

const NARRATION_VALUES = ['skip', 'player', 'explainer', 'section'];

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

export class UndecidedTextError extends SpokenMarkupError {
  constructor(element, text) {
    super(`"${text}" in ${openingTag(element)} is neither spoken nor skipped: put it in a paragraph, or mark it data-narration="skip"`, element);
  }
}

export class NestedBlockError extends SpokenMarkupError {
  constructor(element, outer) {
    super(`${openingTag(element)} is a spoken block inside another, ${openingTag(outer)}`, element);
  }
}

export class UnknownNarrationValueError extends SpokenMarkupError {
  constructor(element) {
    super(`${openingTag(element)}: data-narration is one of ${NARRATION_VALUES.join(', ')}`, element);
  }
}

export class SkippedInsideWordError extends SpokenMarkupError {
  constructor(element, word) {
    super(`${openingTag(element)} is skipped, but stands inside the word "${word}": move it to the word's end`, element);
  }
}

export class WordlessHeadingError extends SpokenMarkupError {
  constructor(element) {
    super(`${openingTag(element)} starts a section, but none of its words are spoken`, element);
  }
}

export class UnnamedSectionError extends SpokenMarkupError {
  constructor(element, text) {
    super(`"${text}" gives its section no name: give ${openingTag(element)} an id`, element);
  }
}

export class DuplicateSectionError extends SpokenMarkupError {
  constructor(sectionName, element) {
    super(`two sections are named "${sectionName}": give ${openingTag(element)} an id of its own`, element);
    this.sectionName = sectionName;
  }
}

/** The sections of a post's `<article>`, in reading order. */
export function readSections(article) {
  const sections = new Map();
  let section = null;
  let heading = null; // of the section, which the opening lacks

  for (const block of spokenBlocks(article)) {
    const { element } = block;

    if (block.words.length === 0) {
      if (startsSection(element)) throw new WordlessHeadingError(element);

      continue;
    }

    if (section === null || startsSection(element)) {
      if (section?.blocks.length === 0) throw new WordlessHeadingError(heading);
      const name = startsSection(element) ? element.id || slug(block.text) : 'opening';

      if (name === '') throw new UnnamedSectionError(element, block.text);
      if (sections.has(name)) throw new DuplicateSectionError(name, element);

      section = { name, blocks: [] };
      sections.set(name, section);
      heading = startsSection(element) ? element : null;
      // The heading can organize the takes without being read aloud.
      if (element.getAttribute('data-narration') === 'section') continue;
    }

    const beginsExplainer = block.explainer && block.explainer !== section.blocks.at(-1)?.explainer;

    if (beginsExplainer && heading) refuseSubjectBefore(heading, block.explainer);

    const join = element.getAttribute('data-narration-join')?.trim();
    const prefix = element.getAttribute('data-narration-prefix')?.trim();
    if (join && prefix) throw new SpokenMarkupError('Choose either a spoken prefix or a join', element);
    if (join && !section.blocks.length) throw new SpokenMarkupError('A spoken join needs a preceding block in this section', element);
    if (join || prefix) {
      // Show the whole example while introducing it, including the code above the spoken paragraph.
      const subject = element.closest('[data-narration-card]') ?? element;
      section.blocks.push(transitionBefore(subject, join || prefix, Boolean(join)));
      block.continuePrevious = true;
    }
    section.blocks.push(block);
  }

  if (section?.blocks.length === 0) throw new WordlessHeadingError(heading);
  return [...sections.values()];
}

// A transition has its own timed words for captions, but no words to mark on the page.
// Using a detached span keeps the page and its text positions intact.
function transitionBefore(subject, text, continuePrevious) {
  const element = subject.ownerDocument.createElement('span');
  element.textContent = text;
  const explainer = { element, subject, title: '', operatesDemo: false, captionOnly: true };
  return { ...readBlock(element), explainer, continuePrevious };
}

/** The blocks that the visitor sees: those of the article's own text, not of its explainers. */
export function visibleBlocks(sections) {
  return sections.flatMap(({ blocks }) => blocks.filter(({ explainer }) => !explainer));
}

/** The stretch of the page that a word takes up, or the words from one to another. */
export function rangeOver(first, last = first) {
  const range = first.start.node.ownerDocument.createRange();
  range.setStart(first.start.node, first.start.offset);
  range.setEnd(last.end.node, last.end.offset);

  return range;
}

function startsSection(element) {
  return element.localName === 'h2';
}

function* spokenBlocks(parent) {
  for (const node of parent.childNodes) {
    if (node.nodeType === TEXT_NODE && node.data.trim()) throw new UndecidedTextError(parent, node.data.trim());

    if (node.nodeType !== ELEMENT_NODE) continue;

    if (isExplainer(node)) {
      yield* explainerBlocks(node);
      continue;
    }

    if (node.getAttribute('data-narration') === 'section') {
      if (!startsSection(node)) throw new SpokenMarkupError('Only an h2 can start a narration section', node);
      yield readBlock(node);
      continue;
    }

    if (isSkipped(node)) {
      if (startsSection(node)) throw new WordlessHeadingError(node);

      refuseExplainerIn(node);
      continue;
    }

    if (node.matches(SPOKEN_BLOCK_SELECTOR)) yield readBlock(node);
    else yield* spokenBlocks(node);
  }
}

function* explainerBlocks(aside) {
  const explainer = readExplainer(aside);
  refuseSkippedPartsOf(aside);

  for (const paragraph of aside.children) {
    const block = readBlock(paragraph);
    const words = block.words.map((word) => ({ ...word, point: pointAround(word.start.node) }));

    yield { ...block, words, explainer, state: paragraph.getAttribute('data-state') };
  }
}

/** The words of an explainer are written only to be spoken. */
function refuseSkippedPartsOf(aside) {
  const skipped = [...aside.querySelectorAll('*')].find(isSkipped);

  if (skipped) throw new MalformedExplainerError(skipped, 'it would be skipped, but all of an explainer is spoken');
}

/** A skipped element would take its explainer along unnoticed. */
function refuseExplainerIn(skipped) {
  const explainer = skipped.querySelector('[data-narration="explainer"]');

  if (explainer) throw new MalformedExplainerError(explainer, `it stands in ${openingTag(skipped)}, which is skipped`);
}

/** Whether an element and all it holds are left out of the narration. */
export function isSkipped(element) {
  const narration = element.getAttribute('data-narration');

  if (narration !== null && !NARRATION_VALUES.includes(narration)) throw new UnknownNarrationValueError(element);

  return element.matches(SKIPPED_SUBTREE_SELECTOR);
}

function readBlock(element) {
  const words = [];
  let word = null;
  let skippedSinceWord = null;

  for (const { kind, node } of piecesOf(element, element)) {
    if (kind === 'skipped') {
      skippedSinceWord = node;
      continue;
    }

    if (kind === 'line break') {
      word = null;
      continue;
    }

    for (const { 0: run, index } of node.data.matchAll(/\s+|\S+/g)) {
      if (!run.trim()) {
        word = null;
        continue;
      }

      if (word === null) {
        word = { text: '', start: { node, offset: index }, end: null };
        words.push(word);
      } else if (skippedSinceWord !== null) {
        throw new SkippedInsideWordError(skippedSinceWord, word.text + run);
      }

      skippedSinceWord = null;
      word.text += run;
      word.end = { node, offset: index + run.length };
    }
  }

  return { element, text: words.map(({ text }) => text).join(' '), words };
}

/** The text nodes, line breaks and skipped elements of a block, in order. */
function* piecesOf(parent, block) {
  for (const node of parent.childNodes) {
    if (node.nodeType === TEXT_NODE) yield { kind: 'text', node };

    if (node.nodeType !== ELEMENT_NODE) continue;

    if (isExplainer(node)) throw new NestedBlockError(node, block);

    if (isSkipped(node)) {
      refuseExplainerIn(node);
      yield { kind: 'skipped', node };
    } else if (node.localName === 'br') {
      yield { kind: 'line break', node };
    } else {
      if (node.matches(SPOKEN_BLOCK_SELECTOR)) throw new NestedBlockError(node, block);

      yield* piecesOf(node, block);
    }
  }
}

function slug(text) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}
