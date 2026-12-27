// Tells when the visitor scrolls, and when that has come to rest.

// For browsers that do not send scrollend, and for input that moves nothing.
const QUIET_MS = 180;

const SCROLLING_KEYS = ['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '];
const KEY_CONTROL_SELECTOR = 'button, input, select, textarea, [contenteditable]';

export class VisitorScroll {
  #onBegin;
  #onSettle;
  #isUnderway = false;
  #hasMoved = false;
  #isHeld = { finger: false, scrollbar: false };
  #quiet;

  /**
   * @param {object} options
   * @param {() => void} options.onBegin the visitor scrolls, or does what a scroll begins with
   * @param {(hasMoved: boolean) => void} options.onSettle that is over
   */
  constructor({ onBegin, onSettle }) {
    this.#onBegin = onBegin;
    this.#onSettle = onSettle;

    const listen = (type, listener) => window.addEventListener(type, listener, { passive: true });

    listen('wheel', ({ deltaY, ctrlKey }) => {
      if (deltaY !== 0 && !ctrlKey) this.#goOn(); // with Ctrl it zooms
    });
    listen('keydown', ({ key, target, defaultPrevented }) => {
      if (SCROLLING_KEYS.includes(key) && !defaultPrevented && !target.closest?.(KEY_CONTROL_SELECTOR)) this.#goOn();
    });

    listen('touchmove', ({ target }) => {
      if (!target.closest?.('input')) this.#hold('finger'); // a finger on the slider moves the voice
    });
    for (const type of ['touchend', 'touchcancel']) {
      listen(type, ({ touches }) => {
        if (touches.length === 0) this.#release('finger');
      });
    }

    listen('pointerdown', ({ clientX }) => {
      const { clientLeft, clientWidth } = document.documentElement;

      if (clientX < clientLeft || clientX >= clientLeft + clientWidth) this.#hold('scrollbar');
    });
    for (const type of ['pointerup', 'pointercancel', 'blur']) listen(type, () => this.#release('scrollbar'));

    // Before the page has moved, it is an earlier scroll that ends.
    listen('scrollend', () => {
      if (this.#hasMoved) this.#settle();
    });
  }

  get isUnderway() {
    return this.#isUnderway;
  }

  /** The page has moved, and it was not the narrator. */
  moved() {
    this.#hasMoved = true;
    this.#goOn();
  }

  /** Takes a scroll that is not over as if it had not been. */
  forget() {
    clearTimeout(this.#quiet);
    this.#isUnderway = false;
    this.#hasMoved = false;
  }

  #goOn() {
    clearTimeout(this.#quiet);
    this.#quiet = setTimeout(() => this.#settle(), QUIET_MS);

    if (this.#isUnderway) return;

    this.#isUnderway = true;
    this.#onBegin();
  }

  #hold(by) {
    this.#isHeld[by] = true;
    this.#goOn();
  }

  #release(by) {
    if (!this.#isHeld[by]) return;

    this.#isHeld[by] = false;

    // The page may run on after a finger has left it.
    if (this.#isUnderway) this.#goOn();
  }

  #settle() {
    if (!this.#isUnderway || this.#isHeld.finger || this.#isHeld.scrollbar) return;

    const hasMoved = this.#hasMoved;
    this.forget();
    this.#onSettle(hasMoved);
  }
}
