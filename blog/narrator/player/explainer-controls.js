// What the bar offers for explainers: captions, the way past one, and the way back into one whose demo the visitor has
// taken over. Also tells a screen reader, once, what is being explained.

const CAPTIONS = `
  <span class="narration-announcement" role="status"></span>
  <button type="button" class="narration-captions" aria-label="Captions for explanations">
    <span class="narration-cc" aria-hidden="true">CC</span><span class="narration-captions-word">Captions</span>
  </button>
  <button type="button" class="narration-skip" aria-label="Skip explanation" title="Skip explanation" hidden>
    <svg viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><path d="M4 3.8a.7.7 0 0 1 1.1-.6l8.1 6.2a.75.75 0 0 1 0 1.2l-8.1 6.2a.7.7 0 0 1-1.1-.6Z"/><rect x="15" y="3" width="1.8" height="14" rx=".9"/></svg>
  </button>
`;

export class ExplainerControls {
  #element = document.createElement('div');
  #announcement;
  #captions;
  #hasCaptions;
  #skip;
  #resume = document.createElement('button');
  #resumeLabel;
  #returnFocus;
  #title;

  /**
   * @param {object} options
   * @param {() => boolean} options.hasCaptions whether captions are switched on
   * @param {() => void} options.onCaptions the visitor switches captions on, or off again
   * @param {() => void} options.onSkip
   * @param {() => void} options.onResume
   * @param {() => void} options.returnFocus a control is about to disappear with the keyboard focus
   */
  constructor({ hasCaptions, onCaptions, onSkip, onResume, returnFocus }) {
    this.#hasCaptions = hasCaptions;
    this.#returnFocus = returnFocus;

    this.#element.className = 'narration-explainer';
    this.#element.innerHTML = CAPTIONS;
    this.#announcement = this.#element.querySelector('[role="status"]');
    this.#captions = this.#element.querySelector('.narration-captions');
    this.#skip = this.#element.querySelector('.narration-skip');

    this.#resume.type = 'button';
    this.#resume.className = 'narration-resume';
    this.#resume.hidden = true;

    this.#captions.addEventListener('click', () => {
      onCaptions();
      this.#showCaptionsState();
    });
    onPress(this.#skip, onSkip);
    onPress(this.#resume, onResume);

    this.#showCaptionsState();

    // Shown, or in a bar of another width, it may have room for another wording.
    new ResizeObserver(() => this.#fitResume()).observe(this.#resume);
  }

  /** Stands in the bar all the time, on a post that has explainers. */
  get element() {
    return this.#element;
  }

  /** Takes the place of the bar's other settings while the visitor has a demo. */
  get resume() {
    return this.#resume;
  }

  /** An explainer has begun. */
  open(title) {
    this.#title = title;
    this.#hideResume();
    this.#skip.hidden = false;
    this.#announcement.textContent = title;
  }

  close() {
    this.#hideResume();
    this.#hide(this.#skip);
    this.#announcement.textContent = '';
  }

  /** Offers the way back. `label` is the demo's own for where the narration left it, or null. */
  showHandOver(label) {
    this.#resumeLabel = `Resume ${label ?? 'the explanation'}`;

    const message = `Narration paused. ${this.#resumeLabel}`;
    this.#resume.setAttribute('aria-label', message);
    this.#resume.title = message;
    this.#resume.hidden = false;
    this.#fitResume();
    this.#announcement.textContent = message;
  }

  /** The narration has gone back into the explainer. */
  takeBack() {
    this.#hideResume();
    this.#announcement.textContent = this.#title;
  }

  #showCaptionsState() {
    const isOn = this.#hasCaptions();
    this.#captions.setAttribute('aria-pressed', String(isOn));
    this.#captions.title = `${isOn ? 'Hide' : 'Show'} explanation captions`;
  }

  /** Writes the demo's own words, if there is room for them. */
  #fitResume() {
    this.#writeResume(this.#resumeLabel);

    if (this.#resume.scrollHeight > this.#resume.clientHeight) this.#writeResume('Resume explanation');
  }

  #writeResume(label) {
    const action = document.createElement('span');
    action.textContent = label;
    this.#resume.replaceChildren('Narration paused. ', action);
  }

  #hideResume() {
    this.#hide(this.#resume);
  }

  #hide(button) {
    if (document.activeElement === button) this.#returnFocus();

    button.hidden = true;
  }
}

/** After a pointer's click the focus is not kept, to be handed on: the keys meant to scroll the page would operate its new control. */
function onPress(button, act) {
  button.addEventListener('click', ({ detail: pointerClicks }) => {
    if (pointerClicks > 0) button.blur();

    act();
  });
}
