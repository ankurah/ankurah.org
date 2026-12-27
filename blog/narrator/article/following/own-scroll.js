// The narrator's own scrolling of the page, one scroll at a time, which the visitor can take over at any moment.

const SHORTEST_MS = 320;
const LONGEST_MS = 1000;

// A smaller difference is the browser's rounding.
const DISPLACED_PX = 0.5;

export class OwnScroll {
  #onLanded;
  #onDisplaced;
  #position = window.scrollY; // where the page was last left, by a write of its own or as it was taken over
  #destination = null; // of the scroll under way
  #frame = null;

  /**
   * @param {object} options
   * @param {() => void} options.onLanded a scroll that took its time has arrived
   * @param {() => void} options.onDisplaced something else has moved the page, which ends a scroll, or keeps it from
   *   beginning
   */
  constructor({ onLanded, onDisplaced }) {
    this.#onLanded = onLanded;
    this.#onDisplaced = onDisplaced;
  }

  get isUnderway() {
    return this.#destination !== null;
  }

  /** How far the scroll under way has yet to go. */
  get remaining() {
    return this.#destination - window.scrollY;
  }

  /** Scrolls by a distance, in place of a scroll under way, unless something else has moved the page. */
  by(distance, { isInstant }) {
    this.cancel();

    if (this.#givesWay()) return;

    const start = window.scrollY;

    if (isInstant) {
      this.#put(start + distance);
      return;
    }

    this.#destination = start + distance;
    const duration = Math.min(Math.max(300 + 0.65 * Math.abs(distance), SHORTEST_MS), LONGEST_MS);
    let begun = null;

    const step = (now) => {
      if (this.#givesWay()) return;

      begun ??= now;
      const elapsed = Math.min((now - begun) / duration, 1);
      this.#put(start + distance * elapsed * elapsed * (3 - 2 * elapsed));

      if (elapsed < 1) {
        this.#frame = requestAnimationFrame(step);
        return;
      }

      this.#destination = null;
      this.#onLanded();
    };

    this.#frame = requestAnimationFrame(step);
  }

  /** Leaves the page where a scroll under way has brought it. */
  cancel() {
    cancelAnimationFrame(this.#frame);
    this.#destination = null;
  }

  /** Whether something else has moved the page since this was last asked. */
  noticeDisplacement() {
    const isDisplaced = Math.abs(window.scrollY - this.#position) >= DISPLACED_PX;

    if (isDisplaced) this.takePosition();

    return isDisplaced;
  }

  /** Takes the place where the page is now for its own, whatever has brought it there. */
  takePosition() {
    this.#position = window.scrollY;
  }

  /** Whether something else has moved the page. Asked before every write, which would hide that. */
  #givesWay() {
    if (!this.noticeDisplacement()) return false;

    this.cancel();
    this.#onDisplaced();

    return true;
  }

  #put(top) {
    window.scrollTo({ top, behavior: 'instant' });

    // Not `top`: the browser rounds it, and stops at the ends of the page.
    this.takePosition();
  }
}
