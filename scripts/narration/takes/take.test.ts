import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Mp3FormatError } from './mp3.ts';
import { FRAME_MS, silence } from './silent-mp3.ts';
import {
  CollidingSectionNamesError,
  CorruptTakeError,
  MisnamedTakeError,
  readTake,
  type Recording,
  refuseUnusableNames,
  removeTake,
  SectionFileNameError,
  sectionsWithTakes,
  writeTake,
} from './take.ts';

const RECORDING: Recording = { text: 'Hello there', tokenTimes: [[0, 40], [40, 90]], mp3Bytes: silence(4) };

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'takes-'));
});

afterEach(() => rmSync(folder, { recursive: true }));

test('a take reads back as it was written, with its sound', () => {
  writeTake(folder, 'opening', RECORDING);

  const { text, tokenTimes, mp3 } = readTake(folder, 'opening')!;

  expect({ text, tokenTimes }).toEqual({ text: 'Hello there', tokenTimes: [[0, 40], [40, 90]] });
  expect(mp3.durationMs).toBeCloseTo(4 * FRAME_MS);
});

test('a take without its recording is no take, but its section is listed', () => {
  writeTake(folder, 'opening', RECORDING);
  rmSync(join(folder, 'opening.mp3'));

  expect(readTake(folder, 'opening')).toBeNull();
  expect(sectionsWithTakes(folder)).toEqual(['opening']);
});

test.each(['opening.mp3', 'opening.json', 'nothing'])('removing a take that lacks %s leaves none of its files, and other takes alone', (missing) => {
  writeTake(folder, 'opening', RECORDING);
  writeTake(folder, 'why', RECORDING);
  rmSync(join(folder, missing), { force: true });

  removeTake(folder, 'opening');

  expect(readdirSync(folder).sort()).toEqual(['why.json', 'why.mp3']);
});

test('a file with a leading dot is no take', () => {
  writeTake(folder, 'opening', RECORDING);
  writeFileSync(join(folder, '._opening.mp3'), 'companion');

  expect(sectionsWithTakes(folder)).toEqual(['opening']);
});

test('a folder that does not exist holds no takes', () => {
  expect(sectionsWithTakes(join(folder, 'none'))).toEqual([]);
});

test('a retake whose recording cannot be written leaves no times of the earlier take', () => {
  writeTake(folder, 'opening', RECORDING);

  // A folder in the place of the recording makes writing it fail.
  rmSync(join(folder, 'opening.mp3'));
  mkdirSync(join(folder, 'opening.mp3'));

  expect(() => writeTake(folder, 'opening', RECORDING)).toThrow('EISDIR');
  expect(existsSync(join(folder, 'opening.json'))).toBe(false);
});

test('a take whose times cannot be written to the end has no times, rather than half of them', () => {
  writeTake(folder, 'opening', RECORDING);

  // A folder in the place of the unfinished file makes writing it fail.
  mkdirSync(join(folder, '.opening.json.unfinished'));

  expect(() => writeTake(folder, 'opening', RECORDING)).toThrow('EISDIR');
  expect(readdirSync(folder).sort()).toEqual(['.opening.json.unfinished', 'opening.mp3']);
  expect(readTake(folder, 'opening')).toBeNull();
});

test('a written take leaves no unfinished file', () => {
  writeTake(folder, 'opening', RECORDING);

  expect(readdirSync(folder).sort()).toEqual(['opening.json', 'opening.mp3']);
});

test.each([
  ['is not JSON', '{ "text": "Hello'],
  ['has no text', '{ "token_times": [[0, 40], [40, 90]] }'],
  ['has no tokens', '{ "text": "Hello there" }'],
  ['has a token without an end', '{ "text": "Hello there", "token_times": [[0], [40, 90]] }'],
  ['has times that are null', '{ "text": "Hello there", "token_times": [[null, null], [40, 90]] }'],
  ['has times that are strings', '{ "text": "Hello there", "token_times": [["0", "40"], [40, 90]] }'],
  ['has fewer times than tokens', '{ "text": "Hello there", "token_times": [[0, 40]] }'],
])('a take whose times file %s is refused, naming the file', (_, json) => {
  writeFileSync(join(folder, 'opening.mp3'), silence(4));
  writeFileSync(join(folder, 'opening.json'), json);

  expect(() => readTake(folder, 'opening')).toThrow(CorruptTakeError);
  expect(() => readTake(folder, 'opening')).toThrow(join(folder, 'opening.json'));
});

test('a take with a token that starts before the one before it is refused', () => {
  expect(() => writeTake(folder, 'opening', { ...RECORDING, tokenTimes: [[50, 60], [40, 90]] })).toThrow('token 1 (40 to 90 ms) runs backwards');
});

test('a take with a token that ends before it starts is refused', () => {
  expect(() => writeTake(folder, 'opening', { ...RECORDING, tokenTimes: [[0, 40], [40, 30]] })).toThrow('token 1 (40 to 30 ms) runs backwards');
});

test('a take with a token that starts when its recording is over is refused', () => {
  const recording = { ...RECORDING, mp3Bytes: silence(1) };

  expect(() => writeTake(folder, 'opening', recording)).toThrow('token 1 is spoken from 40 to 90 ms, but the recording lasts 26 ms');
});

test('the last token may end up to 100 ms after its recording, as far as an encoder’s rounding goes', () => {
  const endingAt = (endMs: number): Recording => ({ ...RECORDING, tokenTimes: [[0, 40], [40, endMs]] });
  const durationMs = 4 * FRAME_MS;

  expect(() => writeTake(folder, 'opening', endingAt(durationMs + 100))).not.toThrow();
  expect(() => writeTake(folder, 'opening', endingAt(durationMs + 101))).toThrow('token 1 is spoken from 40 to 205');
});

test.each(['../intro', 'a/b', 'a\\b', '.hidden', '..'])('a section named "%s" is refused before any file is touched', (sectionName) => {
  const takes = join(folder, 'takes');
  writeTake(folder, 'intro', RECORDING);

  expect(() => writeTake(takes, sectionName, RECORDING)).toThrow(SectionFileNameError);
  expect(() => readTake(takes, sectionName)).toThrow(SectionFileNameError);

  expect(existsSync(takes)).toBe(false);
  expect(readTake(folder, 'intro')).not.toBeNull();
});

describe('the names of a post’s sections', () => {
  test('can be used when they are plain and distinct, whatever takes the folder holds of them and of others', () => {
    writeTake(folder, 'Why', RECORDING);
    writeTake(folder, 'old', RECORDING);

    expect(() => refuseUnusableNames(folder, ['opening', 'Why', 'why-not', 'v0.10', 'größe'])).not.toThrow();
  });

  test.each(['../intro', 'a/b', 'a\\b', '.hidden', '..'])('are refused when one is "%s", which can name no take’s files', (name) => {
    expect(() => refuseUnusableNames(folder, ['opening', name])).toThrow(SectionFileNameError);
    expect(() => refuseUnusableNames(folder, ['opening', name])).toThrow(`${folder}: the section "${name}" cannot name its take's files`);
  });

  test.each([
    ['case', 'why', 'Why'],
    ['the case of an accented letter', 'été', 'ÉTÉ'],
    ['the form of a sigma', 'Σ', 'ς'],
    ['the encoding of an accent', 'caf\u00e9', 'cafe\u0301'],
  ])('are refused when two differ only in %s, naming both', (_, one, other) => {
    expect(() => refuseUnusableNames(folder, [one, 'how', other])).toThrow(CollidingSectionNamesError);
    expect(() => refuseUnusableNames(folder, [one, 'how', other])).toThrow(`${folder}: the names of the sections "${one}" and "${other}" are too much alike`);
  });

  test.each([
    ['case', 'Why', 'why'],
    ['the form of a sigma', 'ς', 'σ'],
    ['the encoding of an accent', 'cafe\u0301', 'caf\u00e9'],
  ])('are refused when a take’s name differs from one only in %s, saying which files to rename', (_, takeName, sectionName) => {
    writeTake(folder, takeName, RECORDING);

    expect(() => refuseUnusableNames(folder, ['opening', sectionName])).toThrow(MisnamedTakeError);
    expect(() => refuseUnusableNames(folder, ['opening', sectionName])).toThrow(`Rename ${takeName}.mp3 and ${takeName}.json to ${sectionName}.mp3 and ${sectionName}.json`);
  });
});

test('a refused take leaves the earlier one in place', () => {
  writeTake(folder, 'opening', RECORDING);

  expect(() => writeTake(folder, 'opening', { ...RECORDING, tokenTimes: [] })).toThrow(CorruptTakeError);
  expect(readTake(folder, 'opening')!.tokenTimes).toEqual(RECORDING.tokenTimes);
});

test('a recording that is no MP3 is refused, naming its file', () => {
  expect(() => writeTake(folder, 'opening', { ...RECORDING, mp3Bytes: Buffer.from('sound') })).toThrow(Mp3FormatError);
  expect(() => writeTake(folder, 'opening', { ...RECORDING, mp3Bytes: Buffer.from('sound') })).toThrow(join(folder, 'opening.mp3'));
});
