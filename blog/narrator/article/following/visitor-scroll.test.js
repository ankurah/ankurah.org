import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import { VisitorScroll } from './visitor-scroll.js';

let events;
let scroll;

beforeEach(() => {
  jest.useFakeTimers();
  globalThis.window = new EventTarget();
  globalThis.document = parseHTML('<html><body><p>Text</p><button>Press</button><input type="range"></body></html>').document;
  Object.assign(document.documentElement, { clientLeft: 0 });
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 385 });

  events = [];
  scroll = new VisitorScroll({
    onBegin: () => events.push('begin'),
    onSettle: (hasMoved) => events.push(hasMoved ? 'settled' : 'nothing moved'),
  });
});

afterEach(() => {
  jest.useRealTimers();
  delete globalThis.window;
  delete globalThis.document;
});

/** Has the window hear of an event as it bubbles up from an element. */
function send(type, properties = {}, selector = 'p') {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: document.querySelector(selector) });
  window.dispatchEvent(Object.assign(event, properties));
}

describe('begins with input, before the page has moved,', () => {
  test.each([
    ['a turn of the wheel', () => send('wheel', { deltaY: 3 })],
    ...['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'].map((key) => [key, () => send('keydown', { key })]),
    ['the space bar', () => send('keydown', { key: ' ' })],
  ])('as with %s, and is over after 180 ms in which nothing moved', (_, act) => {
    act();
    expect([events, scroll.isUnderway]).toEqual([['begin'], true]);

    jest.advanceTimersByTime(179);
    expect(events).toEqual(['begin']);

    jest.advanceTimersByTime(1);
    expect([events, scroll.isUnderway]).toEqual([['begin', 'nothing moved'], false]);
  });

  test.each([
    ['a sideways turn of the wheel', () => send('wheel', { deltaY: 0 })],
    ['a zoom with the wheel', () => send('wheel', { deltaY: 3, ctrlKey: true })],
    ['another key', () => send('keydown', { key: 'a' })],
    ['a key of a control', () => send('keydown', { key: ' ' }, 'button')],
    ['a key that the page has another use for', () => {
      const event = new Event('keydown', { cancelable: true });
      event.preventDefault();
      window.dispatchEvent(Object.assign(event, { key: ' ' }));
    }],
    ['a finger on a slider', () => send('touchmove', {}, 'input')],
    ['a press on the page', () => send('pointerdown', { clientX: 384 })],
  ])('but not with %s', (_, act) => {
    act();

    expect([events, scroll.isUnderway]).toEqual([[], false]);
  });
});

test('goes on while the page moves, and settles 180 ms after it last did', () => {
  scroll.moved();
  jest.advanceTimersByTime(150);
  scroll.moved();
  jest.advanceTimersByTime(150);
  expect(events).toEqual(['begin']);

  jest.advanceTimersByTime(30);
  expect(events).toEqual(['begin', 'settled']);
});

test('settles with scrollend, but not with that of an earlier scroll', () => {
  send('wheel', { deltaY: 3 });
  send('scrollend');
  expect(events).toEqual(['begin']);

  scroll.moved();
  send('scrollend');
  expect(events).toEqual(['begin', 'settled']);

  jest.advanceTimersByTime(1000);
  expect(events).toHaveLength(2);
});

test.each([
  ['a finger', 'on the page', 'touchend', () => send('touchmove'), () => send('touchend', { touches: [] })],
  ['a finger', 'on the page', 'touchcancel', () => send('touchmove'), () => send('touchcancel', { touches: [] })],
  ...['pointerup', 'pointercancel', 'blur'].map((type) => [
    'the button', 'on the scrollbar', type, () => send('pointerdown', { clientX: 385 }), () => send(type),
  ]),
  ['the button', 'on a scrollbar at the left', 'pointerup', () => {
    document.documentElement.clientLeft = 15;
    send('pointerdown', { clientX: 14 });
  }, () => send('pointerup')],
])('does not settle while %s is held %s, and runs on after its %s', (_, __, ___, hold, release) => {
  hold();
  scroll.moved();
  jest.advanceTimersByTime(1000);
  send('scrollend');
  expect(events).toEqual(['begin']);

  release();
  jest.advanceTimersByTime(100);
  scroll.moved();
  jest.advanceTimersByTime(179);
  expect(events).toEqual(['begin']);

  jest.advanceTimersByTime(1);
  expect(events).toEqual(['begin', 'settled']);
});

test('settles after it is let go where it was held still', () => {
  send('touchmove');
  scroll.moved();
  jest.advanceTimersByTime(1000);
  send('touchend', { touches: [] });
  jest.advanceTimersByTime(180);

  expect(events).toEqual(['begin', 'settled']);
});

test('goes on with one finger when another is lifted', () => {
  send('touchmove');
  send('touchend', { touches: [{}] });
  jest.advanceTimersByTime(1000);

  expect(events).toEqual(['begin']);
});

test('is forgotten when something else has decided where the page belongs', () => {
  scroll.moved();
  scroll.forget();
  jest.advanceTimersByTime(1000);
  send('scrollend');

  expect([events, scroll.isUnderway]).toEqual([['begin'], false]);
});

test('forgotten after it had moved the page leaves nothing of that to the next, which moves nothing', () => {
  scroll.moved();
  scroll.forget();
  send('wheel', { deltaY: 3 });
  jest.advanceTimersByTime(180);

  expect(events).toEqual(['begin', 'begin', 'nothing moved']);
});

test('forgotten while it was held does not begin again when it is let go', () => {
  send('touchmove');
  scroll.forget();
  send('touchend', { touches: [] });

  expect([events, scroll.isUnderway]).toEqual([['begin'], false]);
});
