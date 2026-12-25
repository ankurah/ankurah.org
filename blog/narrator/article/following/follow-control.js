// The control of the page's scrolling: a switch, and in the same place the way back to the voice for a
// visitor who has strayed.

const CONTROL = `
  <button type="button" role="switch" aria-label="Auto-scroll">Auto-scroll</button>
  <button type="button" class="narration-show-current"></button>
`;

export class FollowControl {
  #element = document.createElement('span');
  #switch;
  #showCurrentButton;
  #shown = {};

  /**
   * @param {object} options
   * @param {() => void} options.onSwitch
   * @param {() => void} options.onShowCurrent
   */
  constructor({ onSwitch, onShowCurrent }) {
    this.#element.className = 'narration-following';
    this.#element.innerHTML = CONTROL;
    [this.#switch, this.#showCurrentButton] = this.#element.children;

    this.#switch.addEventListener('click', onSwitch);
    this.#showCurrentButton.addEventListener('click', onShowCurrent);
  }

  get element() {
    return this.#element;
  }

  /**
   * @param {object} following
   * @param {boolean} following.isOn
   * @param {boolean} following.offersShowCurrent
   * @param {boolean} following.isExplaining whether the way back leads to a subject, and not to a sentence
   */
  show(following) {
    const { isOn, offersShowCurrent, isExplaining } = following;

    // It is told with every word, and hardly ever changes.
    if (Object.keys(following).every((key) => following[key] === this.#shown[key])) return;

    this.#shown = following;
    this.#switch.setAttribute('aria-checked', String(isOn));
    this.#nameShowCurrent(isExplaining ? 'Show example' : 'Show sentence');

    const [offered, other] = offersShowCurrent ? [this.#showCurrentButton, this.#switch] : [this.#switch, this.#showCurrentButton];
    const hadFocus = document.activeElement === other;

    // Hidden this way, a button keeps its space, so the bar never changes its height under the visitor's eyes.
    offered.style.visibility = '';
    other.style.visibility = 'hidden';

    // A button that disappears would take the keyboard focus with it, and one still hidden could not receive it.
    if (hadFocus) offered.focus({ preventScroll: true });
  }

  #nameShowCurrent(name) {
    this.#showCurrentButton.textContent = name;
    this.#showCurrentButton.setAttribute('aria-label', `${name} and resume auto-scroll`);
  }
}
