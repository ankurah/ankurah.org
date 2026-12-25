// Joins each post's takes into the narration the site serves. Run by scripts/build-assets.sh:
//
//   bun scripts/narration/build.ts <out dir> [--skip-stale]
//
// With --skip-stale, a post whose takes do not match its page is reported and gets no narration.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Section } from '../../blog/narrator/spoken.js';
import type { BlockTiming, NarrationTiming, SectionTiming } from '../../blog/narrator/timing.js';
import { NarrationError, runCommand } from './narration-error.ts';
import { MissingPlayerError, type NarratedPost, pageOf, readNarratedPost, readPostSections, takesFolderOf } from './post.ts';
import { joinMp3s, type Mp3 } from './takes/mp3.ts';
import { MisnamedTakeError, readTake, refuseUnusableNames, sectionsWithTakes, type Take } from './takes/take.ts';
import { type Pronunciations, readPronunciations, voiceTextOf, wordTimes } from './voice-text.ts';

// The hashed name lets a page play exactly the recording its timing was made for.
const NARRATION_FILE = /^narration(\.json|(\.[0-9a-f]{12})?\.mp3)$/;

type Narration = { mp3Bytes: Uint8Array; timing: NarrationTiming };

export class PostBuiltIntoItselfError extends NarrationError {
  override name = 'PostBuiltIntoItselfError';

  constructor(readonly post: string, readonly servedPost: string) {
    super(`blog/${post}: ${servedPost} is the post's own source folder: building there would remove its takes`);
  }
}

/** The takes of a post do not match its page. */
class TakeMismatchError extends NarrationError {
  constructor(readonly post: string, readonly sectionName: string, problem: string) {
    super(`blog/${post}, section "${sectionName}": ${problem}. Run: bun scripts/narration/narrate.ts blog/${post}`);
  }
}

export class MissingTakeError extends TakeMismatchError {
  override name = 'MissingTakeError';

  constructor(post: string, sectionName: string) {
    super(post, sectionName, 'it has no take');
  }
}

export class StaleTakeError extends TakeMismatchError {
  override name = 'StaleTakeError';

  constructor(post: string, sectionName: string) {
    super(post, sectionName, 'its take speaks other text than the page');
  }
}

export class StrayTakeError extends TakeMismatchError {
  override name = 'StrayTakeError';

  constructor(post: string, sectionName: string) {
    super(post, sectionName, 'there is a take, but the post has no such section');
  }
}

/** Builds the narration of every narrated post into a copy of the site at `outDir`. */
export function buildNarrations(siteDir: string, outDir: string, { skipStale = false } = {}) {
  const pronunciations = readPronunciations(join(siteDir, 'scripts/narration/pronunciations.json'));

  for (const post of narratedPosts(siteDir)) {
    const servedPost = join(outDir, 'blog', post.name);
    refuseOwnSource(siteDir, post.name, servedPost);
    removeNarration(servedPost);

    try {
      writeNarration(servedPost, assembleNarration(siteDir, post, pronunciations));
    } catch (error) {
      const takesDoNotMatch = error instanceof TakeMismatchError || error instanceof MisnamedTakeError;

      if (!skipStale || !takesDoNotMatch) throw error;

      console.error(`Served without narration: ${error.message}`);
    }
  }
}

function refuseOwnSource(siteDir: string, post: string, servedPost: string) {
  if (!existsSync(servedPost)) return;

  // The native variant resolves links and also the case in which the path was typed.
  const isOwnSource = realpathSync.native(servedPost) === realpathSync.native(join(siteDir, 'blog', post));

  if (isOwnSource) throw new PostBuiltIntoItselfError(post, servedPost);
}

/** The posts that have a player or takes; one with takes must have the player that plays them. */
function narratedPosts(siteDir: string): NarratedPost[] {
  return readdirSync(join(siteDir, 'blog')).flatMap((name) => {
    const hasTakes = existsSync(takesFolderOf(siteDir, name));

    if (!hasTakes && !existsSync(pageOf(siteDir, name))) return [];

    const post = readNarratedPost(siteDir, name);

    if (post === null && hasTakes) throw new MissingPlayerError(name);

    return post ?? [];
  });
}

function assembleNarration(siteDir: string, post: NarratedPost, pronunciations: Pronunciations): Narration {
  const sections = readPostSections(post);
  const takesFolder = takesFolderOf(siteDir, post.name);
  refuseUnusableNames(takesFolder, sections.map(({ name }) => name));
  refuseStrayTakes(post.name, sections, takesFolder);

  const mp3s: Mp3[] = [];
  const timedSections: SectionTiming[] = [];
  let startMs = 0;

  for (const section of sections) {
    const voiceText = voiceTextOf(section, pronunciations);
    const { tokenTimes, mp3 } = readCurrentTake(takesFolder, post.name, section.name, voiceText.text);
    const times = wordTimes(voiceText, tokenTimes, startMs);
    const blocks: BlockTiming[] = section.blocks.map(({ text }, index) => ({ text, words: times[index] }));

    timedSections.push({ name: section.name, blocks });
    mp3s.push(mp3);
    startMs += mp3.durationMs;
  }

  const mp3Bytes = joinMp3s(mp3s);

  return {
    mp3Bytes,
    timing: { sound: soundFileOf(mp3Bytes), duration_ms: Math.round(startMs), sections: timedSections },
  };
}

function refuseStrayTakes(post: string, sections: Section[], takesFolder: string) {
  const names = new Set(sections.map(({ name }) => name));
  const stray = sectionsWithTakes(takesFolder).find((name) => !names.has(name));

  if (stray !== undefined) throw new StrayTakeError(post, stray);
}

function readCurrentTake(takesFolder: string, post: string, sectionName: string, text: string): Take {
  const take = readTake(takesFolder, sectionName);

  if (take === null) throw new MissingTakeError(post, sectionName);
  if (take.text !== text) throw new StaleTakeError(post, sectionName);

  return take;
}

function soundFileOf(mp3Bytes: Uint8Array): string {
  const hash = createHash('sha256').update(mp3Bytes).digest('hex').slice(0, 12);

  return `narration.${hash}.mp3`;
}

function writeNarration(servedPost: string, { mp3Bytes, timing }: Narration) {
  mkdirSync(servedPost, { recursive: true });

  // The page names narration.mp3 itself, for visitors without scripts.
  writeFileSync(join(servedPost, 'narration.mp3'), mp3Bytes);
  writeFileSync(join(servedPost, timing.sound), mp3Bytes);
  writeFileSync(join(servedPost, 'narration.json'), JSON.stringify(timing));
}

/** Removes the takes copied along with the post, which are not served, and the narration of an earlier build. */
function removeNarration(servedPost: string) {
  if (!existsSync(servedPost)) return;

  const files = readdirSync(servedPost).filter((name) => NARRATION_FILE.test(name));

  for (const name of ['narration', ...files]) rmSync(join(servedPost, name), { recursive: true, force: true });
}

if (import.meta.main) {
  const [outDir, option, ...rest] = process.argv.slice(2);

  if (!outDir || outDir.startsWith('--') || (option !== undefined && option !== '--skip-stale') || rest.length > 0) {
    console.error('usage: bun scripts/narration/build.ts <out dir> [--skip-stale]');
    process.exit(2);
  }

  await runCommand(() => buildNarrations(join(import.meta.dir, '../..'), outDir, { skipStale: option === '--skip-stale' }));
}
