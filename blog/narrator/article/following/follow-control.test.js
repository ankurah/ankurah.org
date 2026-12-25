// The auto-scroll switch and the way back to the voice, as the follower shows and obeys them.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  autoScrollSwitch, card, closePage, explaining, follower, isOffered, openPage, page, run, showCurrentButton,
  spokenAt, visitorScrollsTo,
} from './follow.test-support.js';

beforeEach(openPage);
afterEach(closePage);

test('the control is a switch that is on, and in the same place the way back to the voice, each with its name', () => {
  expect([autoScrollSwitch.getAttribute('role'), autoScrollSwitch.getAttribute('aria-checked')]).toEqual(['switch', 'true']);
  expect(autoScrollSwitch.textContent).toBe('Auto-scroll');

  // Forced colours write the state into the switch, which must not become part of its name.
  expect(autoScrollSwitch.getAttribute('aria-label')).toBe('Auto-scroll');
  expect(showCurrentButton.textContent).toBe('Show sentence');
  expect(showCurrentButton.getAttribute('aria-label')).toBe('Show sentence and resume auto-scroll');
});

describe('the control', () => {
  test('is written anew only when it has something else to say, though it is told with every word', () => {
    follower.setSpokenNow(spokenAt(400));
    const written = showCurrentButton.firstChild;
    follower.setSpokenNow(spokenAt(430));
    expect(showCurrentButton.firstChild === written).toBe(true);

    follower.setSpokenNow(explaining(card));
    expect(showCurrentButton.textContent).toBe('Show example');
  });

  /** Gives the focus to the first of some elements, and to another only when it is told to take it while it can be seen. */
  function trackFocus(...elements) {
    const focused = { element: elements[0], options: [] };
    Object.defineProperty(document, 'activeElement', { get: () => focused.element });

    for (const element of elements) {
      element.focus = (options) => {
        if (!isOffered(element)) return;

        focused.element = element;
        focused.options.push(options);
      };
    }

    return focused;
  }

  test('hands the keyboard focus to the button that takes the place of the focused one, without scrolling', () => {
    const focused = trackFocus(autoScrollSwitch, showCurrentButton);
    follower.setSpokenNow(spokenAt(400));

    visitorScrollsTo(2000);
    expect(focused.element).toBe(showCurrentButton);

    showCurrentButton.click();
    expect(focused.element).toBe(autoScrollSwitch);
    expect(focused.options).toEqual([{ preventScroll: true }, { preventScroll: true }]);
  });

  test('takes no focus that is elsewhere', () => {
    const focused = trackFocus(document.body, autoScrollSwitch, showCurrentButton);
    follower.setSpokenNow(spokenAt(400));
    visitorScrollsTo(2000);

    expect([isOffered(showCurrentButton), focused.element]).toEqual([true, document.body]);
  });

  test('switched off stops the page, which then never moves, and switched on again brings it to the word', () => {
    follower.setSpokenNow(spokenAt(900));
    run(200);
    autoScrollSwitch.click();
    const { scrollY } = page;
    follower.setSpokenNow(spokenAt(1500));
    run(1000);
    expect([page.scrollY, autoScrollSwitch.getAttribute('aria-checked'), follower.isOn]).toEqual([scrollY, 'false', false]);

    visitorScrollsTo(3000);
    expect(isOffered(showCurrentButton)).toBe(false);

    autoScrollSwitch.click();
    run(1000);
    expect([page.scrollY, autoScrollSwitch.getAttribute('aria-checked'), follower.isOn]).toEqual([1300, 'true', true]);
  });
});
