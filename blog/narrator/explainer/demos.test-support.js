// The site's figures that an explainer can operate, each under the `src` of its iframe, with the states it can show and
// the parts it can point at.

import { points, states } from '../../ankurah-streams/playlist.mjs';
import { narrationPoints, narrationStates } from '../../../src/guides/stream/walk.mjs';

export const DEMOS = new Map([
  ['/blog/ankurah-streams/playlist.html', { states, points }],
  ['/guides/stream/traversal.html', { states: narrationStates, points: narrationPoints }],
]);
