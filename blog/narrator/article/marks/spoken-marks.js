// Marks the word and the sentence being spoken, where they stand in the article.

import { rangeOver } from '../../spoken.js';
import { setHighlight } from './highlight.js';
import { RoundedWord } from './rounded-word.js';

export class SpokenMarks {
  #word = null;
  #sentence = null;
  #roundedWord = new RoundedWord(() => this.#markWord());

  /** Lies over the page, outside the article. */
  get overlay() {
    return this.#roundedWord.element;
  }

  /** @param {Pick<import('../../timing.js').SpokenNow, 'word' | 'sentence'>} marked words that the visitor can see */
  show({ word, sentence }) {
    if (sentence !== this.#sentence) {
      this.#sentence = sentence;
      setHighlight('narration-sentence', sentence && rangeOver(sentence.first, sentence.last), 0);
    }

    if (word !== this.#word) {
      this.#word = word;
      this.#markWord();
    }
  }

  layoutChanged() {
    this.#markWord();
  }

  #markWord() {
    const isDrawn = this.#roundedWord.draw(this.#word);

    setHighlight('narration-word', this.#word && !isDrawn ? rangeOver(this.#word) : null, 1);
  }
}
