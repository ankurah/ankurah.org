// The narration's sound: the page's <audio> element, and what is known about it.

// A seek the browser has taken over sits within this of the position asked for.
const SEEK_TOLERANCE_MS = 100;

// From this readyState on the element can play, and a seek it does not take is refused for good.
const HAVE_FUTURE_DATA = 3;

/**
 * Says what has happened with these events:
 * `playingchange`, `waitingchange`, `openchange`, `failurechange`, `speedchange`,
 * `seek` (it was told to go to a position, which may be the one it has),
 * `positionchange` (every frame while playing, and after a seek or a pause), and
 * `stop` (the narration has ended or was stopped).
 */
export class Sound extends EventTarget {
  #audio;
  #durationMs;

  // Not read from the audio element, which still counts as playing after a failed load.
  #isPlaying = false;
  #isWaiting = false;
  #isOpen;
  #hasFailed = false;
  #pendingSeek = null; // the position in milliseconds of a seek the browser has not taken over yet
  #cue = null; // keep the tapped sentence selected only through its own lead-in
  #frame = null; // the one animation frame asked for, while playing

  /**
   * Takes over an audio element where it stands.
   *
   * @param {HTMLAudioElement} audio
   * @param {object} options
   * @param {string} options.url
   * @param {number} options.durationMs
   */
  constructor(audio, { url, durationMs }) {
    super();
    this.#audio = audio;
    this.#durationMs = durationMs;
    this.#isOpen = audio.played.length > 0;

    this.#listenToAudio();
    this.#playFrom(url);
    audio.controls = false;
  }

  get durationMs() {
    return this.#durationMs;
  }

  /** Where the voice is, or will be once the browser has taken over a pending seek. */
  get positionMs() {
    const ms = this.#pendingSeek ?? Math.round(this.#audio.currentTime * 1000);
    if (this.#cue && ms >= this.#cue.from - SEEK_TOLERANCE_MS && ms < this.#cue.to) return this.#cue.to;
    this.#cue = null;
    return ms;
  }

  /** The sentence can be in view before its first word can be heard. */
  get inLeadIn() {
    return this.#cue !== null;
  }

  get speed() {
    return this.#audio.playbackRate;
  }

  set speed(speed) {
    this.#audio.playbackRate = speed;
  }

  get isPlaying() {
    return this.#isPlaying;
  }

  /** Whether it plays, but is not heard until more of the sound has arrived. */
  get isWaiting() {
    return this.#isWaiting;
  }

  /** Whether the visitor has asked to hear the narration, and not closed it since. */
  get isOpen() {
    return this.#isOpen;
  }

  /** Whether the voice has come to the end, and not been moved since. */
  get hasEnded() {
    return this.#audio.ended;
  }

  /** Whether the voice has a place in the post: opened, and not at the end. */
  get isUnderway() {
    return this.#isOpen && !this.hasEnded;
  }

  /** Whether the last attempt to play failed. */
  get hasFailed() {
    return this.#hasFailed;
  }

  async play() {
    // Not left to the play event, which does not come when the browser refuses to play.
    this.#setOpen(true);

    if (this.#audio.error) {
      const positionMs = this.positionMs;
      this.#audio.load();
      this.seek(positionMs);
    }

    try {
      await this.#audio.play();
    } catch (error) {
      // Pausing before the sound has begun aborts the request to play.
      if (error.name !== 'AbortError') this.#failed();
    }
  }

  pause() {
    this.#audio.pause();
  }

  /** Pauses, and closes the narration until the next play. The position stays. */
  stop() {
    this.#audio.pause();
    this.#setOpen(false);
    this.#say('stop');
  }

  seek(ms, leadInMs = 0) {
    const target = Math.min(Math.max(ms, 0), this.#durationMs);
    this.#pendingSeek = Math.max(0, target - leadInMs);
    this.#cue = leadInMs > 0 ? { from: this.#pendingSeek, to: target } : null;
    this.#applyPendingSeek();
    this.#say('seek');
    this.#say('positionchange');
  }

  #listenToAudio() {
    this.#audio.addEventListener('play', () => this.#played());
    this.#audio.addEventListener('waiting', () => this.#setWaiting(true));
    this.#audio.addEventListener('playing', () => this.#setWaiting(false));
    this.#audio.addEventListener('pause', () => this.#paused());
    this.#audio.addEventListener('ended', () => this.#ended());
    this.#audio.addEventListener('error', () => this.#failed());

    this.#audio.addEventListener('loadedmetadata', () => this.#retryPendingSeek());
    this.#audio.addEventListener('canplay', () => this.#settlePendingSeek());
    this.#audio.addEventListener('seeked', () => this.#say('positionchange'));
    this.#audio.addEventListener('ratechange', () => this.#speedChanged());

    // The page is not drawn, and gets no animation frames, while it is hidden.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.#say('positionchange');
    });
  }

  /** Changes to the recording at `url`, going on from where the native player may already be. */
  #playFrom(url) {
    const { currentTime, paused, playbackRate } = this.#audio;

    // Loading a sound goes back to the default rate.
    this.#audio.defaultPlaybackRate = playbackRate;
    this.#audio.src = url;
    this.seek(currentTime * 1000);

    if (!paused) this.play();
  }

  #played() {
    // The event of a play that has been paused or closed again before it arrived.
    if (this.#audio.paused) return;

    this.#setOpen(true);
    this.#setFailed(false);
    this.#setPlaying(true);
    this.#say('positionchange');
  }

  #paused() {
    this.#setWaiting(false);
    this.#setPlaying(false);
    this.#say('positionchange');
  }

  #ended() {
    this.#say('positionchange');
    this.#say('stop');
  }

  #failed() {
    this.#setWaiting(false);
    this.#setPlaying(false);
    this.#setFailed(true);
  }

  #speedChanged() {
    // A reload would otherwise lose a speed that was set elsewhere, such as in a browser's media controls.
    this.#audio.defaultPlaybackRate = this.#audio.playbackRate;
    this.#say('speedchange');
  }

  #setPlaying(isPlaying) {
    this.#isPlaying = isPlaying;

    if (isPlaying) this.#requestFrame();
    else this.#cancelFrame();

    this.#say('playingchange');
  }

  #setWaiting(isWaiting) {
    if (isWaiting === this.#isWaiting) return;

    this.#isWaiting = isWaiting;
    this.#say('waitingchange');
  }

  #setOpen(isOpen) {
    if (isOpen === this.#isOpen) return;

    this.#isOpen = isOpen;
    this.#say('openchange');
  }

  #setFailed(hasFailed) {
    // One failure can arrive twice: as an error, and as the refusal of the play that met it.
    if (hasFailed === this.#hasFailed) return;

    this.#hasFailed = hasFailed;
    this.#say('failurechange');
  }

  #applyPendingSeek() {
    this.#audio.currentTime = this.#pendingSeek / 1000;
    this.#forgetSeekOnceDecided();
  }

  #retryPendingSeek() {
    if (this.#pendingSeek === null) return;

    this.#forgetSeekOnceDecided();

    if (this.#pendingSeek !== null) this.#applyPendingSeek();
  }

  /** Tries for the last time: later the seek would move a voice that has long been heard elsewhere. */
  #settlePendingSeek() {
    if (this.#pendingSeek === null) return;

    this.#audio.currentTime = this.#pendingSeek / 1000;
    this.#pendingSeek = null;
  }

  #forgetSeekOnceDecided() {
    const { readyState, currentTime } = this.#audio;

    // Before it knows the sound, the browser repeats the position it was given, and may still drop it.
    if (readyState === 0) return;

    const isTaken = Math.abs(currentTime * 1000 - this.#pendingSeek) <= SEEK_TOLERANCE_MS;

    if (isTaken || readyState >= HAVE_FUTURE_DATA) this.#pendingSeek = null;
  }

  #requestFrame() {
    this.#frame ??= requestAnimationFrame(() => {
      this.#frame = null;
      this.#requestFrame();
      this.#say('positionchange');
    });
  }

  #cancelFrame() {
    cancelAnimationFrame(this.#frame);
    this.#frame = null;
  }

  #say(type) {
    this.dispatchEvent(new Event(type));
  }
}
