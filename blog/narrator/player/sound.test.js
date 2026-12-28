import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Event as DomEvent, parseHTML } from 'linkedom';

import { Sound } from './sound.js';

const SOUND_URL = 'https://site.test/narration.0123.mp3';
const DURATION_MS = 60_000;

let audio;
let sound;
let told;
let frames;

/**
 * Gives an <audio> element the behaviour of a browser's that the sound relies on. Loading starts over: paused, at 0,
 * at the default rate, forgetting an error. A sound that is not `seekable` stays where it is. What the element was asked
 * to do happens at once, but its events wait until a test, or the next thing the browser does by itself, delivers them.
 */
function makePlayable(element) {
  let src = 'narration.mp3';
  let seconds = 0;
  let rate = 1;

  Object.assign(element, {
    paused: true,
    ended: false,
    error: null,
    readyState: 0,
    defaultPlaybackRate: 1,
    played: { length: 0 },
    seekable: true,
    landsOffBy: 0,
    events: [],
    seeks: 0,
    loads: 0,
    refusal: null,

    load() {
      Object.assign(this, { paused: true, ended: false, error: null, readyState: 0, played: { length: 0 } });
      seconds = 0;
      this.events = [];
      this.playbackRate = this.defaultPlaybackRate;
      this.loads += 1;
    },

    async play() {
      if (this.refusal) throw Object.assign(new Error('refused'), { name: this.refusal });

      // As in a browser, a failed sound is not fetched again and the element counts as playing.
      if (this.error) throw Object.assign(new Error('no source'), { name: 'NotSupportedError' });

      if (this.ended) Object.assign(this, { ended: false, currentTime: 0 });

      this.paused = false;
      this.events.push('play');

      if (this.readyState < 3) this.events.push('waiting');
    },

    pause() {
      if (this.paused) return;

      this.paused = true;
      this.events.push('pause');
    },

    deliverEvents() {
      while (this.events.length > 0) this.dispatchEvent(new DomEvent(this.events.shift()));
    },

    send(type) {
      this.events.push(type);
      this.deliverEvents();
    },

    /** The sound becomes known, and then playable. */
    arrive() {
      this.readyState = 1;
      this.send('loadedmetadata');
      this.readyState = 4;
      this.send('canplay');
    },

    beHeard() {
      this.played = { length: 1 };
      this.send('playing');
    },

    playOnTo(position) {
      seconds = position;
    },

    fail() {
      this.error = { code: 4 };
      this.send('error');
    },

    end() {
      this.playOnTo(DURATION_MS / 1000);
      Object.assign(this, { paused: true, ended: true });
      this.send('pause');
      this.send('ended');
    },
  });

  Object.defineProperties(element, {
    src: {
      get: () => src,
      set(url) {
        src = url;
        this.load();
      },
    },
    currentTime: {
      get: () => seconds,
      set(position) {
        this.seeks += 1;

        if (!this.seekable) return;

        seconds = position + this.landsOffBy;
        this.ended = false;
      },
    },
    playbackRate: {
      get: () => rate,
      set(newRate) {
        if (newRate === rate) return;

        rate = newRate;
        this.events.push('ratechange');
      },
    },
  });

  return element;
}

/** Takes over the audio, and notes where the voice is told to be, as the narrator does. */
function takeOver() {
  sound = new Sound(audio, { url: SOUND_URL, durationMs: DURATION_MS });
  sound.addEventListener('positionchange', () => { if (sound.isUnderway) told.push(sound.positionMs); });
  sound.addEventListener('stop', () => told.push('stopped'));
}

function playAloud() {
  sound.play();
  audio.arrive();
  audio.beHeard();
}

/** Draws one frame, as a browser does with the frames asked for so far. */
function drawFrame() {
  const due = [...frames.values()];
  frames.clear();
  due.forEach((draw) => draw());
}

beforeEach(() => {
  globalThis.document = parseHTML('<audio controls></audio>').document;

  frames = new Map();
  let nextFrame = 1;
  globalThis.requestAnimationFrame = (draw) => {
    frames.set(nextFrame, draw);
    return nextFrame++;
  };
  globalThis.cancelAnimationFrame = (frame) => frames.delete(frame);

  told = [];
  audio = makePlayable(document.querySelector('audio'));
});

afterEach(() => {
  delete globalThis.document;
  delete globalThis.requestAnimationFrame;
  delete globalThis.cancelAnimationFrame;
});

describe('taking over the native player', () => {
  test('plays the sound it is given, without the native controls', () => {
    takeOver();

    expect(audio.src).toBe(SOUND_URL);
    expect(audio.controls).toBe(false);
    expect([sound.isPlaying, sound.isOpen]).toEqual([false, false]);
  });

  test('goes on playing where it was, at its speed', () => {
    Object.assign(audio, { paused: false, readyState: 4, currentTime: 12, playbackRate: 1.5, played: { length: 1 } });
    takeOver();
    audio.deliverEvents();

    expect([audio.paused, audio.currentTime, sound.speed]).toEqual([false, 12, 1.5]);
    expect([sound.isPlaying, sound.isOpen]).toEqual([true, true]);
  });

  test('counts a narration that was played and paused as open, and leaves it paused', () => {
    Object.assign(audio, { readyState: 4, currentTime: 12, played: { length: 1 } });
    takeOver();

    expect([sound.isPlaying, sound.isOpen, sound.positionMs]).toEqual([false, true, 12_000]);
  });
});

describe('telling the position', () => {
  beforeEach(() => takeOver());

  test('happens every frame while playing, and stops when paused', () => {
    playAloud();
    audio.playOnTo(1);
    drawFrame();
    audio.playOnTo(2);
    drawFrame();
    expect(told).toEqual([0, 1000, 2000]);

    sound.pause();
    audio.deliverEvents();
    const toldByPause = told.length;
    drawFrame();
    expect([told.length, frames.size]).toEqual([toldByPause, 0]);
  });

  test('goes on after a seek while playing', () => {
    playAloud();
    sound.seek(20_000);
    audio.playOnTo(21);
    drawFrame();
    audio.playOnTo(22);
    drawFrame();

    expect(told).toEqual([0, 20_000, 21_000, 22_000]);
  });

  test('asks for one frame at a time, however often the audio says it plays', () => {
    playAloud();
    const [frame] = frames.keys();
    audio.send('play');

    expect([...frames.keys()]).toEqual([frame]);
  });

  test('refreshes on a pause from outside while no frames are drawn', () => {
    playAloud();
    audio.playOnTo(30);
    audio.pause();
    audio.deliverEvents();

    expect(told.at(-1)).toBe(30_000);
    expect(sound.isPlaying).toBe(false);
  });

  test('refreshes when the page is shown again, not when it is hidden', () => {
    playAloud();
    audio.playOnTo(30);

    document.hidden = true;
    document.dispatchEvent(new DomEvent('visibilitychange'));
    expect(told).toEqual([0]);

    document.hidden = false;
    document.dispatchEvent(new DomEvent('visibilitychange'));
    expect(told).toEqual([0, 30_000]);
  });

  test('refreshes when a seek has landed', () => {
    playAloud();
    audio.playOnTo(12);
    audio.send('seeked');

    expect(told.at(-1)).toBe(12_000);
  });

  test('gives the voice no place in the post before the first play', () => {
    sound.seek(10_000);

    expect(sound.positionMs).toBe(10_000);
    expect(told).toEqual([]);
  });
});

describe('a seek', () => {
  test('a native seek back during the lead-in releases the previous sentence', () => {
    audio.readyState = 4;
    sound.seek(53_382, 300);
    audio.playOnTo(12.5);
    expect(sound.positionMs).toBe(12_500);
    audio.playOnTo(53.1);
    expect(sound.positionMs).toBe(53_100);
  });

  test('a tapped sentence stays selected through its lead-in and a different seek replaces the cue', () => {
    audio.readyState = 4;
    sound.seek(53_382, 200);
    expect(audio.currentTime).toBe(53.182);
    expect(sound.positionMs).toBe(53_382);
    audio.playOnTo(53.3);
    expect(sound.positionMs).toBe(53_382);
    audio.playOnTo(53.6);
    expect(sound.positionMs).toBe(53_600);
    sound.seek(53_382, 200);
    sound.seek(0);
    expect(sound.positionMs).toBe(0);
  });

  test('is told as such each time, also to where the voice is, before its new position is', () => {
    const told = [];
    for (const type of ['seek', 'positionchange']) sound.addEventListener(type, () => told.push([type, sound.positionMs]));
    sound.seek(20_000);
    sound.seek(20_000);
    audio.send('seeked');

    expect(told).toEqual([['seek', 20_000], ['positionchange', 20_000], ['seek', 20_000], ['positionchange', 20_000], ['positionchange', 20_000]]);
  });

  beforeEach(() => takeOver());

  test.each([[-5000, 0], [2200, 2200], [DURATION_MS + 5000, DURATION_MS]])('to %i ms goes to %i ms, within the narration', (ms, reached) => {
    playAloud();
    sound.seek(ms);

    expect(sound.positionMs).toBe(reached);
    expect(audio.currentTime).toBe(reached / 1000);
  });

  test('that the browser takes over before it knows the sound is made once', () => {
    sound.seek(20_000);
    const { seeks } = audio;
    audio.arrive();

    expect(audio.seeks).toBe(seeks);
    audio.playOnTo(25);
    expect(sound.positionMs).toBe(25_000);
  });

  test('that the browser drops before it knows the sound is made again when it does', () => {
    sound.seek(20_000);
    audio.playOnTo(0);
    expect(sound.positionMs).toBe(20_000);

    audio.arrive();
    expect(audio.currentTime).toBe(20);
  });

  test('that the browser cannot take when it first knows the sound is made again when it can play, and then no more', () => {
    audio.seekable = false;
    sound.seek(20_000);
    audio.readyState = 1;
    audio.send('loadedmetadata');
    expect([audio.currentTime, sound.positionMs]).toEqual([0, 20_000]);

    audio.seekable = true;
    audio.readyState = 4;
    audio.send('canplay');
    expect(audio.currentTime).toBe(20);

    audio.playOnTo(25);
    audio.send('canplay');
    expect(audio.currentTime).toBe(25);
  });

  test('takes the place of a pending one, also of one the browser is about to be asked again', () => {
    sound.seek(10_000);

    // The browser knows the sound, but its event has not arrived yet.
    audio.readyState = 1;
    sound.seek(40_000);
    audio.send('loadedmetadata');

    expect([audio.currentTime, sound.positionMs]).toEqual([40, 40_000]);
  });

  test('that the browser refuses when it can play is not made at a later time', () => {
    audio.seekable = false;
    sound.seek(20_000);
    playAloud();
    audio.playOnTo(3);

    audio.seekable = true;
    audio.send('canplay');
    expect([audio.currentTime, sound.positionMs]).toEqual([3, 3000]);
  });

  test('that is refused while the narration plays is not made at a later time', () => {
    playAloud();
    audio.playOnTo(3);
    audio.seekable = false;
    sound.seek(20_000);
    expect(sound.positionMs).toBe(3000);

    audio.seekable = true;
    audio.send('canplay');
    expect(audio.currentTime).toBe(3);
  });

  test.each([
    [0.1, 20_100],
    [0.101, 20_000],
  ])('that lands %d s off is at %i ms: a tenth of a second is near enough, more is asked again', (landsOffBy, positionMs) => {
    Object.assign(audio, { readyState: 1, landsOffBy });
    sound.seek(20_000);

    expect(sound.positionMs).toBe(positionMs);
  });

  test('that the browser never takes does not hide where the voice is', () => {
    audio.seekable = false;
    sound.seek(20_000);
    playAloud();
    audio.playOnTo(3);
    drawFrame();

    expect(told.at(-1)).toBe(3000);
  });
});

describe('the speed', () => {
  beforeEach(() => takeOver());

  test.each([
    ['set here', () => { sound.speed = 1.5; }],
    ['set elsewhere', () => { audio.playbackRate = 1.5; }],
  ])('%s is told, and outlasts loading the sound again', (_, setSpeed) => {
    const speeds = [];
    sound.addEventListener('speedchange', () => speeds.push(sound.speed));
    setSpeed();
    audio.deliverEvents();
    expect(speeds).toEqual([1.5]);

    audio.load();
    expect(sound.speed).toBe(1.5);
  });
});

describe('a sound that does not load', () => {
  let failures;

  beforeEach(() => {
    takeOver();
    failures = [];
    sound.addEventListener('failurechange', () => failures.push(sound.hasFailed));

    sound.play();
    sound.seek(20_000);
    audio.fail();
  });

  test('has failed and is not playing', () => {
    expect(failures).toEqual([true]);
    expect(sound.isPlaying).toBe(false);
    expect(frames.size).toBe(0);
  });

  test('is loaded again from the same position by the next play, which has not failed until the sound fails again', () => {
    const { loads } = audio;
    sound.play();
    audio.deliverEvents();

    expect(audio.loads).toBe(loads + 1);
    expect([audio.currentTime, sound.isPlaying]).toEqual([20, true]);
    expect(failures).toEqual([true, false]);

    audio.fail();
    expect(failures).toEqual([true, false, true]);
  });

  test('says so once, though the play that met the failure is refused as well', async () => {
    sound.play();
    audio.deliverEvents();
    audio.refusal = 'NotSupportedError';
    const refusedPlay = sound.play();
    audio.fail();
    await refusedPlay;

    expect(failures).toEqual([true, false, true]);
  });
});

describe('waiting for the sound', () => {
  let waits;

  beforeEach(() => {
    takeOver();
    waits = [];
    sound.addEventListener('waitingchange', () => waits.push(sound.isWaiting));
    sound.play();
    audio.deliverEvents();
  });

  test('begins with a play before the sound has arrived, and ends when it is heard', () => {
    expect([sound.isOpen, sound.isPlaying, sound.isWaiting]).toEqual([true, true, true]);

    audio.arrive();
    audio.beHeard();
    expect(waits).toEqual([true, false]);
  });

  test('begins again when the sound runs out on the way', () => {
    audio.arrive();
    audio.beHeard();
    audio.send('waiting');

    expect(waits).toEqual([true, false, true]);
  });

  test.each([
    ['pausing', () => sound.pause()],
    ['stopping', () => sound.stop()],
    ['a failure', () => audio.fail()],
  ])('is ended by %s', (_, end) => {
    end();
    audio.deliverEvents();

    expect(waits).toEqual([true, false]);
  });
});

test.each([['NotAllowedError', true], ['AbortError', false]])('a play refused with %s has failed: %p', async (refusal, hasFailed) => {
  takeOver();
  audio.refusal = refusal;
  await sound.play();

  expect(sound.hasFailed).toBe(hasFailed);
  expect(sound.isOpen).toBe(true);
});

describe('the end', () => {
  beforeEach(() => {
    takeOver();
    playAloud();
    audio.end();
  });

  test('stops the narration last of all, and leaves it open', () => {
    drawFrame();

    expect(told.at(-1)).toBe('stopped');
    expect([sound.isOpen, sound.positionMs]).toEqual([true, DURATION_MS]);
  });

  test.each([
    ['a seek', () => sound.seek(10_000), 10_000],
    ['the next play, which starts over', () => sound.play(), 0],
  ])('is left by %s', (_, leave, positionMs) => {
    expect(sound.hasEnded).toBe(true);

    leave();
    expect([sound.hasEnded, sound.positionMs]).toEqual([false, positionMs]);
  });

  test('is not undone when the page is shown again', () => {
    document.dispatchEvent(new DomEvent('visibilitychange'));

    expect(told.at(-1)).toBe('stopped');
  });
});

describe('stopping', () => {
  beforeEach(() => {
    takeOver();
    playAloud();
    audio.playOnTo(10);
    sound.stop();
  });

  test('pauses, closes the narration, and says so last of all', () => {
    audio.send('seeked');

    expect([audio.paused, sound.isOpen]).toEqual([true, false]);
    expect(told.at(-1)).toBe('stopped');
  });

  test('keeps the position, and the next play starts again from it', () => {
    sound.play();
    audio.deliverEvents();

    expect(sound.isOpen).toBe(true);
    expect(told.at(-1)).toBe(10_000);
  });

  test('is undone by a play from outside, such as a media key’s', () => {
    audio.play();
    audio.deliverEvents();

    expect([sound.isOpen, sound.isPlaying]).toEqual([true, true]);
    expect(told.at(-1)).toBe(10_000);
  });
});

test.each([
  ['closed', () => sound.stop(), false],
  ['paused', () => sound.pause(), true],
])('a play that is %s before its event arrives neither plays nor opens the narration again', (_, undo, isOpen) => {
  takeOver();
  const plays = [];
  sound.addEventListener('playingchange', () => plays.push(sound.isPlaying));

  sound.play();
  undo();
  audio.deliverEvents();

  expect(plays).toEqual([false]);
  expect(sound.isOpen).toBe(isOpen);
});
