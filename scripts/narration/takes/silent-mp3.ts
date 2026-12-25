// Builds silent MP3s for the narration's tests. Only tests import it.

/** How long one frame of silence lasts. */
export const FRAME_MS = (1152 * 1000) / 44100;

/** Silence of a given number of 44.1 kHz, 64 kbps, mono frames. */
export function silence(frameCount: number) {
  const frame = Buffer.alloc(208);
  frame.set([0xff, 0xfb, 0x50, 0xc0]);

  return Buffer.concat(Array(frameCount).fill(frame));
}
