// Where on the screen the thing being spoken of belongs, and how far the page has to scroll to bring it there.
// A distance is in pixels, positive for a scroll down. All positions are in the viewport.

/**
 * @typedef {{ top: number, bottom: number }} Extent
 * @typedef {{ top: number, height: number }} ReadingArea the part of the viewport left for reading
 * @typedef {[least: number, greatest: number]} Distances every distance between two
 *
 * @typedef {object} Watched
 * @property {Extent} rect the word spoken, or the part of a subject that is spoken of
 * @property {Extent | null} context what that is a part of: a whole subject, or the plot of a demo; null for a word
 * @property {Extent[]} later the parts of the subject that will be spoken of next, in that order
 * @property {{ subject: Extent, sentence: Extent } | null} leftBehind the subject just explained, and the sentence that
 *   follows the explainer; null for every other sentence
 */

// The part of the reading area's height in which the thing spoken of may sit.
const BAND_TOP = 0.2;
const BAND_BOTTOM = 0.7;

// Something nearer than this to an edge of the reading area looks cut off.
export const EDGE_PX = 8;

// Browsers settle within a pixel or two of the position asked for.
const TOLERANCE_PX = 2;

/**
 * How far the page has to scroll. A word goes to the top of the band, so that the page then rests for some lines; a
 * part of a subject goes the least distance, to where the parts spoken of next can be seen too.
 *
 * @param {Watched} watched
 * @param {ReadingArea} area
 * @param {Distances} travel how far the page can scroll
 */
export function correction(watched, area, travel) {
  const { rect, context } = watched;

  if (area.height <= 0 || isInPlaceAfter(0, rect, area, travel)) return 0;

  const intoBand = distancesInto(bandOf(area), rect);
  const possible = overlap(intoBand, travel);

  if (possible === null) return nearest(nearest(0, intoBand), travel);

  return context === null ? correctionOfWord(watched, area, possible) : correctionOfPart(watched, area, possible);
}

/** Whether a thing will be in the band once the page has scrolled a distance, or as near to it as the page can bring it. */
export function isInPlaceAfter(distance, rect, area, travel) {
  return isAcceptable(distance, distancesInto(bandOf(area), rect), travel);
}

/** Whether a thing is seen whole, or fills the reading area, or is as near to that as the page can bring it. */
export function isInSight(rect, area, travel) {
  return isAcceptable(0, distancesInto(clearPartOf(area), rect), travel);
}

export function fitsIntoBand({ top, bottom }, area) {
  const band = bandOf(area);

  return bottom - top <= band.bottom - band.top;
}

function correctionOfWord({ rect, leftBehind }, area, possible) {
  const toBandTop = rect.top - bandOf(area).top;

  // What was just explained stays whole above the sentence that follows it, if both fit.
  const withSentence = leftBehind && overlap(possible, distancesToFit(bandOf(area), leftBehind.sentence));
  const withSubject = withSentence && overlap(withSentence, distancesToFit(clearPartOf(area), leftBehind.subject));

  return nearest(toBandTop, withSubject ?? possible);
}

function correctionOfPart({ rect, context, later }, area, possible) {
  // A part taller than the reading area cannot be seen whole, so nothing else is worth going further for.
  if (rect.bottom - rect.top > area.height - 2 * EDGE_PX) return nearest(0, possible);

  let distances = overlap(possible, distancesToFit(clearPartOf(area), rect)) ?? possible;

  for (const next of later) {
    const withNext = overlap(distances, distancesInto(bandOf(area), next));

    if (withNext === null) break;

    distances = withNext;
  }

  return nearest(0, overlap(distances, distancesToFit(clearPartOf(area), context)) ?? distances);
}

function bandOf({ top, height }) {
  return { top: top + BAND_TOP * height, bottom: top + BAND_BOTTOM * height };
}

/** Where nothing looks cut off by an edge of the reading area. */
function clearPartOf({ top, height }) {
  return { top: top + EDGE_PX, bottom: top + height - EDGE_PX };
}

/** The distances that bring a thing inside an extent, or have one that is taller cover the extent. */
function distancesInto(extent, thing) {
  const alignments = distancesToFit(extent, thing);

  return [Math.min(...alignments), Math.max(...alignments)];
}

/** The distances that bring the whole of a thing inside an extent; none, as a least above the greatest, if it is taller. */
function distancesToFit(extent, { top, bottom }) {
  return [bottom - extent.bottom, top - extent.top];
}

function overlap([least, greatest], [otherLeast, otherGreatest]) {
  const both = [Math.max(least, otherLeast), Math.min(greatest, otherGreatest)];

  return both[0] <= both[1] ? both : null;
}

function nearest(distance, [least, greatest]) {
  return Math.max(least, Math.min(distance, greatest));
}

function isAcceptable(distance, distances, travel) {
  return Math.abs(nearest(nearest(distance, distances), travel) - distance) <= TOLERANCE_PX;
}
