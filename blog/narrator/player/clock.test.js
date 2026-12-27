import { expect, test } from 'bun:test';

import { clock, timeInWords } from './clock.js';

test.each([
  [0, '0:00', '0 seconds'],
  [999, '0:00', '0 seconds'],
  [1000, '0:01', '1 second'],
  [61_000, '1:01', '1 minute 1 second'],
  [289_400, '4:49', '4 minutes 49 seconds'],
  [3_599_999, '59:59', '59 minutes 59 seconds'],
  [3_605_000, '1:00:05', '1 hour 5 seconds'],
  [7_320_000, '2:02:00', '2 hours 2 minutes'],
])('%i ms are %s on the clock and "%s" in words', (ms, onClock, inWords) => {
  expect(clock(ms)).toBe(onClock);
  expect(timeInWords(ms)).toBe(inWords);
});
