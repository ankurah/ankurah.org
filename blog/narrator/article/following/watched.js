// What of the page has to be seen while the voice speaks of it, measured where it is now.

import { rangeOver } from '../../spoken.js';
import { boxOfPoint } from '../marks/pointer.js';
import { fitsIntoBand } from './placement.js';

/**
 * @param {import('../../timing.js').SpokenNow} spokenNow
 * @param {object} options
 * @param {import('./placement.js').ReadingArea} options.area
 * @param {import('../../explainer/demo.js').DemoRects | null} options.demoRects where the demo being explained has drawn itself
 * @param {(string | null)[]} options.laterPoints what the rest of the explainer points at; null is its whole subject
 * @returns {import('./placement.js').Watched | null} null when nothing is spoken, or a demo has yet to say where to look
 */
export function watchedNow(spokenNow, { area, demoRects, laterPoints }) {
  const { explainer, lastWord, point } = spokenNow;

  if (lastWord === null) return null;
  if (spokenNow.diagram) {
    const rect = spokenNow.diagram.getBoundingClientRect();
    return { rect, context: rect, later: [], leftBehind: null };
  }
  if (explainer === null) return watchedWord(spokenNow);
  if (explainer.operatesDemo) return demoRects && watchedPlot(demoRects, area);

  const context = explainer.subject.getBoundingClientRect();
  const boxOf = (id) => (id && boxOfPoint(document.getElementById(id))) ?? context;

  return { rect: boxOf(point), context, later: laterPoints.map(boxOf), leftBehind: null };
}

function watchedWord({ lastWord, sentence, justExplained }) {
  const leftBehind = justExplained && {
    subject: justExplained.subject.getBoundingClientRect(),
    sentence: rangeOver(sentence.first, sentence.last).getBoundingClientRect(),
  };

  return { rect: rangeOver(lastWord).getBoundingClientRect(), context: null, later: [], leftBehind };
}

/** Only the demo knows where a later state will draw its parts, but they will be in the plot, if the band has room for that. */
function watchedPlot({ plot, pointed }, area) {
  return { rect: pointed ?? plot, context: plot, later: fitsIntoBand(plot, area) ? [plot] : [], leftBehind: null };
}
