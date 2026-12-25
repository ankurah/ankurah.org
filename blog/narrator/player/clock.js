// Times of the narration, as the control bar writes them and as it has them read out.

/** A time as on a clock: 4:49, or 1:04:49 from an hour on. */
export function clock(ms) {
  const { hours, minutes, seconds } = partsOf(ms);
  const twoDigits = (number) => String(number).padStart(2, '0');

  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}`
    : `${minutes}:${twoDigits(seconds)}`;
}

/** A time for a screen reader, which would read a clock's digits as the time of day: 4 minutes 49 seconds. */
export function timeInWords(ms) {
  const { hours, minutes, seconds } = partsOf(ms);
  const parts = [[hours, 'hour'], [minutes, 'minute'], [seconds, 'second']].filter(([count]) => count > 0);

  if (parts.length === 0) return '0 seconds';

  return parts.map(([count, unit]) => `${count} ${unit}${count === 1 ? '' : 's'}`).join(' ');
}

function partsOf(ms) {
  const whole = Math.floor(ms / 1000);

  return { hours: Math.floor(whole / 3600), minutes: Math.floor(whole / 60) % 60, seconds: whole % 60 };
}
