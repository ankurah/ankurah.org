import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { Event as DomEvent, parseHTML } from 'linkedom';

import { ControlBar } from './bar.js';

const LOADING = 'Loading audio…';
const FAILURE = "Couldn't load audio. Press Play to retry, or reload the page.";

/** Sentences that start at 0, 10 and 30 seconds. */
const TIMELINE = {
  previousSentenceStart: (ms) => ({ 10_000: 0, 30_000: 10_000 })[ms],
  nextSentenceStart: (ms) => ({ 0: 10_000, 10_000: 30_000 })[ms],
};

let sound;
let bar;
let isAutoScrollOn;
let keyboardCloses;
let focused;

/** A sound that only notes what it is asked for, and changes when a test says so. */
class FakeSound extends EventTarget {
  durationMs = 60_000;
  positionMs = 0;
  speed = 1;
  isPlaying = false;
  isWaiting = false;
  isOpen = false;
  hasEnded = false;
  hasFailed = false;
  asked = [];

  play() {
    this.asked.push('play');
  }

  pause() {
    this.asked.push('pause');
  }

  stop() {
    this.asked.push('stop');
  }

  change(type, state) {
    Object.assign(this, state);
    this.dispatchEvent(new Event(type));
  }
}

function elementNamed(className) {
  return Object.assign(document.createElement('div'), { className });
}

function makeBar({ explainerControls = { element: elementNamed('explainer'), resume: elementNamed('resume') } } = {}) {
  bar = new ControlBar(document.querySelector('figure'), {
    sound,
    timeline: TIMELINE,
    onSeek: (ms) => sound.asked.push(ms),
    onDrag: (ms) => sound.asked.push(`drag to ${ms}`),
    onDrop: () => sound.asked.push('drop'),
    autoScrollControl: elementNamed('auto-scroll'),
    isAutoScrollOn: () => isAutoScrollOn,
    explainerControls,
    onKeyboardClose: () => { keyboardCloses += 1; },
  });
}

function makeOpenBar() {
  makeBar();
  sound.change('openchange', { isOpen: true });
}

function barElement() {
  return document.querySelector('.narration-bar');
}

function control(name) {
  return barElement().querySelector(`.narration-${name}`);
}

function controlNames() {
  return [...barElement().children].map((element) => element.className);
}

function slider() {
  return barElement().querySelector('input');
}

/** What the play button shows and is called: the playback, which selects its icon, and the label that stands in for its text. */
function playButtonState() {
  return [control('play').dataset.playback, control('play').getAttribute('aria-label')];
}

function invitation() {
  return [control('title').textContent, control('duration').hidden ? null : control('duration').textContent];
}

function press(element, key, modifiers) {
  const event = Object.assign(new DomEvent('keydown', { cancelable: true }), { key, ...modifiers });
  element.dispatchEvent(event);

  return event;
}

function speedsOffered() {
  return [...barElement().querySelectorAll('option')].map(({ textContent }) => textContent);
}

function click(button, detail) {
  button.dispatchEvent(Object.assign(new DomEvent('click'), { detail }));
}

beforeEach(() => {
  const { document, HTMLElement } = parseHTML(`
    <article><div class="story">
      <figure><audio></audio><figcaption>Listen</figcaption></figure><h2>First</h2>
    </div></article>`);
  globalThis.document = document;

  // linkedom's select cannot be set, and it has no keyboard focus.
  Object.defineProperty(Object.getPrototypeOf(document.createElement('select')), 'value', { value: '', writable: true, configurable: true });
  focused = { element: null, options: null };
  Object.defineProperty(document, 'activeElement', { get: () => focused.element });
  HTMLElement.prototype.focus = function (options) { focused = { element: this, options }; };

  sound = new FakeSound();
  isAutoScrollOn = true;
  keyboardCloses = 0;
  globalThis.window = Object.assign(new EventTarget(), { innerHeight: 800 });
});

afterEach(() => {
  delete globalThis.document;
  delete globalThis.window;
});

describe('the bar', () => {
  test('stands before the figure', () => {
    makeBar();

    expect(document.querySelector('.story').firstElementChild).toBe(barElement());
    expect(barElement().nextElementSibling.localName).toBe('figure');
  });

  test('has its controls in reading order, with those of explainers after the time, and the way back into one beside auto-scroll', () => {
    makeBar();

    expect(controlNames()).toEqual([
      'narration-play', 'narration-skip-back', 'narration-time', 'explainer', 'narration-speed', 'auto-scroll', 'resume', 'narration-close', 'narration-section-label',
    ]);
  });

  test('on a post without explainers has none of their controls', () => {
    makeBar({ explainerControls: null });

    expect(controlNames()).toEqual([
      'narration-play', 'narration-skip-back', 'narration-time', 'narration-speed', 'auto-scroll', 'narration-close', 'narration-section-label',
    ]);
  });

  test('shows from the beginning what the sound was already doing', () => {
    Object.assign(sound, { isPlaying: true, isOpen: true, positionMs: 12_000, speed: 1.5 });
    makeBar();

    expect(playButtonState()).toEqual(['playing', 'Pause']);
    expect(barElement().hasAttribute('data-open')).toBe(true);
    expect(control('elapsed').textContent).toBe('0:12');
    expect(barElement().querySelector('select').value).toBe('1.5');
  });

  test('takes the keyboard focus from the native controls it replaces, without scrolling', () => {
    focused.element = document.querySelector('audio');
    makeBar();

    expect(focused.element).toBe(control('play'));
    expect(focused.options).toEqual({ preventScroll: true });
  });

  test('takes no focus that is elsewhere on the page', () => {
    focused.element = document.querySelector('h2');
    makeBar();

    expect(focused.element).toBe(document.querySelector('h2'));
  });

  test('reserves the same height for the invitation and the open controls', () => {
    makeBar();
    Object.defineProperty(barElement(), 'offsetHeight', { value: 72 });
    barElement().getBoundingClientRect = () => ({ top: 200, bottom: 272 });
    expect(bar.reservedHeight).toBe(72);

    sound.change('openchange', { isOpen: true });
    expect(bar.reservedHeight).toBe(72);
  });

  test.each([
    ['the slider', () => slider(), 'Position in the narration'],
    ['the button that goes back', () => control('skip-back'), 'Back 15 seconds'],
    ['the speed list', () => barElement().querySelector('select'), 'Playback speed'],
    ['the close button', () => control('close'), 'Close narration'],
  ])('gives %s, which has no text of its own, a name', (_, find, name) => {
    makeBar();

    expect(find().getAttribute('aria-label')).toBe(name);
  });

  test('is a named group, whose notices are there to be announced from the beginning', () => {
    makeBar();
    const notices = [...barElement().querySelectorAll('[role="status"], [role="alert"]')];

    expect([barElement().getAttribute('role'), barElement().getAttribute('aria-label')]).toEqual(['group', 'Narration']);
    expect(notices.map(({ hidden, textContent }) => [hidden, textContent])).toEqual([[false, ''], [false, '']]);
  });
});

describe('the invitation', () => {
  test('stands in the bar until the narration is opened, and names the play button by its text', () => {
    makeBar();

    expect(barElement().hasAttribute('data-open')).toBe(false);
    expect(invitation()).toEqual(['Listen to this post', '1:00']);
    expect(playButtonState()).toEqual(['closed', null]);

    control('play').click();
    expect(sound.asked).toEqual(['play']);

    sound.change('openchange', { isOpen: true });
    expect(barElement().hasAttribute('data-open')).toBe(true);
    expect(playButtonState()).toEqual(['paused', 'Play']);
  });

  test.each([
    ['to resume from the time closed at, without the total', { positionMs: 23_400 }, ['Resume from 0:23', null]],
    ['to resume after a whole second', { positionMs: 1000 }, ['Resume from 0:01', null]],
    ['to listen after closing in the first second', { positionMs: 999 }, ['Listen to this post', '1:00']],
    ['to listen after closing at the end', { positionMs: 60_000, hasEnded: true }, ['Listen to this post', '1:00']],
  ])('is %s', (_, state, expected) => {
    sound.isOpen = true;
    makeBar();
    sound.change('openchange', { isOpen: false, ...state });

    expect(invitation()).toEqual(expected);
    expect(playButtonState()).toEqual(['closed', null]);
  });

  test('has the total again when the narration is closed at the end after it was closed on the way', () => {
    makeOpenBar();
    sound.change('openchange', { isOpen: false, positionMs: 23_400 });
    sound.change('openchange', { isOpen: true });
    sound.change('openchange', { isOpen: false, positionMs: 60_000, hasEnded: true });

    expect(invitation()).toEqual(['Listen to this post', '1:00']);
  });

  test('says that the page scrolls only while auto-scroll is on', () => {
    makeOpenBar();
    const closeAndRead = () => {
      sound.change('openchange', { isOpen: false });
      return control('scroll-hint').textContent;
    };
    expect(closeAndRead()).toBe('The page scrolls as you listen.');

    isAutoScrollOn = false;
    sound.change('openchange', { isOpen: true });
    expect(closeAndRead()).toBe('Auto-scroll is off.');
  });

  test('says what a click on a sentence does', () => {
    makeBar();

    expect(control('hint').textContent).toEndWith('ClickTap a sentence to jump. If paused, press Play to resume.');
  });
});

describe('playing', () => {
  beforeEach(() => makeOpenBar());

  test('and pausing are one button, whose icon and label say which', () => {
    control('play').click();
    sound.change('playingchange', { isPlaying: true });
    expect(playButtonState()).toEqual(['playing', 'Pause']);

    control('play').click();
    sound.change('playingchange', { isPlaying: false });
    expect(playButtonState()).toEqual(['paused', 'Play']);

    expect(sound.asked).toEqual(['play', 'pause']);
  });

  test('is offered as a replay at the end, which plays from the beginning', () => {
    sound.change('playingchange', { isPlaying: false, hasEnded: true, positionMs: 60_000 });
    expect(playButtonState()).toEqual(['ended', 'Replay from beginning']);

    sound.play = () => sound.change('playingchange', { isPlaying: true, hasEnded: false, positionMs: 0 });
    control('play').click();
    sound.change('positionchange');

    expect(playButtonState()).toEqual(['playing', 'Pause']);
    expect(control('elapsed').textContent).toBe('0:00');
  });

  test('is offered as itself again after a seek has left the end', () => {
    sound.change('playingchange', { isPlaying: false, hasEnded: true });
    sound.change('positionchange', { hasEnded: false });

    expect(playButtonState()).toEqual(['paused', 'Play']);
  });
});

describe('loading', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    makeOpenBar();
  });

  afterEach(() => jest.useRealTimers());

  const notice = () => barElement().querySelector('[role="status"]').textContent;

  test('is told once it has taken 300 ms, until the sound is heard', () => {
    sound.change('waitingchange', { isWaiting: true });
    jest.advanceTimersByTime(299);
    expect(notice()).toBe('');

    jest.advanceTimersByTime(1);
    expect(notice()).toBe(LOADING);

    sound.change('waitingchange', { isWaiting: false });
    expect(notice()).toBe('');
  });

  test('is told of a sound that was already waited for when the bar was made', () => {
    barElement().remove();
    sound.isWaiting = true;
    makeBar();
    jest.advanceTimersByTime(300);

    expect(notice()).toBe(LOADING);
  });

  test('is not told when it was over sooner', () => {
    sound.change('waitingchange', { isWaiting: true });
    jest.advanceTimersByTime(100);
    sound.change('waitingchange', { isWaiting: false });
    jest.advanceTimersByTime(1000);

    expect(notice()).toBe('');
  });
});

describe('a failure', () => {
  beforeEach(() => makeOpenBar());

  test('is told in an alert, until the next try', () => {
    expect(control('failure').getAttribute('role')).toBe('alert');

    sound.change('failurechange', { hasFailed: true });
    expect(control('failure').textContent).toBe(FAILURE);

    sound.change('failurechange', { hasFailed: false });
    expect(control('failure').textContent).toBe('');
  });

  test('hands the keyboard focus of the slider, whose place it takes, to the play button', () => {
    focused.element = slider();
    sound.change('failurechange', { hasFailed: true });

    expect(focused.element).toBe(control('play'));
  });

  test('leaves the play button to take a focus that is meant for the slider, without scrolling', () => {
    bar.focusSlider();
    expect([focused.element === slider(), focused.options]).toEqual([true, { preventScroll: true }]);

    sound.change('failurechange', { hasFailed: true });
    focused.element = null;
    bar.focusSlider();
    expect([focused.element === control('play'), focused.options]).toEqual([true, { preventScroll: true }]);
  });

  test('that is over leaves the slider its keyboard focus', () => {
    sound.change('failurechange', { hasFailed: true });
    focused.element = slider();
    sound.change('failurechange', { hasFailed: false });

    expect(focused.element).toBe(slider());
  });

  test('takes no focus that is elsewhere', () => {
    focused.element = document.querySelector('h2');
    sound.change('failurechange', { hasFailed: true });

    expect(focused.element).toBe(document.querySelector('h2'));
  });
});

describe('the position', () => {
  test('is shown whenever its second changes, on the clock and on the slider, which fills and says it in words', () => {
    makeOpenBar();
    const shown = () => [control('elapsed').textContent, slider().value, slider().style.getPropertyValue('--played')];

    sound.change('positionchange', { positionMs: 45_000 });
    expect(shown()).toEqual(['0:45', '45', '75%']);
    expect(slider().getAttribute('aria-valuetext')).toBe('45 seconds of 1 minute');

    sound.change('positionchange', { positionMs: 48_900 });
    expect(shown()).toEqual(['0:48', '48', '80%']);

    sound.change('positionchange', { positionMs: 0 });
    expect(shown()).toEqual(['0:00', '0', '0%']);
  });

  test('is written again only when its second changes, though it is told with every frame', () => {
    makeOpenBar();
    sound.change('positionchange', { positionMs: 45_000 });
    const written = control('elapsed').querySelector('span').firstChild;

    sound.change('positionchange', { positionMs: 45_900 });
    expect(control('elapsed').querySelector('span').firstChild).toBe(written);
  });

  test('fills the slider at the end of a recording that ends between two seconds', () => {
    sound.durationMs = 10_400;
    makeOpenBar();

    sound.change('positionchange', { positionMs: 10_000 });
    sound.change('positionchange', { positionMs: 10_400, hasEnded: true });

    expect(slider().style.getPropertyValue('--played')).toBe('100%');
  });

  test('stands beside the total, which also keeps the width for it', () => {
    sound.durationMs = 3_700_400;
    makeBar();

    expect(control('total').textContent).toBe('1:01:40');
    expect(control('elapsed').dataset.total).toBe('1:01:40');
    expect(slider().max).toBe('3700');
  });

  test('is changed by the button that goes back 15 seconds', () => {
    makeOpenBar();
    sound.change('positionchange', { positionMs: 20_000 });
    control('skip-back').click();

    expect(sound.asked).toEqual([5000]);
  });

  /** The visitor moves the slider, which tells the voice, and still holds it. */
  function slideTo(second) {
    slider().value = String(second);
    slider().dispatchEvent(new DomEvent('input'));
    sound.positionMs = second * 1000;
  }

  test.each(['change', 'pointerup', 'pointercancel', 'blur'])('is dragged along by the slider, which is let go once, with its %s', (type) => {
    makeOpenBar();

    for (const second of [45, 50]) slideTo(second);
    expect(sound.asked).toEqual(['drag to 45000', 'drag to 50000']);

    slider().dispatchEvent(new DomEvent(type));
    expect(sound.asked.slice(2)).toEqual(['drop']);

    slider().dispatchEvent(new DomEvent('change'));
    expect(sound.asked.slice(2)).toEqual(['drop']);
  });

  test('stays under the visitor’s hand while a voice that is playing goes on, which goes back there once they let go', () => {
    makeOpenBar();
    slideTo(45);
    sound.change('positionchange', { positionMs: 47_300 });
    expect([slider().value, control('elapsed').textContent, slider().style.getPropertyValue('--played')]).toEqual(['45', '0:45', '75%']);
    expect(slider().getAttribute('aria-valuetext')).toBe('45 seconds of 1 minute');

    slider().dispatchEvent(new DomEvent('change'));
    expect(sound.asked).toEqual(['drag to 45000', 'drag to 45000', 'drop']);

    sound.change('positionchange', { positionMs: 46_000 });
    expect(slider().value).toBe('46');
  });

  test('is not let go by a press that did not move it', () => {
    makeOpenBar();
    slider().dispatchEvent(new DomEvent('pointerup'));

    expect(sound.asked).toEqual([]);
  });

  test('at the beginning leaves nothing to go back to, so the button is disabled', () => {
    makeOpenBar();
    expect(control('skip-back').disabled).toBe(true);

    sound.change('positionchange', { positionMs: 1 });
    expect(control('skip-back').disabled).toBe(false);

    sound.change('positionchange', { positionMs: 0 });
    expect(control('skip-back').disabled).toBe(true);
  });

  test('brought to the beginning by the button that goes back leaves it the keyboard focus, and enabled to keep it', () => {
    sound.positionMs = 10_000;
    makeOpenBar();
    focused.element = control('skip-back');
    sound.change('positionchange', { positionMs: 0 });

    expect(control('skip-back').disabled).toBe(false);
    expect(focused.element).toBe(control('skip-back'));

    focused.element = control('play');
    sound.change('positionchange');
    expect(control('skip-back').disabled).toBe(true);
  });

  test.each([['ArrowLeft', 0], ['ArrowRight', 30_000]])('moves by sentence with Shift and %s on the slider, and not also by a second', (key, startMs) => {
    sound.positionMs = 10_000;
    makeOpenBar();

    expect(press(slider(), key, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(sound.asked).toEqual([startMs]);
  });

  test('stays with Shift and an arrow where there is no further sentence', () => {
    sound.positionMs = 30_000;
    makeOpenBar();

    expect(press(slider(), 'ArrowRight', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(sound.asked).toHaveLength(0);
  });

  test.each([
    ['an arrow alone', 'ArrowRight', {}],
    ['another key with Shift', 'Tab', { shiftKey: true }],
    ['altKey', 'ArrowRight', { shiftKey: true, altKey: true }],
    ['ctrlKey', 'ArrowRight', { shiftKey: true, ctrlKey: true }],
    ['metaKey', 'ArrowRight', { shiftKey: true, metaKey: true }],
  ])('leaves %s to the browser', (_, key, modifiers) => {
    makeOpenBar();

    expect(press(slider(), key, modifiers).defaultPrevented).toBe(false);
    expect(sound.asked).toEqual([]);
  });
});

describe('the speed', () => {
  beforeEach(() => makeOpenBar());

  test('is set by its list', () => {
    const speed = barElement().querySelector('select');
    speed.value = '1.5';
    speed.dispatchEvent(new DomEvent('change'));

    expect(sound.speed).toBe(1.5);
  });

  test.each([
    [1.25, ['0.85×', '1×', '1.25×', '1.5×', '2×']],
    [1.75, ['0.85×', '1×', '1.25×', '1.5×', '1.75×', '2×']],
    [3, ['0.85×', '1×', '1.25×', '1.5×', '2×', '3×']],
  ])('of %d, set elsewhere, is shown, as one more option when the list lacks it', (speed, offered) => {
    sound.change('speedchange', { speed });
    sound.change('speedchange', { speed });

    expect(barElement().querySelector('select').value).toBe(String(speed));
    expect(speedsOffered()).toEqual(offered);
  });
});

describe('closing', () => {
  /** Where the bar's own place is in the viewport, 800 px high; a stop puts the bar back there. */
  let place;

  beforeEach(() => {
    place = { top: 728, bottom: 800 };
    makeOpenBar();
    barElement().getBoundingClientRect = () => (sound.asked.includes('stop') ? place : { top: 0, bottom: 72 });
  });

  test('by keyboard stops the sound and hands the focus to the play button, without scrolling', () => {
    click(control('close'), 0);

    expect(sound.asked).toEqual(['stop']);
    expect(focused.element).toBe(control('play'));
    expect(focused.options).toEqual({ preventScroll: true });
    expect(keyboardCloses).toBe(0);
  });

  test.each([
    ['above', { top: -1, bottom: 71 }],
    ['below', { top: 729, bottom: 801 }],
  ])('by keyboard with the bar’s own place out of view %s leaves the focus to the narrator', (_, outOfView) => {
    place = outOfView;
    click(control('close'), 0);

    expect(sound.asked).toEqual(['stop']);
    expect(keyboardCloses).toBe(1);
    expect(focused.element).toBeNull();
  });

  test('by pointer stops the sound and leaves the focus alone', () => {
    click(control('close'), 1);

    expect(sound.asked).toEqual(['stop']);
    expect(focused.element).toBeNull();
    expect(keyboardCloses).toBe(0);
  });
});
