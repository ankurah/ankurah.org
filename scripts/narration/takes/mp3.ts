// MP3 frames: how long a recording lasts, and joining recordings without encoding them again.
// Reads MPEG-1 Layer III at a constant bitrate, the form in which takes are recorded.

import { NarrationError } from '../narration-error.ts';

const BITRATES_KBPS = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const SAMPLE_RATES_HZ = [44100, 48000, 32000];
const CHANNEL_MODES = ['stereo', 'joint stereo', 'dual channel', 'mono'];

const SAMPLES_PER_FRAME = 1152;
const HEADER_BYTES = 4;
const CHECKSUM_BYTES = 2;
const ID3V1_BYTES = 128;
const ID3V2_HEADER_BYTES = 10;
const ID3V2_FOOTER_FLAG = 0x10;

export type Mp3 = {
  file: string;
  /** Sample rate, bitrate and channel mode, for example "44100 Hz, 64 kbps, mono". */
  format: string;
  /** The frames that hold sound, without tags or an encoder's header frame. */
  frames: Uint8Array;
  durationMs: number;
};

type Frame = { offset: number; format: string; sampleRate: number; byteLength: number; xingOffset: number };

export class Mp3FormatError extends NarrationError {
  override name = 'Mp3FormatError';

  constructor(readonly file: string, reason: string) {
    super(`${file}: ${reason}`);
  }
}

export class MixedMp3FormatsError extends NarrationError {
  override name = 'MixedMp3FormatsError';

  constructor(readonly first: Mp3, readonly other: Mp3) {
    super(`recordings of different formats cannot be joined: ${first.file} is ${first.format}, ${other.file} is ${other.format}`);
  }
}

export function parseMp3(bytes: Uint8Array, file: string): Mp3 {
  const frames = readFrames(bytes, file);

  if (frames.length > 0 && isEncoderInfo(bytes, frames[0])) frames.shift();
  if (frames.length === 0) throw new Mp3FormatError(file, 'it holds no sound');

  const [first] = frames;
  const other = frames.find(({ format }) => format !== first.format);

  if (other) {
    throw new Mp3FormatError(file, `the format changes from ${first.format} to ${other.format} at byte ${other.offset}`);
  }

  const last = frames.at(-1)!;
  const end = last.offset + last.byteLength;

  if (end > bytes.length) throw new Mp3FormatError(file, 'the last frame is cut short');

  return {
    file,
    format: first.format,
    frames: bytes.subarray(first.offset, end),
    durationMs: (frames.length * SAMPLES_PER_FRAME * 1000) / first.sampleRate,
  };
}

export function joinMp3s(mp3s: Mp3[]): Uint8Array {
  const [first, ...others] = mp3s;
  const other = others.find(({ format }) => format !== first.format);

  if (other) throw new MixedMp3FormatsError(first, other);

  return Buffer.concat(mp3s.map(({ frames }) => frames));
}

function readFrames(bytes: Uint8Array, file: string): Frame[] {
  const frames: Frame[] = [];
  let offset = id3v2Length(bytes);

  while (offset < bytes.length && !isId3v1(bytes, offset)) {
    const frame = readFrame(bytes, offset, file);
    frames.push(frame);
    offset += frame.byteLength;
  }

  return frames;
}

function readFrame(bytes: Uint8Array, offset: number, file: string): Frame {
  const [sync, versionAndLayer, rates, channels] = bytes.subarray(offset, offset + HEADER_BYTES);

  // 0xFA and 0xFB are MPEG-1 Layer III, with and without a checksum.
  const bitrate = BITRATES_KBPS[(rates >> 4) - 1];
  const sampleRate = SAMPLE_RATES_HZ[(rates >> 2) & 3];

  if (sync !== 0xff || (versionAndLayer & 0xfe) !== 0xfa || !bitrate || !sampleRate) {
    throw new Mp3FormatError(file, `no MPEG-1 Layer III frame at byte ${offset}`);
  }

  const channelMode = CHANNEL_MODES[channels >> 6];
  const padding = (rates >> 1) & 1;
  const checksumBytes = versionAndLayer & 1 ? 0 : CHECKSUM_BYTES;
  const sideInfoBytes = channelMode === 'mono' ? 17 : 32;

  return {
    offset,
    format: `${sampleRate} Hz, ${bitrate} kbps, ${channelMode}`,
    sampleRate,
    byteLength: Math.floor((SAMPLES_PER_FRAME / 8) * bitrate * 1000 / sampleRate) + padding,
    xingOffset: HEADER_BYTES + checksumBytes + sideInfoBytes,
  };
}

/** Whether a frame is an encoder's note about the file (Xing, Info or VBRI) and not sound. */
function isEncoderInfo(bytes: Uint8Array, { offset, xingOffset }: Frame): boolean {
  const xingMark = asciiAt(bytes, offset + xingOffset, 4);
  const vbriMark = asciiAt(bytes, offset + HEADER_BYTES + 32, 4);

  return xingMark === 'Xing' || xingMark === 'Info' || vbriMark === 'VBRI';
}

function id3v2Length(bytes: Uint8Array): number {
  if (asciiAt(bytes, 0, 3) !== 'ID3') return 0;

  // The tag's length is written in four bytes of seven bits each, and leaves out its header and footer.
  const contentBytes = bytes.subarray(6, 10).reduce((length, byte) => length * 128 + byte, 0);
  const footerBytes = bytes[5] & ID3V2_FOOTER_FLAG ? ID3V2_HEADER_BYTES : 0;

  return ID3V2_HEADER_BYTES + contentBytes + footerBytes;
}

/** Whether the rest of the file is an ID3v1 tag. Asked only between frames, whose sound may hold its mark by chance. */
function isId3v1(bytes: Uint8Array, offset: number): boolean {
  return bytes.length - offset === ID3V1_BYTES && asciiAt(bytes, offset, 3) === 'TAG';
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}
