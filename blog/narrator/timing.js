// Pairs the words of the page with the times they are spoken, and finds what is spoken at a time.

/**
 * @typedef {import('./spoken.js').Word} Word
 * @typedef {import('./explainer/markup.js').Explainer} Explainer
 * @typedef {{ first: Word, last: Word }} Sentence
 *
 * @typedef {object} SpokenNow
 * @property {Element} [diagram] a figure to keep in view in place of the printed words
 * @property {Word | null} word the word to mark, null once a silence follows it
 * @property {Sentence | null} sentence
 * @property {Word | null} lastWord the last word begun, the voice's place in the script through a silence; null only
 *   before the first word and in a block the timing does not match
 * @property {Explainer | null} explainer the explainer that the words belong to
 * @property {string | null} point the part of its subject to point at
 * @property {string | null} state the state of its demo to show
 * @property {Explainer | null} justExplained the explainer that ended where this sentence of the article begins
 *
 * @typedef {{ startMs: number, endMs: number, sentences: Map<Sentence, Word[]> }} Passage
 *   When an explainer is spoken, from its first word up to the first word after it, and the words of its sentences.
 *
 * @typedef {[start_ms: number, end_ms: number]} WordTime
 * @typedef {{ text: string, words: WordTime[] }} BlockTiming
 * @typedef {{ name: string, blocks: BlockTiming[] }} SectionTiming
 * @typedef {{ sound: string, duration_ms: number, sections: SectionTiming[] }} NarrationTiming
 *   `sound` is the URL of the recording these times were made for, relative to the timing's own.
 */

const WORD_LINGER_MS = 300;
const JUMP_LEAD_MS = 300;
const PREVIOUS_WORD_MARGIN_MS = 50;
const SENTENCE_END = /[.?!][\p{Pe}\p{Pf}"']*$/u;
const ABBREVIATION = /^[\p{Ps}\p{Pi}"']*(?:mr|mrs|ms|dr|prof|st|vs|etc|e\.g|i\.e)\.[\p{Pe}\p{Pf}"']*$/iu;

/** @type {SpokenNow} */
export const NOTHING_SPOKEN = {
  word: null,
  sentence: null,
  lastWord: null,
  explainer: null,
  point: null,
  state: null,
  justExplained: null,
};

/** What is spoken, in order of time. */
export class Timeline {
  #cues;
  #sentenceStarts = []; // distinct, so that a step from one to the next always moves the voice
  #sentenceOfWord = new Map();
  #sentenceStart = new Map(); // of each sentence, by itself
  #passages;
  #explainerBefore = new Map(); // of each sentence of the article that follows an explainer

  /**
   * @param {import('./spoken.js').Section[]} sections
   * @param {NarrationTiming} timing
   */
  constructor(sections, timing) {
    const pageSections = new Map(sections.map((section) => [section.name, section]));

    this.#cues = timing.sections.flatMap(({ name, blocks }) => sectionCues(pageSections.get(name)?.blocks ?? [], blocks));

    this.#passages = passagesOf(this.#cues, timing.duration_ms);

    for (const [index, { word, sentence, explainer, start_ms }] of this.#cues.entries()) {
      if (sentence === null) continue;

      const explainerBefore = this.#cues[index - 1]?.explainer;

      if (explainer === null && explainerBefore && !explainerBefore.captionOnly) this.#explainerBefore.set(sentence, explainerBefore);

      // A spoken lead-in and its printed words are one navigation stop.
      const continues = this.#cues[index].continuePrevious && this.#cues[index - 1]?.sentence;
      if (word === sentence.first && !continues && start_ms !== this.#sentenceStarts.at(-1)) this.#sentenceStarts.push(start_ms);

      this.#sentenceOfWord.set(word, sentence);
      this.#sentenceStart.set(sentence, this.#sentenceStarts.at(-1));
    }
  }

  /** @returns {SpokenNow} */
  spokenAt(ms) {
    const cue = this.#lastCueStartingBy(ms);

    if (!cue) return NOTHING_SPOKEN;

    const { word, sentence, end_ms, explainer, point, state } = cue;

    return {
      word: ms < end_ms + WORD_LINGER_MS ? word : null,
      sentence,
      lastWord: word,
      explainer,
      point,
      state,
      justExplained: this.#explainerBefore.get(sentence) ?? null,
    };
  }

  /**
   * The passage of each explainer that matches its timing.
   *
   * @returns {ReadonlyMap<Explainer, Passage>}
   */
  get passages() {
    return this.#passages;
  }

  get hasExplainers() {
    return this.#passages.size > 0;
  }

  /** Give the decoder a little quiet audio before a tapped sentence, without replaying the word before it. */
  leadInBefore(startMs) {
    if (!this.#sentenceStarts.includes(startMs)) return 0;
    const previous = this.#cues.findLast(cue => cue.start_ms < startMs);
    const available = previous ? startMs - previous.end_ms - PREVIOUS_WORD_MARGIN_MS : startMs;
    return Math.max(0, Math.min(JUMP_LEAD_MS, available));
  }

  /**
   * What an explainer points at after a word of it, each part once; null stands for its whole subject.
   *
   * @param {Pick<SpokenNow, 'explainer' | 'lastWord'>} spokenNow
   * @returns {(string | null)[]} none outside an explainer
   */
  pointsAfter({ explainer, lastWord }) {
    if (explainer === null) return [];

    const words = [...this.#passages.get(explainer).sentences.values()].flat();

    return [...new Set(words.slice(words.indexOf(lastWord) + 1).map(({ point }) => point))];
  }

  /**
   * The sentences that words of the page belong to, and when each begins. A word that has no time belongs to none.
   *
   * @param {Word[]} words
   * @returns {Map<Sentence, number>}
   */
  sentenceStartsOf(words) {
    const sentences = words.map((word) => this.#sentenceOfWord.get(word)).filter((sentence) => sentence !== undefined);

    return new Map(sentences.map((sentence) => [sentence, this.#sentenceStart.get(sentence)]));
  }

  /** When the sentence before the one at a time begins. In the first sentence, that is its own start; before it, undefined. */
  previousSentenceStart(ms) {
    const lastBegun = this.#sentenceIndexAt(ms);
    // In a block the timing does not match, the last sentence begun is already the one before.
    const before = this.spokenAt(ms).sentence === null ? lastBegun : lastBegun - 1;

    return this.#sentenceStarts[before] ?? this.#sentenceStarts[lastBegun];
  }

  /** When the sentence after the one at a time begins, or undefined at the last. */
  nextSentenceStart(ms) {
    return this.#sentenceStarts[this.#sentenceIndexAt(ms) + 1];
  }

  /** The last sentence begun, also through the silence after it; -1 before the first. */
  #sentenceIndexAt(ms) {
    return this.#sentenceStarts.findLastIndex((start) => start <= ms);
  }

  #lastCueStartingBy(ms) {
    let low = 0;
    let high = this.#cues.length;

    while (low < high) {
      const middle = (low + high) >> 1;

      if (this.#cues[middle].start_ms <= ms) low = middle + 1;
      else high = middle;
    }

    return this.#cues[low - 1];
  }
}

function sectionCues(blocks, timings) {
  const matches = (block, timing) => block?.text === timing?.text && block?.words.length === timing?.words.length;

  // Half an explainer would leave its subject pointed at, or its demo in a state, that nobody speaks of.
  const partlyMatched = new Set(blocks.filter((block, index) => block.explainer && !matches(block, timings[index])).map(({ explainer }) => explainer));

  return timings.flatMap((timing, index) => {
    const block = blocks[index];

    return matches(block, timing) && !partlyMatched.has(block.explainer) ? blockCues(block, timing) : silentCues(timing);
  });
}

/** One cue with nothing to mark, which ends the marks of the block before; none for a block without times. */
function silentCues({ words: times }) {
  if (times.length === 0) return [];

  return [{ ...NOTHING_SPOKEN, start_ms: times[0][0], end_ms: times.at(-1)[1] }];
}

function blockCues({ words, explainer = null, state = null, continuePrevious }, { words: times }) {
  const sentences = sentenceOfEachWord(words);

  return words.map((word, index) => {
    const [start_ms, end_ms] = times[index];
    return { word, sentence: sentences[index], explainer, point: word.point ?? null, state, start_ms, end_ms,
      continuePrevious: index === 0 && continuePrevious };
  });
}

function passagesOf(cues, durationMs) {
  const passages = new Map();

  for (const [index, { word, sentence, explainer, start_ms }] of cues.entries()) {
    if (explainer === null) continue;

    const passage = passages.get(explainer) ?? { startMs: start_ms, sentences: new Map() };
    passages.set(explainer, passage);

    passage.endMs = cues[index + 1]?.start_ms ?? durationMs;

    if (!passage.sentences.has(sentence)) passage.sentences.set(sentence, []);

    passage.sentences.get(sentence).push(word);
  }

  return passages;
}

function sentenceOfEachWord(words) {
  let open = null;

  return words.map((word) => {
    const sentence = open ?? { first: word, last: word };
    sentence.last = word;
    open = endsSentence(word.text) ? null : sentence;

    return sentence;
  });
}

function endsSentence(text) {
  return SENTENCE_END.test(text) && !ABBREVIATION.test(text);
}
