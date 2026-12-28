// Presents the explainer being spoken: its points on the page, the states of its demo, its caption, and what the bar
// offers for it.

import { Pointer } from '../article/marks/pointer.js';
import { Demo } from './demo.js';
import { statesAndPointsOf } from './markup.js';
import { NOTHING_SPOKEN } from '../timing.js';

/**
 * @typedef {import('./markup.js').Explainer} Explainer
 * @typedef {import('../timing.js').SpokenNow} SpokenNow
 * @typedef {{ marked: SpokenNow, followed: SpokenNow }} Presentation
 *   What of the words spoken now is to be marked on the page, and what the page is to scroll with.
 */

export class Presenter {
  #passages;
  #controls;
  #caption;
  #pointer = new Pointer();
  #demos;
  #explainer = null; // the one being spoken
  #isExploring = false; // the visitor has taken its demo over

  /**
   * @param {object} options
   * @param {ReadonlyMap<Explainer, import('../timing.js').Passage>} options.passages
   * @param {import('../player/explainer-controls.js').ExplainerControls} options.controls
   * @param {import('./caption.js').Caption} options.caption
   * @param {() => boolean} options.isNarratorOpen
   * @param {(startMs: number) => void} options.onExplain the visitor clicked a demo that has an explainer, which starts then
   * @param {() => void} options.onHandOver the visitor took over the demo being explained
   * @param {() => void} options.onDemoGeometryChange it is known where the demo being explained has drawn itself
   */
  constructor({ passages, controls, caption, isNarratorOpen, onExplain, onHandOver, onDemoGeometryChange }) {
    this.#passages = passages;
    this.#controls = controls;
    this.#caption = caption;

    const explainers = [...passages.keys()].filter(({ operatesDemo }) => operatesDemo);
    this.#demos = new Map(explainers.map((explainer) => {
      const demo = new Demo(explainer.subject, { ...statesAndPointsOf(explainer), mustBeQuiet: isNarratorOpen });

      demo.addEventListener('geometrychange', onDemoGeometryChange);
      demo.addEventListener('input', () => {
        this.#handOver(demo);
        onHandOver();
      });
      demo.addEventListener('explain', () => {
        // The visitor who explores the demo already has its explainer.
        if (explainer !== this.#explainer) onExplain(passages.get(explainer).startMs);
      });

      return [explainer, demo];
    }));
  }

  /** The passage of the explainer being spoken, or undefined. */
  get passage() {
    return this.#passages.get(this.#explainer);
  }

  /** Whether the visitor has taken over the demo being explained, which the narration waits for. */
  get isExploring() {
    return this.#isExploring;
  }

  /** Where the demo being explained has drawn what it shows; null until that is known, and without such a demo. */
  get demoRects() {
    return this.#demo?.rects ?? null;
  }

  /** Has every demo of the page stop playing by itself. */
  quietDemos() {
    for (const demo of this.#demos.values()) demo.quiet();
  }

  /**
   * Presents what is spoken now, or nothing when it is not part of an explainer.
   *
   * @param {SpokenNow} spokenNow
   * @returns {Presentation}
   */
  show(spokenNow) {
    const { explainer, point, state } = spokenNow;

    if (explainer !== this.#explainer) this.#changeTo(explainer);
    if (explainer === null) return { marked: spokenNow, followed: spokenNow };
    if (this.#isExploring) return { marked: NOTHING_SPOKEN, followed: NOTHING_SPOKEN };

    if (this.#demo) this.#demo.show(state, point);
    else this.#pointer.pointAt(point === null ? null : document.getElementById(point));

    // Last, to keep clear of what is pointed at now.
    this.#caption.show(spokenNow, this.passage.sentences.get(spokenNow.sentence));

    // The words of an explainer stand nowhere on the page.
    return { marked: NOTHING_SPOKEN, followed: spokenNow };
  }

  /**
   * Takes the demo back from the visitor, if the voice is still in its explainer. It is shown its state again with what
   * is spoken next.
   *
   * @param {SpokenNow} spokenNow
   */
  rejoin({ explainer }) {
    if (!this.#isExploring || explainer !== this.#explainer) return;

    this.#isExploring = false;
    this.#controls.takeBack();
  }

  get #demo() {
    return this.#demos.get(this.#explainer);
  }

  #changeTo(explainer) {
    this.#pointer.pointAt(null);
    this.#demo?.release({ restore: true }); // one the visitor took over is theirs already
    this.#isExploring = false;
    this.#explainer = explainer;

    this.#caption.hide();

    if (explainer === null || explainer.captionOnly) this.#controls.close();
    else this.#controls.open(explainer.title);
  }

  #handOver(demo) {
    this.#isExploring = true;
    this.#caption.hide();
    this.#controls.showHandOver(demo.label);

    // Shown a state again, the demo then saves the view that the visitor has made, and comes back to that one.
    demo.release({ restore: false });
  }
}
