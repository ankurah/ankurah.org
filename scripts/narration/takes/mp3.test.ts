import { describe, expect, test } from 'bun:test';

import { joinMp3s, MixedMp3FormatsError, Mp3FormatError, parseMp3 } from './mp3.ts';
import { FRAME_MS } from './silent-mp3.ts';

const MONO = 0xc0;
const STEREO = 0x00;
const KBPS_64 = 0x50;
const KBPS_128 = 0x90;
const NO_CHECKSUM = 0xfb;
const CHECKSUM = 0xfa;

/** One 44.1 kHz frame, its body filled with a byte to know it by. */
function frame({ bitrate = KBPS_64, channels = MONO, padding = 0, body = 0, version = NO_CHECKSUM } = {}) {
  const unpaddedBytes = bitrate === KBPS_64 ? 208 : 417;
  const bytes = Buffer.alloc(unpaddedBytes + padding, body);
  bytes.set([0xff, version, bitrate | (padding << 1), channels]);

  return bytes;
}

function headerFrame(mark: string, offset: number, options = {}) {
  const bytes = frame(options);
  bytes.write(mark, offset, 'latin1');

  return bytes;
}

function id3v2(length: number, { footer = false } = {}) {
  const flags = footer ? 0x10 : 0;
  const header = Buffer.from([0x49, 0x44, 0x33, 4, 0, flags, 0, 0, length >> 7, length & 0x7f]);

  return Buffer.concat([header, Buffer.alloc(length, 0xff), Buffer.alloc(footer ? 10 : 0, 'footer')]);
}

function id3v1() {
  const bytes = Buffer.alloc(128);
  bytes.write('TAG');

  return bytes;
}

describe('a recording', () => {
  test('lasts as long as its frames, padded or not', () => {
    const { durationMs, format } = parseMp3(Buffer.concat([frame(), frame({ padding: 1 }), frame()]), 'a.mp3');

    expect(durationMs).toBeCloseTo(3 * FRAME_MS);
    expect(format).toBe('44100 Hz, 64 kbps, mono');
  });

  test('is stripped of ID3 tags before and after its frames', () => {
    const sound = Buffer.concat([frame({ body: 1 }), frame({ body: 2 })]);
    const { frames, durationMs } = parseMp3(Buffer.concat([id3v2(300), sound, id3v1()]), 'a.mp3');

    expect(Buffer.from(frames)).toEqual(sound);
    expect(durationMs).toBeCloseTo(2 * FRAME_MS);
  });

  test('is not cut where the sound of its last frame holds the mark of an ID3v1 tag', () => {
    const last = frame({ body: 2 });
    last.write('TAG', last.length - 128);
    const { frames, durationMs } = parseMp3(Buffer.concat([frame({ body: 1 }), last]), 'a.mp3');

    expect(Buffer.from(frames)).toEqual(Buffer.concat([frame({ body: 1 }), last]));
    expect(durationMs).toBeCloseTo(2 * FRAME_MS);
  });

  test('is stripped of an ID3 tag that has a footer', () => {
    const { frames } = parseMp3(Buffer.concat([id3v2(300, { footer: true }), frame({ body: 1 })]), 'a.mp3');

    expect(Buffer.from(frames)).toEqual(frame({ body: 1 }));
  });

  test.each([
    ['Info', 4 + 17, { channels: MONO }],
    ['Xing', 4 + 17, { channels: MONO }],
    ['Xing', 4 + 32, { channels: STEREO }],
    ['Info', 4 + 2 + 17, { channels: MONO, version: CHECKSUM }],
    ['VBRI', 4 + 32, { channels: MONO }],
  ])('does not count a leading %s frame (mark at byte %i, %o)', (mark, offset, options) => {
    const sound = frame({ ...options, body: 1 });
    const { frames } = parseMp3(Buffer.concat([headerFrame(mark, offset, options), sound]), 'a.mp3');

    expect(Buffer.from(frames)).toEqual(sound);
  });

  test('has the format of its sound, not of a header frame of another bitrate and mode', () => {
    const header = headerFrame('Info', 4 + 32, { bitrate: KBPS_128, channels: STEREO });
    const { format, durationMs } = parseMp3(Buffer.concat([header, frame(), frame()]), 'a.mp3');

    expect(format).toBe('44100 Hz, 64 kbps, mono');
    expect(durationMs).toBeCloseTo(2 * FRAME_MS);
  });

  test('that holds only a header frame is refused', () => {
    expect(() => parseMp3(headerFrame('Info', 4 + 17), 'a.mp3')).toThrow(new Mp3FormatError('a.mp3', 'it holds no sound'));
  });

  test('cut short in its last frame is refused', () => {
    expect(() => parseMp3(Buffer.concat([frame(), frame().subarray(0, 100)]), 'a.mp3')).toThrow('a.mp3: the last frame is cut short');
  });

  test('that is no MP3 is refused', () => {
    expect(() => parseMp3(Buffer.from('RIFF....WAVE'), 'a.wav')).toThrow(Mp3FormatError);
  });

  test('whose bitrate varies is refused', () => {
    expect(() => parseMp3(Buffer.concat([frame(), frame({ bitrate: KBPS_128 })]), 'a.mp3')).toThrow(
      'the format changes from 44100 Hz, 64 kbps, mono to 44100 Hz, 128 kbps, mono at byte 208',
    );
  });
});

describe('joining', () => {
  test('puts the frames of the recordings one after another, without their header frames', () => {
    const recordings = [1, 2].map((body) => parseMp3(Buffer.concat([headerFrame('Info', 21), frame({ body })]), `${body}.mp3`));

    expect(Buffer.from(joinMp3s(recordings))).toEqual(Buffer.concat([frame({ body: 1 }), frame({ body: 2 })]));
  });

  test.each([{ bitrate: KBPS_128 }, { channels: STEREO }])('recordings of different formats is refused (%o)', (other) => {
    const recordings = [parseMp3(frame(), 'a.mp3'), parseMp3(frame(other), 'b.mp3')];

    expect(() => joinMp3s(recordings)).toThrow(MixedMp3FormatsError);
    expect(() => joinMp3s(recordings)).toThrow(/a\.mp3 is 44100 Hz, 64 kbps, mono, b\.mp3 is/);
  });
});
