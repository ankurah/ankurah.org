// The site's own posts, for the tests that check them.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseHTML } from 'linkedom';

import { PLAYER_FIGURE_SELECTOR } from './spoken.js';

const BLOG = join(import.meta.dir, '..');

/**
 * The posts with a player, and those with a recording or timings that a player would need.
 *
 * @type {{ name: string, folder: string, player: Element | null }[]}
 */
export const narratedPosts = readdirSync(BLOG)
  .map((name) => ({ name, folder: join(BLOG, name) }))
  .filter(({ folder }) => existsSync(join(folder, 'index.html')))
  .map((post) => ({ ...post, player: playerIn(join(post.folder, 'index.html')) }))
  .filter(({ folder, player }) => player !== null || ['narration.mp3', 'narration.json'].some((file) => existsSync(join(folder, file))));

function playerIn(page) {
  return parseHTML(readFileSync(page, 'utf8')).document.querySelector(PLAYER_FIGURE_SELECTOR);
}
