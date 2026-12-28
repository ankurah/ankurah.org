// The control bar: shows the state of the narration's sound, and passes the visitor's wishes on to it.

import { clock, timeInWords } from './clock.js';

const BACK_SECONDS = 15; // as the button's icon says
const SPEEDS = [0.85, 1, 1.25, 1.5, 2];

const LOADING = 'Loading audio…';
const FAILURE = "Couldn't load audio. Press Play to retry, or reload the page.";

// A jump within what has arrived makes the browser wait too, for a moment not worth telling.
const LOADING_NOTICE_DELAY_MS = 300;

// What the play button is called in each state of the playback; closed, the invitation's text names it.
const PLAY_LABELS = { closed: null, paused: 'Play', playing: 'Pause', ended: 'Replay from beginning' };

const BAR = `
  <button type="button" class="narration-play">
    <span class="narration-disc" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path class="play-icon" d="M7 5.4a1 1 0 0 1 1.53-.85l10.3 6.6a1 1 0 0 1 0 1.7l-10.3 6.6A1 1 0 0 1 7 18.6Z"/>
        <path class="pause-icon" d="M6 5h4v14H6zM14 5h4v14h-4z"/>
        <g class="replay-icon">
          <path d="M4.5 7A9 9 0 1 1 3.5 15M4.5 2V7H9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M10.5 8.5v7l5.5-3.5Z" fill="currentColor"/>
        </g>
      </svg>
    </span>
    <span class="narration-invitation">
      <span class="narration-title"></span><span class="narration-duration"></span>
      <span class="narration-hint"><span class="narration-scroll-hint"></span> <span><span class="narration-click">Click</span><span class="narration-tap">Tap</span> a sentence to jump.</span> <span>If paused, press Play to resume.</span></span>
    </span>
  </button>
  <button type="button" class="narration-skip-back" aria-label="Back ${BACK_SECONDS} seconds" title="Back ${BACK_SECONDS} seconds">
    <svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor"
         stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9 6.05A13 13 0 1 1 3 17M9 1.5v4.55h4.75"/>
      <path d="M9 14.25 12 12v10M22.5 12H17l-.5 4.65a4.45 4.45 0 0 1 2.9-1.05c2.15 0 3.6 1.3 3.6 3.2S21.5 22 19.35 22A4.2 4.2 0 0 1 16 20.5"/>
    </svg>
  </button>
  <div class="narration-time">
    <span class="narration-elapsed"><span></span></span>
    <input type="range" min="0" step="1" value="0" aria-label="Position in the narration"
           aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight"
           aria-description="Use Shift and the left or right arrow to move by sentence.">
    <span class="narration-total"></span>
    <span role="status"></span>
    <span class="narration-failure" role="alert"></span>
  </div>
  <span class="narration-speed"><select aria-label="Playback speed"></select></span>
  <button type="button" class="narration-close" aria-label="Close narration" title="Close narration">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
  </button>
`;

export class ControlBar {
  #sound;
  #timeline;
  #onSeek;
  #onDrag;
  #onDrop;
  #isDragging = false;
  #isAutoScrollOn;
  #onKeyboardClose;
  #element = document.createElement('div');
  #heading = null;
  #sectionLabel = document.createElement('span');
  #playButton;
  #shownPlayback;
  #title;
  #duration;
  #scrollHint;
  #skipBack;
  #elapsed;
  #shownSecond;
  #slider;
  #loading;
  #loadingTimer;
  #failure;
  #speed;

  /**
   * Puts a control bar before the player figure, which it replaces.
   *
   * @param {HTMLElement} figure
   * @param {object} options
   * @param {import('./sound.js').Sound} options.sound
   * @param {import('../timing.js').Timeline} options.timeline
   * @param {(ms: number) => void} options.onSeek the visitor has chosen a position
   * @param {(ms: number) => void} options.onDrag the slider is at a position, and the visitor may still hold it
   * @param {() => void} options.onDrop the visitor has let go of the slider
   * @param {Element} options.autoScrollControl
   * @param {() => boolean} options.isAutoScrollOn
   * @param {import('./explainer-controls.js').ExplainerControls | null} options.explainerControls null on a post without
   *   explainers
   * @param {() => void} options.onKeyboardClose the bar was closed by keyboard and has gone out of view, so the
   *   keyboard focus needs another place
   */
  constructor(figure, { sound, timeline, onSeek, onDrag, onDrop, autoScrollControl, isAutoScrollOn, explainerControls, onKeyboardClose }) {
    this.#sound = sound;
    this.#timeline = timeline;
    this.#onSeek = onSeek;
    this.#onDrag = onDrag;
    this.#onDrop = onDrop;
    this.#isAutoScrollOn = isAutoScrollOn;
    this.#onKeyboardClose = onKeyboardClose;

    this.#build(autoScrollControl, explainerControls);
    this.#listenToSound();

    this.#showOpen();
    this.#showWaiting();
    this.#showSpeed();
    this.#showPosition();

    figure.before(this.#element);
    this.#sectionLabel.className = 'narration-section-label';
    this.#sectionLabel.setAttribute('aria-hidden', 'true');
    this.#sectionLabel.hidden = true;
    this.#element.append(this.#sectionLabel);
    window.addEventListener('scroll', () => this.#placeHeading(), { passive: true });
    window.addEventListener('resize', () => this.#placeHeading());

    // The native controls are gone, and would take the keyboard focus with them.
    if (figure.contains(document.activeElement)) this.#focusPlay();
  }

  /** Both the invitation and the playback controls stick to the top as the page scrolls. */
  get reservedHeight() {
    return this.#element.offsetHeight + (this.#sectionLabel.offsetHeight || 0);
  }

  /** Keep the section in view while the presenter speaks off the page. */
  showHeading(heading) {
    if (this.#heading === heading) return;
    this.#heading?.removeAttribute('data-narration-heading');
    this.#heading = heading;
    heading?.setAttribute('data-narration-heading', '');
    this.#sectionLabel.textContent = heading?.textContent.trim() ?? '';
    this.#sectionLabel.hidden = true;
    this.#placeHeading();
  }

  #placeHeading() {
    if (!this.#heading) return;
    const { top } = this.#heading.getBoundingClientRect();
    const visible = top >= this.#element.getBoundingClientRect().bottom && top < window.innerHeight;
    if (visible !== this.#sectionLabel.hidden) this.#sectionLabel.hidden = visible;
  }

  /** Has the slider take the keyboard focus, or the play button while a failure is told in the slider's place. */
  focusSlider() {
    if (this.#sound.hasFailed) this.#focusPlay();
    else this.#slider.focus({ preventScroll: true });
  }

  #build(autoScrollControl, explainerControls) {
    this.#element.className = 'narration-bar';
    this.#element.setAttribute('role', 'group');
    this.#element.setAttribute('aria-label', 'Narration');
    this.#element.innerHTML = BAR;

    this.#playButton = this.#element.querySelector('.narration-play');
    this.#playButton.addEventListener('click', () => (this.#sound.isPlaying ? this.#sound.pause() : this.#sound.play()));
    this.#title = this.#element.querySelector('.narration-title');
    this.#duration = this.#element.querySelector('.narration-duration');
    this.#scrollHint = this.#element.querySelector('.narration-scroll-hint');

    this.#skipBack = this.#element.querySelector('.narration-skip-back');
    this.#skipBack.addEventListener('click', () => {
      this.#onSeek(this.#sound.positionMs - BACK_SECONDS * 1000);
    });

    this.#buildTime();

    this.#speed = this.#element.querySelector('select');
    this.#speed.append(...SPEEDS.map(speedOption));
    this.#speed.addEventListener('change', () => { this.#sound.speed = Number(this.#speed.value); });
    this.#element.querySelector('.narration-speed').after(autoScrollControl);

    if (explainerControls !== null) {
      this.#element.querySelector('.narration-time').after(explainerControls.element);
      autoScrollControl.after(explainerControls.resume);
    }

    this.#element.querySelector('.narration-close').addEventListener('click', (event) => this.#close(event));
  }

  #buildTime() {
    const { durationMs } = this.#sound;
    const total = clock(durationMs);

    this.#element.querySelector('.narration-total').textContent = total;

    // Keeps the elapsed time as wide as the total, so that the slider does not shrink as its digits grow.
    const elapsed = this.#element.querySelector('.narration-elapsed');
    elapsed.dataset.total = total;
    this.#elapsed = elapsed.querySelector('span');

    this.#slider = this.#element.querySelector('input');
    this.#slider.max = String(Math.floor(durationMs / 1000));
    this.#slider.addEventListener('input', () => {
      this.#isDragging = true;
      this.#onDrag(this.#sliderMs);
    });
    // A slider that is let go where it was taken sends no change.
    for (const type of ['change', 'pointerup', 'pointercancel', 'blur']) this.#slider.addEventListener(type, () => this.#drop());
    this.#slider.addEventListener('keydown', (event) => this.#moveBySentence(event));

    this.#loading = this.#element.querySelector('.narration-time [role="status"]');
    this.#failure = this.#element.querySelector('.narration-failure');
  }

  #listenToSound() {
    this.#sound.addEventListener('openchange', () => this.#showOpen());
    this.#sound.addEventListener('playingchange', () => this.#showPlayback());
    this.#sound.addEventListener('waitingchange', () => this.#showWaiting());
    this.#sound.addEventListener('failurechange', () => this.#showFailure());
    this.#sound.addEventListener('speedchange', () => this.#showSpeed());

    this.#sound.addEventListener('positionchange', () => {
      this.#showPosition();
      this.#showPlayback(); // a seek leaves the end
    });
  }

  #drop() {
    if (!this.#isDragging) return;

    // A voice that is playing has gone on while the slider was held.
    if (secondOf(this.#sound.positionMs) !== secondOf(this.#sliderMs)) this.#onDrag(this.#sliderMs);

    this.#isDragging = false;
    this.#onDrop();
  }

  get #sliderMs() {
    return Number(this.#slider.value) * 1000;
  }

  /** Shift with an arrow key moves by sentence, where the arrow alone moves the slider by a second. */
  #moveBySentence(event) {
    const { key, shiftKey, altKey, ctrlKey, metaKey } = event;

    if (!shiftKey || altKey || ctrlKey || metaKey || (key !== 'ArrowLeft' && key !== 'ArrowRight')) return;

    event.preventDefault();

    const { positionMs } = this.#sound;
    const startMs = key === 'ArrowLeft'
      ? this.#timeline.previousSentenceStart(positionMs)
      : this.#timeline.nextSentenceStart(positionMs);

    if (startMs !== undefined) this.#onSeek(startMs);
  }

  #close({ detail: pointerClicks }) {
    this.#sound.stop();

    // The close button disappears, and the keyboard focus with it. After a pointer's click it is not missed, and on
    // the play button a press of the space bar, meant to scroll, would start the voice again.
    if (pointerClicks > 0) return;

    // The bar can be out of sight above the story or past its end.
    if (this.#isInView()) this.#focusPlay();
    else this.#onKeyboardClose();
  }

  #isInView() {
    const { top, bottom } = this.#element.getBoundingClientRect();

    return top >= 0 && bottom <= window.innerHeight;
  }

  #focusPlay() {
    this.#playButton.focus({ preventScroll: true });
  }

  #showOpen() {
    this.#element.toggleAttribute('data-open', this.#sound.isOpen);

    if (!this.#sound.isOpen) this.#showInvitation();

    this.#showPlayback();
  }

  /** Invites to listen from the beginning, or from where the visitor closed the bar. */
  #showInvitation() {
    const { positionMs, durationMs, hasEnded } = this.#sound;
    const resumes = positionMs >= 1000 && !hasEnded;

    this.#title.textContent = resumes ? `Resume from ${clock(positionMs)}` : 'Listen to this post';
    this.#duration.textContent = clock(durationMs);
    this.#duration.hidden = resumes;
    this.#scrollHint.textContent = this.#isAutoScrollOn() ? 'The page scrolls as you listen.' : 'Auto-scroll is off.';
  }

  /** Shows on the play button what a press does. */
  #showPlayback() {
    const playback = this.#playback();

    // The position changes with every frame, the playback hardly ever.
    if (playback === this.#shownPlayback) return;

    this.#shownPlayback = playback;
    this.#playButton.dataset.playback = playback;

    const label = PLAY_LABELS[playback];

    if (label === null) this.#playButton.removeAttribute('aria-label');
    else this.#playButton.setAttribute('aria-label', label);
  }

  /** @returns {keyof typeof PLAY_LABELS} */
  #playback() {
    const { isOpen, isPlaying, hasEnded } = this.#sound;

    if (!isOpen) return 'closed';
    if (isPlaying) return 'playing';

    return hasEnded ? 'ended' : 'paused';
  }

  #showWaiting() {
    clearTimeout(this.#loadingTimer);

    if (this.#sound.isWaiting) this.#loadingTimer = setTimeout(() => { this.#loading.textContent = LOADING; }, LOADING_NOTICE_DELAY_MS);
    else this.#loading.textContent = '';
  }

  #showFailure() {
    // The message takes the slider's place, and would take the keyboard focus with it.
    if (this.#sound.hasFailed && document.activeElement === this.#slider) this.#focusPlay();

    this.#failure.textContent = this.#sound.hasFailed ? FAILURE : '';
  }

  #showSpeed() {
    const { speed } = this.#sound;
    const options = [...this.#speed.children];

    // The native player offers speeds that the bar does not list.
    if (!options.some(({ value }) => Number(value) === speed)) {
      const faster = options.find(({ value }) => Number(value) > speed);
      this.#speed.insertBefore(speedOption(speed), faster ?? null);
    }

    this.#speed.value = String(speed);
  }

  #showPosition() {
    const { positionMs, durationMs } = this.#sound;

    // Disabled, the button would lose the keyboard focus. With it, a press at the beginning does nothing.
    this.#skipBack.disabled = positionMs === 0 && document.activeElement !== this.#skipBack;

    // The slider stays under the visitor's hand, and the clock with it, while the voice goes on.
    const shownMs = this.#isDragging ? this.#sliderMs : positionMs;
    const second = secondOf(shownMs);

    // The position changes with every frame, the second hardly ever.
    if (second === this.#shownSecond) return;

    this.#shownSecond = second;
    this.#elapsed.textContent = clock(shownMs);
    this.#slider.value = String(second);
    this.#slider.setAttribute('aria-valuetext', `${timeInWords(shownMs)} of ${timeInWords(durationMs)}`);
    this.#slider.style.setProperty('--played', `${(100 * second) / Number(this.#slider.max)}%`);
  }
}

function secondOf(ms) {
  return Math.floor(ms / 1000);
}

function speedOption(speed) {
  const option = document.createElement('option');
  option.value = String(speed);
  option.textContent = `${speed}×`;

  return option;
}
