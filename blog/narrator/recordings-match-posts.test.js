// Checks the site's own posts: a post whose words have changed needs a recording and timings made for them.
//
// The test does not listen. It cannot see that a recording says other words than its timings, or that words are timed
// too early or too late within it.

import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { narratedPosts } from './narrated-posts.test-support.js';
import { readSections } from './spoken.js';

const BITRATES_KBPS = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const FRAME_MS = 30; // no frame of a recording lasts longer than about 26 ms

/** What a section says, in the same form for one of the page and one of the timings. */
function wordsOf({ name, blocks }) {
  return { name, blocks: blocks.map(({ text, words }) => ({ text, wordCount: words.length })) };
}

/** How long an MP3 without tags lasts, from its size and the constant bitrate that its first frame gives. */
function durationMsOf(mp3) {
  const [sync, versionAndLayer, rates] = mp3;

  if (sync !== 0xff || (versionAndLayer & 0xfe) !== 0xfa) throw new Error('the recording does not begin with an MPEG-1 Layer III frame');

  return (mp3.length * 8) / BITRATES_KBPS[(rates >> 4) - 1];
}

describe.each(narratedPosts)('blog/$name', ({ folder, player }) => {
  const audio = player?.querySelector('audio');
  const readRecording = () => readFileSync(join(folder, 'narration.mp3'));
  const readTimings = () => JSON.parse(readFileSync(join(folder, 'narration.json'), 'utf8'));

  test('has a player for its recording', () => {
    expect(audio?.getAttribute('src')).toBe('narration.mp3');
    expect(audio.dataset.timing).toBe('narration.json');
  });

  test('says in its timings the words of its page, section by section and block by block', () => {
    const spokenOnPage = readSections(player.closest('article'));

    expect(readTimings().sections.map(wordsOf)).toEqual(spokenOnPage.map(wordsOf));
  });

  test('names in its timings the recording they were made for, by its content', () => {
    const hash = createHash('sha256').update(readRecording()).digest('hex').slice(0, 12);

    expect(readTimings().sound).toBe(`narration.${hash}.mp3`);
  });

  test('has timings that run forward, for as long as its recording lasts', () => {
    const { duration_ms, sections } = readTimings();
    const recordingMs = durationMsOf(readRecording());
    const blocks = sections.flatMap(({ blocks }) => blocks.map(({ words }) => words));
    const times = blocks.flat();
    // A word may start a little before the one before it ends, but not before that one starts.
    const backwards = times.filter(([start, end], index) => start < (times[index - 1]?.[0] ?? 0) || end < start);
    // Blocks are spoken one after another: timings that put them at one moment are not a recording's.
    const notAfterTheirBlock = blocks.filter(([[start]], index) => index > 0 && start <= blocks[index - 1][0][0]);

    expect(backwards).toEqual([]);
    expect(notAfterTheirBlock).toEqual([]);
    expect(times.at(-1)[0]).toBeLessThan(recordingMs);
    expect(Math.abs(duration_ms - recordingMs)).toBeLessThan(FRAME_MS);
  });
});
