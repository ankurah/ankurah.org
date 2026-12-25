import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { ExplainerControls } from './explainer-controls.js';

const HAND_OVER = 'Narration paused. Resume “Leaves first” at step 3';

let controls;
let events;
let hasCaptions;
let focused;
let resumeResized;
let longestThatFits;

beforeEach(() => {
  const { document, window, HTMLElement } = parseHTML('<html><body></body></html>');
  focused = null;
  Object.defineProperty(document, 'activeElement', { get: () => focused });
  HTMLElement.prototype.blur = function () { if (focused === this) focused = null; };

  Object.assign(globalThis, {
    document,
    window,
    ResizeObserver: class {
      constructor(callback) { resumeResized = callback; }
      observe(element) { expect(element.className).toBe('narration-resume'); }
    },
  });

  events = [];
  hasCaptions = false;
  controls = new ExplainerControls({
    hasCaptions: () => hasCaptions,
    onCaptions: () => { hasCaptions = !hasCaptions; },
    onSkip: () => events.push('skip'),
    onResume: () => events.push('resume'),
    returnFocus: () => events.push('return focus'),
  });

  longestThatFits = 100;
  Object.defineProperties(controls.resume, {
    clientHeight: { value: 44 },
    scrollHeight: { get: () => (controls.resume.textContent.length > longestThatFits ? 45 : 44) },
  });
});

afterEach(() => {
  for (const name of ['document', 'window', 'ResizeObserver']) delete globalThis[name];
});

function control(name) {
  return controls.element.querySelector(`.narration-${name}`);
}

function pressed(button, detail = 0) {
  const event = new window.Event('click', { bubbles: true });
  Object.defineProperty(event, 'detail', { value: detail });
  button.dispatchEvent(event);
}

function announced() {
  return controls.element.querySelector('[role="status"]').textContent;
}

test('captions are off until they are asked for, and the button says what a press does', () => {
  const captions = control('captions');
  const state = () => [captions.getAttribute('aria-pressed'), captions.title];
  expect(captions.getAttribute('aria-label')).toBe('Captions for explanations');
  expect(state()).toEqual(['false', 'Show explanation captions']);

  pressed(captions);
  expect(state()).toEqual(['true', 'Hide explanation captions']);

  controls.open('Explaining it');
  controls.close();
  expect(state()).toEqual(['true', 'Hide explanation captions']);

  pressed(captions);
  expect(state()).toEqual(['false', 'Show explanation captions']);
});

test('Skip is offered during an explainer only, whose title a screen reader is told once', () => {
  expect([control('skip').hidden, controls.resume.hidden, announced()]).toEqual([true, true, '']);

  controls.open('Explaining it');
  expect([control('skip').hidden, announced()]).toEqual([false, 'Explaining it']);
  expect(control('skip').getAttribute('aria-label')).toBe('Skip explanation');

  controls.close();
  expect([control('skip').hidden, announced()]).toEqual([true, '']);
});

test('Skip pressed by keyboard gives the focus on when it disappears, and by a pointer leaves none on a control that the arrow keys would then move', () => {
  controls.open('Explaining it');
  focused = control('skip');
  pressed(control('skip'), 0);
  controls.close();
  expect(events).toEqual(['skip', 'return focus']);

  controls.open('Explaining it');
  focused = control('skip');
  pressed(control('skip'), 1);
  controls.close();
  expect(events).toEqual(['skip', 'return focus', 'skip']);
});

describe('the hand-over to the visitor', () => {
  beforeEach(() => {
    controls.open('Explaining it');
    controls.showHandOver('“Leaves first” at step 3');
  });

  test('offers the way back in the demo’s own words, and is told to a screen reader; Skip stays', () => {
    expect([controls.resume.hidden, controls.resume.textContent, announced()]).toEqual([false, HAND_OVER, HAND_OVER]);
    expect(control('skip').hidden).toBe(false);

    pressed(controls.resume);
    expect(events).toEqual(['resume']);
  });

  test('has shorter words where those do not fit, and its full name still', () => {
    longestThatFits = 40;
    resumeResized();
    expect(controls.resume.textContent).toBe('Narration paused. Resume explanation');
    expect([controls.resume.getAttribute('aria-label'), controls.resume.title]).toEqual([HAND_OVER, HAND_OVER]);

    longestThatFits = 100;
    resumeResized();
    expect(controls.resume.textContent).toBe(HAND_OVER);
  });

  test.each([
    ['the narration goes on', () => controls.takeBack(), 'Explaining it'],
    ['the voice has left the explainer', () => controls.close(), ''],
    ['another explainer begins', () => controls.open('Explaining that'), 'Explaining that'],
  ])('is over when %s, and gives the keyboard focus on', (_, end, announcement) => {
    focused = controls.resume;
    end();

    expect([controls.resume.hidden, events, announced()]).toEqual([true, ['return focus'], announcement]);
  });
});

test('a hand-over without words from the demo still offers the way back', () => {
  controls.open('Explaining it');
  controls.showHandOver(null);

  expect(controls.resume.textContent).toBe('Narration paused. Resume the explanation');
});
