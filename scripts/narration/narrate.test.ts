import { afterEach, beforeEach, describe, expect, type Mock, spyOn, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  applyNarrationPlan,
  narrate,
  parseCommand,
  planNarration,
  printPlan,
  UnknownSectionError,
} from './narrate.ts';
import { MissingPlayerError } from './post.ts';
import { MissingVariableError, type VoiceTextWithContext } from './takes/elevenlabs.ts';
import { silence } from './takes/silent-mp3.ts';
import { CollidingSectionNamesError, CorruptTakeError, MisnamedTakeError, readTake, type Recording, SectionFileNameError, writeTake } from './takes/take.ts';
import { tokensOf } from './voice-text.ts';

const PLAYER = '<figure data-narration="player"><audio src="narration.mp3"></audio></figure>';

let siteDir: string;
let takesFolder: string;
let logSpy: Mock<typeof console.log>;

/** A recording of a text by a made-up voice; the number of its frames tells it from others. */
function recordingOf(text: string, frameCount: number): Recording {
  return { text, tokenTimes: tokensOf(text).map((_, index) => [index, index + 1]), mp3Bytes: silence(frameCount) };
}

function writePage(article: string) {
  writeFileSync(join(siteDir, 'blog/post/index.html'), `<!doctype html><html><body><article>${article}</article></body></html>`);
}

function printed() {
  return logSpy.mock.calls.map(([line]) => line).join('\n');
}

/** For each section, "keep" or the reason to record it. */
function decisionsWith(retakes: string[] = []) {
  const { sections } = planNarration(siteDir, 'post', retakes);

  return Object.fromEntries(sections.map(({ name, decision }) => [name, decision.action === 'keep' ? 'keep' : decision.reason]));
}

beforeEach(() => {
  siteDir = mkdtempSync(join(tmpdir(), 'site-'));
  takesFolder = join(siteDir, 'blog/post/narration');
  logSpy = spyOn(console, 'log').mockImplementation(() => {});

  mkdirSync(join(siteDir, 'scripts/narration'), { recursive: true });
  mkdirSync(join(siteDir, 'blog/post'), { recursive: true });
  writeFileSync(join(siteDir, 'scripts/narration/pronunciations.json'), '{ "0.10": "oh point ten" }');

  // The opening is current, "why" says other words than its take, "how" has no take, and "old" has only a take.
  writePage(`${PLAYER}<h1>Release 0.10</h1><p>Today.</p><h2 id="why">Why now</h2><h2 id="how">How</h2>`);
  writeTake(takesFolder, 'opening', recordingOf('Release oh point ten\n\nToday.', 1));
  writeTake(takesFolder, 'why', recordingOf('Why then', 1));
  writeTake(takesFolder, 'old', recordingOf('Old', 1));
});

afterEach(() => {
  logSpy.mockRestore();
  rmSync(siteDir, { recursive: true });
});

describe('the command line', () => {
  test('takes a post whose name begins with dots', () => {
    expect(parseCommand(['blog/..post'])?.post).toBe('..post');
  });

  test('names a post, and may ask for a dry run and for several retakes', () => {
    expect(parseCommand(['blog/post'])).toEqual({ post: 'post', dryRun: false, retakes: [] });
    expect(parseCommand(['blog/post/', '--retake', 'why', '--dry-run', '--retake', 'how'])).toEqual({ post: 'post', dryRun: true, retakes: ['why', 'how'] });
  });

  test.each([[[]], [['post']], [['blog/post', 'blog/other']], [['blog/post', '--dry']], [['blog/post', '--retake']], [['blog/.']], [['blog/..']], [['blog/../']], [['blog/a\\b']]])('%j is not understood', (args) => {
    expect(parseCommand(args)).toBeNull();
  });
});

describe('the plan', () => {
  test('finds the takes that are current, stale and missing, and those of sections that are gone', () => {
    expect(decisionsWith()).toEqual({ opening: 'keep', why: 'stale', how: 'missing' });
    expect(planNarration(siteDir, 'post', []).takesToRemove).toEqual(['old']);
  });

  test('retakes a section by name, and no other', () => {
    expect(decisionsWith(['opening'])).toEqual({ opening: 'asked for', why: 'stale', how: 'missing' });
  });

  test('can retake a damaged take, which is refused otherwise', () => {
    writeFileSync(join(takesFolder, 'opening.json'), '{');

    expect(() => decisionsWith()).toThrow(CorruptTakeError);
    expect(decisionsWith(['opening']).opening).toBe('asked for');
  });

  test('refuses to retake a section the post does not have, naming those it has', () => {
    expect(() => decisionsWith(['why', 'old'])).toThrow(UnknownSectionError);
    expect(() => decisionsWith(['why', 'old'])).toThrow('blog/post has no section "old" to retake: its sections are opening, why, how');
  });

  test('is refused when a take is named as a section but for case', () => {
    writeTake(takesFolder, 'How', recordingOf('How', 1));

    expect(() => planNarration(siteDir, 'post', [])).toThrow(MisnamedTakeError);
  });

  test('is refused for a post without a player', () => {
    writePage('<h1>Release</h1>');

    expect(() => planNarration(siteDir, 'post', [])).toThrow(MissingPlayerError);
  });
});

test('a printed plan shows what will be done about each section, its size and voice text, and the characters to record', () => {
  printPlan(planNarration(siteDir, 'post', []));

  expect(printed()).toBe(`--- opening: keep, 28 characters ---

Release oh point ten

Today.

--- why: record (stale), 7 characters ---

Why now

--- how: record (missing), 3 characters ---

How

--- old: no longer in the post, its take would be removed ---

Voice text to record: 10 characters, not counting the context sent with each request`);
});

test('sizes count an emoji as one character, in the plan and after recording', async () => {
  writePage(`${PLAYER}<h1>Hi 🎧</h1>`);
  const plan = planNarration(siteDir, 'post', []);

  printPlan(plan);
  expect(printed()).toContain('--- opening: record (stale), 4 characters ---');
  expect(printed()).toContain('Voice text to record: 4 characters');

  await applyNarrationPlan(plan, async ({ text }) => recordingOf(text, 1));
  expect(printed()).toContain('opening: recorded, 4 characters');
  expect(printed()).toContain('Voice text recorded: 4 characters');
});

describe('applying the plan', () => {
  let sent: VoiceTextWithContext[];

  async function record(voiceText: VoiceTextWithContext) {
    sent.push(voiceText);

    return recordingOf(voiceText.text, 2);
  }

  beforeEach(() => {
    sent = [];
  });

  test('sends the stale and missing sections with the texts around them, and keeps the current take', async () => {
    await applyNarrationPlan(planNarration(siteDir, 'post', []), record);

    expect(sent).toEqual([
      { sectionName: 'why', text: 'Why now', previousText: 'Release oh point ten\n\nToday.', nextText: 'How' },
      { sectionName: 'how', text: 'How', previousText: 'Why now', nextText: undefined },
    ]);

    expect(readTake(takesFolder, 'opening')!.mp3.frames).toEqual(silence(1));
  });

  test('writes the new takes and removes that of a section that is gone', async () => {
    await applyNarrationPlan(planNarration(siteDir, 'post', []), record);

    expect(readdirSync(takesFolder).sort()).toEqual(['how.json', 'how.mp3', 'opening.json', 'opening.mp3', 'why.json', 'why.mp3']);
    expect(readTake(takesFolder, 'why')).toMatchObject({ text: 'Why now', tokenTimes: [[0, 1], [1, 2]] });
    expect(readTake(takesFolder, 'why')!.mp3.frames).toEqual(silence(2));
    expect(decisionsWith()).toEqual({ opening: 'keep', why: 'keep', how: 'keep' });
  });

  test('replaces a current take that is to be retaken', async () => {
    await applyNarrationPlan(planNarration(siteDir, 'post', ['opening']), record);

    expect(sent.map(({ sectionName }) => sectionName)).toEqual(['opening', 'why', 'how']);
    expect(readTake(takesFolder, 'opening')!.mp3.frames).toEqual(silence(2));
  });

  test('prints what became of each section, with the characters recorded', async () => {
    await applyNarrationPlan(planNarration(siteDir, 'post', []), record);

    expect(printed()).toBe(`opening: kept
why: recorded, 7 characters
how: recorded, 3 characters
old: removed
Voice text recorded: 10 characters, not counting the context sent with each request`);
  });

  test('that fails keeps the takes recorded before it, and those it did not reach', async () => {
    const failure = new Error('no more');
    const recordOnlyWhy = async (voiceText: VoiceTextWithContext) => {
      if (voiceText.sectionName !== 'why') throw failure;

      return record(voiceText);
    };

    const run = applyNarrationPlan(planNarration(siteDir, 'post', []), recordOnlyWhy);
    expect(await run.catch((error) => error)).toBe(failure);

    expect(decisionsWith()).toEqual({ opening: 'keep', why: 'keep', how: 'missing' });
    expect(existsSync(join(takesFolder, 'old.mp3'))).toBe(true);
  });
});

describe('the command', () => {
  const KEY_AND_VOICE = { ELEVENLABS_API_KEY: 'test-key', ELEVENLABS_VOICE_ID: 'test-voice' };

  let fetchSpy: Mock<typeof fetch>;

  /** Answers a request for a voice text with a recording of that text, 20 ms a character. */
  async function answer(request: Request) {
    const characters = [...(await request.json()).text];
    const starts = characters.map((_, index) => index / 50);

    return Response.json({
      audio_base64: silence(40).toString('base64'),
      alignment: { characters, character_start_times_seconds: starts, character_end_times_seconds: starts },
    });
  }

  beforeEach(() => {
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(((request: Request) => answer(request)) as typeof fetch);
  });

  afterEach(() => fetchSpy.mockRestore());

  test('records the stale and missing sections with ElevenLabs, and removes the take of one that is gone', async () => {
    await narrate(siteDir, { post: 'post', dryRun: false, retakes: [] }, KEY_AND_VOICE);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(readTake(takesFolder, 'why')).toMatchObject({ text: 'Why now', tokenTimes: [[0, 40], [80, 120]] });
    expect(readTake(takesFolder, 'how')).toMatchObject({ text: 'How', tokenTimes: [[0, 40]] });
    expect(readTake(takesFolder, 'opening')!.mp3.frames).toEqual(silence(1));
    expect(existsSync(join(takesFolder, 'old.mp3'))).toBe(false);
  });

  test('sends nothing in a dry run, needs no key for it, and counts the retakes in what it would record', async () => {
    await narrate(siteDir, { post: 'post', dryRun: true, retakes: ['opening'] }, {});

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(printed()).toContain('--- opening: record (asked for), 28 characters ---');
    expect(printed()).toContain('Voice text to record: 38 characters');
    expect(decisionsWith()).toEqual({ opening: 'keep', why: 'stale', how: 'missing' });
  });

  test('refuses to record without a key, and leaves every take as it was', async () => {
    const run = narrate(siteDir, { post: 'post', dryRun: false, retakes: [] }, {});

    expect(await run.catch((error) => error)).toBeInstanceOf(MissingVariableError);
    expect(decisionsWith()).toEqual({ opening: 'keep', why: 'stale', how: 'missing' });
    expect(existsSync(join(takesFolder, 'old.mp3'))).toBe(true);
  });

  test('removes the take of a section that is gone without a key, when there is nothing to record', async () => {
    writePage(`${PLAYER}<h1>Release 0.10</h1><p>Today.</p>`);

    await narrate(siteDir, { post: 'post', dryRun: false, retakes: [] }, {});

    expect(readdirSync(takesFolder).sort()).toEqual(['opening.json', 'opening.mp3']);
  });

  test.each([
    ['an unusable section name', '<h2 id="a/b">Why now</h2>', ['a/b'], SectionFileNameError],
    ['section names that collide', '<h2 id="why">Why now</h2><h2 id="Why">Why again</h2>', [], CollidingSectionNamesError],
  ])('refuses %s before it sends any request, though another section comes first', async (_, laterSections, retakes, refusal) => {
    writePage(`${PLAYER}<h1>New opening</h1>${laterSections}`);

    const run = narrate(siteDir, { post: 'post', dryRun: false, retakes }, KEY_AND_VOICE);

    expect(await run.catch((error) => error)).toBeInstanceOf(refusal);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
