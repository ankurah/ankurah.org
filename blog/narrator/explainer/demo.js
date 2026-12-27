// A demo: an interactive figure in an iframe that can show named states while the narration explains them. The two
// talk by messages, so they need not share an origin. A message is an object whose `narration` says what it means.

/**
 * @typedef {{ top: number, bottom: number, left: number, right: number }} Rect
 * @typedef {{ plot: Rect, pointed: Rect | null }} DemoRects the part of a demo to keep in view, and the part pointed at
 */

// A demo that takes longer to draw what it is asked for is looked at as a whole until then.
const ANSWER_LIMIT_MS = 250;

/**
 * Says what has happened with these events:
 * `geometrychange` (the demo has said where to look for what it was asked to show, or has not said in time: see `rects`),
 * `input` (the visitor used one of its controls while it was shown a state), and
 * `explain` (the visitor clicked its drawing at another time).
 */
export class Demo extends EventTarget {
  #frame;
  #neededNames;
  #mustBeQuiet;
  #isReady = false; // the page in the frame has said that it can show all that is needed
  #wanted = null; // the state and point to show, from the first show until the release
  #label = null;
  #rects = null; // of what it was asked for last, in the frame's viewport, once it has answered
  #answerLimit = null; // while its answer is waited for

  /**
   * @param {HTMLIFrameElement} frame
   * @param {object} options
   * @param {string[]} options.states all it will be asked to show
   * @param {string[]} options.points all it will be asked to point at
   * @param {() => boolean} options.mustBeQuiet whether a page that has just loaded may not play by itself
   */
  constructor(frame, { states, points, mustBeQuiet }) {
    super();
    this.#frame = frame;
    this.#neededNames = { states, points };
    this.#mustBeQuiet = mustBeQuiet;

    window.addEventListener('message', ({ source, data }) => {
      // A frame that is off the page has no window, and a message whose window is gone has no source.
      if (source !== null && source === frame.contentWindow) this.#receive(data);
    });
    frame.addEventListener('load', () => this.#loaded());

    // Another size moves what the demo has drawn, and only the demo knows where to.
    new ResizeObserver(() => this.#askToShow()).observe(frame);
  }

  /** The demo's own words for what it shows, or null until it has said them. */
  get label() {
    return this.#label;
  }

  /**
   * Where the demo has drawn what it was asked for, in the viewport of this page. The whole frame stands in for a demo
   * that has not answered in time.
   *
   * @returns {DemoRects | null} null while the answer is waited for, when nothing was asked for, and for a frame that is
   *   off the page
   */
  get rects() {
    if (this.#wanted === null || this.#answerLimit !== null || !this.#frame.isConnected) return null;
    if (this.#rects === null) return { plot: this.#frame.getBoundingClientRect(), pointed: null };

    const { plot, pointed } = this.#rects;

    return { plot: this.#inThisViewport(plot), pointed: pointed && this.#inThisViewport(pointed) };
  }

  /** Has the demo stop playing by itself. It answers that it is ready, if it can be narrated. */
  quiet() {
    this.#send({ narration: 'quiet' });
  }

  /** Has the demo show a state and point at a part of it, as soon as it is ready. */
  show(state, point) {
    if (this.#wanted?.state === state && this.#wanted.point === point) return;

    this.#wanted = { state, point };
    this.#label = null;
    this.#askToShow();
  }

  /** Gives the demo back to the visitor: with `restore` as they had left it, else as it is. */
  release({ restore }) {
    if (this.#wanted === null) return;

    if (this.#isOperated) this.#send({ narration: 'release', restore });

    this.#wanted = null;
    this.#label = null;
    this.#forgetRects();
  }

  /** Whether it is told what to show: something is wanted of it, and it can. */
  get #isOperated() {
    return this.#isReady && this.#wanted !== null;
  }

  #askToShow() {
    if (this.#wanted === null) return;

    // What it has drawn until now may stand elsewhere in a moment.
    this.#forgetRects();
    this.#answerLimit = setTimeout(() => this.#geometryChanged(null), ANSWER_LIMIT_MS);

    this.#sendWanted();
  }

  #sendWanted() {
    if (this.#isOperated) this.#send({ narration: 'show', ...this.#wanted });
  }

  #forgetRects() {
    clearTimeout(this.#answerLimit);
    this.#answerLimit = null;
    this.#rects = null;
  }

  #geometryChanged(rects) {
    this.#forgetRects();
    this.#rects = rects;
    this.#say('geometrychange');
  }

  #loaded() {
    this.#isReady = false;
    this.#label = null;
    this.#askToShow();

    if (this.#mustBeQuiet()) this.quiet();
  }

  #receive(data) {
    switch (data?.narration) {
      case 'ready':
        this.#becomeReady(data);
        break;
      case 'shown':
        this.#shown(data);
        break;
      case 'input':
        if (this.#isOperated) this.#say('input');
        break;
      case 'explain':
        if (this.#wanted === null) this.#say('explain');
        break;
    }
  }

  /** A demo that lacks a name is not operated at all: half an explanation would leave it in a state nobody speaks of. */
  #becomeReady({ states, points }) {
    const knows = (names, needed) => Array.isArray(names) && needed.every((name) => names.includes(name));

    if (this.#isReady || !knows(states, this.#neededNames.states) || !knows(points, this.#neededNames.points)) return;

    this.#isReady = true;
    this.#sendWanted();
  }

  #shown({ state, point, label, plot, pointed }) {
    // An answer may arrive after the voice has moved on, or from the page that the frame held before.
    if (!this.#isOperated || this.#wanted.state !== state || this.#wanted.point !== point) return;
    if (!isRect(plot) || (pointed !== null && !isRect(pointed))) return;

    this.#label = typeof label === 'string' ? label : null;
    this.#geometryChanged({ plot, pointed });
  }

  #inThisViewport({ top, bottom, left, right }) {
    const frame = this.#frame.getBoundingClientRect();
    const x = frame.left + this.#frame.clientLeft;
    const y = frame.top + this.#frame.clientTop;

    return { top: y + top, bottom: y + bottom, left: x + left, right: x + right };
  }

  #send(message) {
    this.#frame.contentWindow?.postMessage(message, '*');
  }

  #say(type) {
    this.dispatchEvent(new Event(type));
  }
}

/** Whether a demo has sent usable edges, and not something that no page can be scrolled to. */
function isRect(rect) {
  const { top, bottom, left, right } = rect ?? {};

  return [top, bottom, left, right].every(Number.isFinite) && top <= bottom && left <= right;
}
