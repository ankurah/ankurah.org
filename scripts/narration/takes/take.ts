// A take on disk: <section>.mp3 and <section>.json in a post's narration folder.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';

import { NarrationError } from '../narration-error.ts';
import { type TokenTime, tokensOf } from '../voice-text.ts';
import { type Mp3, parseMp3 } from './mp3.ts';

// An encoder rounds a recording to whole frames, so its last word may end a little after it.
const END_ALLOWANCE_MS = 100;

type SpokenText = {
  /** Exactly what was sent to the voice. */
  text: string;
  tokenTimes: TokenTime[];
};

export type Take = SpokenText & { mp3: Mp3 };

/** A take as it comes from the voice, its MP3 not yet read. */
export type Recording = SpokenText & { mp3Bytes: Uint8Array };

export class SectionFileNameError extends NarrationError {
  override name = 'SectionFileNameError';

  constructor(folder: string, readonly sectionName: string) {
    super(`${folder}: the section "${sectionName}" cannot name its take's files: give its heading an id without slashes, backslashes or a leading dot`);
  }
}

export class CollidingSectionNamesError extends NarrationError {
  override name = 'CollidingSectionNamesError';

  constructor(folder: string, readonly sectionName: string, readonly otherName: string) {
    super(`${folder}: the names of the sections "${sectionName}" and "${otherName}" are too much alike: on many disks their takes would share the same files. Give one of them another id`);
  }
}

/** A take is named as its section is but for case or the encoding of accents. */
export class MisnamedTakeError extends NarrationError {
  override name = 'MisnamedTakeError';

  constructor(folder: string, readonly takeName: string, readonly sectionName: string) {
    const [from, to] = [takeName, sectionName].map((name) => `${name}.mp3 and ${name}.json`);
    super(`${folder}: the take "${takeName}" is not named exactly as the section "${sectionName}", but on many disks they would share the same files. Rename ${from} to ${to}`);
  }
}

export class CorruptTakeError extends NarrationError {
  override name = 'CorruptTakeError';

  constructor(readonly file: string, reason: string) {
    super(`${file}: ${reason}`);
  }
}

/** Refuses the names of a post's sections unless each can name the files of a take of its own in the narration folder. */
export function refuseUnusableNames(folder: string, sectionNames: string[]) {
  const sectionsByFile = new Map<string, string>();

  for (const name of sectionNames) {
    refuseUnusableFileName(folder, name);

    const file = sharedFileKey(name);
    const other = sectionsByFile.get(file);

    if (other !== undefined) throw new CollidingSectionNamesError(folder, other, name);

    sectionsByFile.set(file, name);
  }

  // Where the two are one file, recording the section and then removing the old take would delete the new one.
  for (const takeName of sectionsWithTakes(folder)) {
    const sectionName = sectionsByFile.get(sharedFileKey(takeName));

    if (sectionName !== undefined && sectionName !== takeName) throw new MisnamedTakeError(folder, takeName, sectionName);
  }
}

/** The sections a narration folder holds a take of, or part of one. */
export function sectionsWithTakes(folder: string): string[] {
  if (!existsSync(folder)) return [];

  // A name with a leading dot is no section's: macOS leaves such companion files on some disks.
  const takeFiles = readdirSync(folder).filter((file) => /^[^.].*\.(mp3|json)$/.test(file));

  return [...new Set(takeFiles.map((file) => parse(file).name))].sort();
}

/** The take of a section, or null when the folder does not hold both of its files. */
export function readTake(folder: string, sectionName: string): Take | null {
  const { mp3File, timesFile } = takeFilesOf(folder, sectionName);

  if (!existsSync(mp3File) || !existsSync(timesFile)) return null;

  const { text, token_times: tokenTimes } = readJson(timesFile) ?? {};

  return validTake(timesFile, { text, tokenTimes, mp3: parseMp3(readFileSync(mp3File), mp3File) });
}

export function writeTake(folder: string, sectionName: string, { text, tokenTimes, mp3Bytes }: Recording) {
  const { mp3File, timesFile } = takeFilesOf(folder, sectionName);
  validTake(timesFile, { text, tokenTimes, mp3: parseMp3(mp3Bytes, mp3File) });

  mkdirSync(folder, { recursive: true });

  // Interrupted at any point, this leaves no times beside a recording they were not made for, nor half a times file.
  rmSync(timesFile, { force: true });
  writeFileSync(mp3File, mp3Bytes);

  const unfinishedTimesFile = join(folder, `.${sectionName}.json.unfinished`);
  writeFileSync(unfinishedTimesFile, `${JSON.stringify({ text, token_times: tokenTimes })}\n`);
  renameSync(unfinishedTimesFile, timesFile);
}

export function removeTake(folder: string, sectionName: string) {
  const { mp3File, timesFile } = takeFilesOf(folder, sectionName);

  for (const file of [timesFile, mp3File]) rmSync(file, { force: true });
}

function refuseUnusableFileName(folder: string, sectionName: string) {
  if (/^\.|[/\\]/.test(sectionName)) throw new SectionFileNameError(folder, sectionName);
}

/** Equal for names that many disks take for one file: those that differ only in case or in the encoding of accents. */
function sharedFileKey(name: string): string {
  // Upper case first: it is the same for σ and ς, which lower case keeps apart.
  return name.normalize('NFC').toUpperCase().toLowerCase();
}

function takeFilesOf(folder: string, sectionName: string) {
  refuseUnusableFileName(folder, sectionName);

  return { mp3File: join(folder, `${sectionName}.mp3`), timesFile: join(folder, `${sectionName}.json`) };
}

function readJson(file: string) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new CorruptTakeError(file, `it is not JSON: ${(error as Error).message}`);
  }
}

/** The take, once its text and times are known to be whole, in order and within its recording. */
function validTake(file: string, { text, tokenTimes, mp3 }: { text: unknown; tokenTimes: unknown; mp3: Mp3 }): Take {
  if (typeof text !== 'string') throw new CorruptTakeError(file, 'its text is not a string');

  if (!Array.isArray(tokenTimes) || !tokenTimes.every(isTokenTime)) {
    throw new CorruptTakeError(file, 'its token times are not all pairs of a start and an end in milliseconds');
  }

  const tokenCount = tokensOf(text).length;

  if (tokenTimes.length !== tokenCount) {
    throw new CorruptTakeError(file, `the text has ${tokenCount} tokens, but ${tokenTimes.length} have times`);
  }

  let previousStart = 0;

  tokenTimes.forEach(([start, end], index) => {
    if (start < previousStart || end < start) {
      throw new CorruptTakeError(file, `the time of token ${index} (${start} to ${end} ms) runs backwards`);
    }

    if (start >= mp3.durationMs || end > mp3.durationMs + END_ALLOWANCE_MS) {
      const duration = Math.round(mp3.durationMs);
      throw new CorruptTakeError(file, `token ${index} is spoken from ${start} to ${end} ms, but the recording lasts ${duration} ms`);
    }

    previousStart = start;
  });

  return { text, tokenTimes, mp3 };
}

function isTokenTime(value: unknown): value is TokenTime {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
}
