// A post of the site: where its page and takes are, and what its page has the voice read.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseHTML } from 'linkedom';

import { SpokenMarkupError } from '../../blog/narrator/markup-error.js';
import { PLAYER_FIGURE_SELECTOR, readSections, type Section } from '../../blog/narrator/spoken.js';
import { DEMOS, refuseUnknownDemoNames } from './demos.ts';
import { NarrationError } from './narration-error.ts';

/** A post whose page has a player, with the article the player stands in. */
export type NarratedPost = { name: string; article: Element };

export class UnreadablePostError extends NarrationError {
  override name = 'UnreadablePostError';

  constructor(readonly post: string, reason: string, options?: ErrorOptions) {
    super(`blog/${post}: ${reason}`, options);
  }
}

export class MissingPlayerError extends NarrationError {
  override name = 'MissingPlayerError';

  constructor(readonly post: string) {
    super(`blog/${post}: its page has no ${PLAYER_FIGURE_SELECTOR} to play a narration`);
  }
}

export function pageOf(siteDir: string, post: string): string {
  return join(siteDir, 'blog', post, 'index.html');
}

export function takesFolderOf(siteDir: string, post: string): string {
  return join(siteDir, 'blog', post, 'narration');
}

/** Reads a post's page; null when it has no player. */
export function readNarratedPost(siteDir: string, name: string): NarratedPost | null {
  const page = pageOf(siteDir, name);

  if (!existsSync(page)) throw new UnreadablePostError(name, 'it has no index.html');

  const figure = parseHTML(readFileSync(page, 'utf8')).document.querySelector(PLAYER_FIGURE_SELECTOR);

  if (!figure) return null;

  const article = figure.closest('article');

  if (!article) throw new UnreadablePostError(name, `its ${PLAYER_FIGURE_SELECTOR} stands in no <article>`);

  return { name, article };
}

/** The sections of a post, as its page has them today: at least one. */
export function readPostSections({ name, article }: NarratedPost, demos = DEMOS): Section[] {
  const sections = readSectionsOf(name, article);

  if (sections.length === 0) throw new UnreadablePostError(name, 'its article has nothing to read aloud');

  refuseUnknownDemoNames(name, sections, demos);

  return sections;
}

function readSectionsOf(post: string, article: Element): Section[] {
  try {
    return readSections(article);
  } catch (error) {
    if (!(error instanceof SpokenMarkupError)) throw error;

    throw new UnreadablePostError(post, error.message, { cause: error });
  }
}
