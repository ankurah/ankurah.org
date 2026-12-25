// Keeps what is being spoken of in its place on the screen, and leaves the page alone where the visitor has put it.

import { NOTHING_SPOKEN } from '../../timing.js';
import { FollowControl } from './follow-control.js';
import { OwnScroll } from './own-scroll.js';
import { correction, isInPlaceAfter, isInSight } from './placement.js';
import { VisitorScroll } from './visitor-scroll.js';
import { watchedNow } from './watched.js';

/**
 * @typedef {import('../../timing.js').SpokenNow} SpokenNow
 * @typedef {'following' | 'strayed' | 'cued' | 'off'} State
 *   `strayed`: the visitor has scrolled the voice's place out of sight.
 *   `cued`: the visitor has chosen another place for the voice while it was silent, and the page waits for it to speak.
 */

// Until nothing has changed for this long, a page that is being laid out anew is not measured.
const LAYOUT_QUIET_MS = 100;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export class Follower {
  #readingArea;
  #demoRects;
  #laterPoints;
  /** @type {State} */
  #state = 'following';
  #spokenNow = NOTHING_SPOKEN; // the voice's place on the page, when it has one
  #control = new FollowControl({ onSwitch: () => this.#switch(), onShowCurrent: () => this.follow() });
  #ownScroll = new OwnScroll({ onLanded: () => this.#keepInPlace(), onDisplaced: () => this.#displaced() });
  #visitorScroll = new VisitorScroll({
    onBegin: () => this.#ownScroll.cancel(),
    onSettle: (hasMoved) => this.#visitorSettled(hasMoved),
  });
  #isStopped = true; // until the voice comes to its first place on the page, and again after it has stopped
  #isPageHeld = false; // the voice has paused or been cued, and neither it nor the visitor has called for the page since
  #isSeeking = false; // the visitor is choosing a place for the voice, and has not let go
  #explicitSeekPending = false; // the place to scroll to was chosen by the visitor, and not come to by the voice
  #visitorPlacementPending = false; // the visitor has scrolled, and what that means is not decided yet
  #accepted = null; // what the visitor has placed on the screen themselves, as long as it is spoken of
  #layoutQuiet = null;

  /**
   * @param {object} options
   * @param {() => import('./placement.js').ReadingArea} options.readingArea
   * @param {() => import('../../explainer/demo.js').DemoRects | null} options.demoRects where the demo being explained has
   *   drawn itself, null until it is known
   * @param {(spokenNow: SpokenNow) => (string | null)[]} options.laterPoints what the rest of the explainer points at
   */
  constructor({ readingArea, demoRects, laterPoints }) {
    this.#readingArea = readingArea;
    this.#demoRects = demoRects;
    this.#laterPoints = laterPoints;

    this.#showControl();

    window.addEventListener('scroll', () => {
      if (this.#ownScroll.noticeDisplacement()) this.#displaced();
    }, { passive: true });

    window.matchMedia(REDUCED_MOTION).addEventListener('change', () => {
      if (!this.#ownScroll.isUnderway) return;

      this.#ownScroll.cancel();
      this.#keepInPlace();
    });
  }

  /** The switch and the way back to the voice, for the control bar. */
  get control() {
    return this.#control.element;
  }

  /** Whether the page scrolls with the voice, unless the visitor scrolls away. */
  get isOn() {
    return this.#state !== 'off';
  }

  /** @param {SpokenNow} spokenNow */
  setSpokenNow(spokenNow) {
    const before = this.#spokenNow;

    if (spokenNow.lastWord === before.lastWord) return;

    this.#spokenNow = spokenNow;
    this.#showControl();

    if (this.#isStopped && this.#hasPlace) {
      this.#isStopped = false;
      this.#leaveVisitorsPlacement(); // how they scrolled while there was nothing to follow says nothing of this place
    }

    const isElsewhere = !isSamePart(spokenNow, before);

    if (isElsewhere || !this.#hasPlace) this.#ownScroll.cancel();

    // The words of an explainer are nowhere on the page, and those of the article wait for a scroll under way.
    if (isElsewhere || (spokenNow.explainer === null && !this.#ownScroll.isUnderway)) this.#keepInPlace();
  }

  /** The demo being explained has said where it has drawn itself, or has taken too long to. */
  demoGeometryChanged() {
    this.#keepInPlace();
  }

  /** The visitor is choosing another place for the voice. The page stays where it is until they have. */
  beginSeek() {
    this.#isSeeking = true;
    this.#leaveVisitorsPlacement();
  }

  /** Goes to the voice's place because the visitor asked for it, and follows from there, unless that is turned off. */
  follow() {
    this.#isSeeking = false;
    this.#isPageHeld = false;

    if (this.#state === 'off') return;

    this.#leaveVisitorsPlacement();
    this.#explicitSeekPending = true;
    this.#enter('following');
    this.#keepInPlace();
  }

  /** Leaves the page where it is until the voice speaks from the place chosen for it. */
  cue() {
    this.#isSeeking = false;
    this.#isPageHeld = true;

    if (this.#state === 'off') return;

    this.#leaveVisitorsPlacement();
    this.#enter('cued');
  }

  voiceStarted() {
    this.#isPageHeld = false;

    if (this.#state === 'cued') this.follow();
    else this.#keepInPlace();
  }

  voicePaused() {
    this.#isPageHeld = true;
    this.#ownScroll.cancel();
  }

  /** Forgets the voice's place, and leaves the page where it is until there is another. */
  stop() {
    this.#isSeeking = false;
    this.#leaveVisitorsPlacement();
    this.setSpokenNow(NOTHING_SPOKEN);
    this.#isStopped = true;
    this.#isPageHeld = false;

    if (this.#state !== 'off') this.#enter('following');
  }

  /** Something on the page may stand elsewhere now. */
  layoutChanged() {
    if (this.#ownScroll.isUnderway) {
      const watched = this.#watched();

      if (watched !== null && !this.#isOnTheWay(watched.rect)) this.#ownScroll.cancel();
    }

    clearTimeout(this.#layoutQuiet);
    this.#layoutQuiet = setTimeout(() => {
      this.#layoutQuiet = null;
      this.#keepInPlace();
    }, LAYOUT_QUIET_MS);
  }

  #switch() {
    if (this.#state === 'off') {
      this.#enter('following');
      this.follow();
      return;
    }

    this.#leaveVisitorsPlacement();
    this.#enter('off');
  }

  #enter(state) {
    this.#state = state;
    this.#showControl();
  }

  #showControl() {
    this.#control.show({
      isOn: this.isOn,
      offersShowCurrent: this.#state === 'strayed' && this.#hasPlace,
      isExplaining: this.#spokenNow.explainer !== null,
    });
  }

  get #hasPlace() {
    return this.#spokenNow.lastWord !== null;
  }

  /** Scrolls if what is spoken of is not in its place. A scroll under way goes on while it leads there. */
  #keepInPlace() {
    if (this.#isSeeking || this.#visitorScroll.isUnderway || this.#layoutQuiet !== null) return;

    const watched = this.#watched();

    if (watched === null) return;

    if (this.#visitorPlacementPending) this.#judgePlacement(watched.rect);

    if (this.#state !== 'following' || this.#isPageHeld || this.#isAccepted(watched.rect) || this.#isOnTheWay(watched.rect)) return;

    this.#accepted = null;
    this.#scrollTo(watched);
  }

  /** @param {import('./placement.js').Watched} watched */
  #scrollTo(watched) {
    const area = this.#readingArea();
    const distance = correction(watched, area, travel());

    // The visitor knows where they asked to go, and a long way there would only be in between.
    const isInstant = window.matchMedia(REDUCED_MOTION).matches || (this.#explicitSeekPending && Math.abs(distance) > area.height);
    this.#explicitSeekPending = false;

    if (distance === 0) this.#ownScroll.cancel();
    else this.#ownScroll.by(distance, { isInstant });
  }

  #isOnTheWay(rect) {
    return this.#ownScroll.isUnderway && isInPlaceAfter(this.#ownScroll.remaining, rect, this.#readingArea(), travel());
  }

  #watched() {
    return watchedNow(this.#spokenNow, {
      area: this.#readingArea(),
      demoRects: this.#demoRects(),
      laterPoints: this.#laterPoints(this.#spokenNow),
    });
  }

  /** Something other than the narrator has moved the page. */
  #displaced() {
    this.#ownScroll.cancel();

    // A page laid out anew can move by itself. A visitor's scroll that changes the layout has begun before that.
    if (this.#layoutQuiet !== null && !this.#visitorScroll.isUnderway) return;

    // Where the visitor has put the page counts from now on, also if the voice starts before that is judged.
    if (this.#state === 'cued') this.#enter('following');

    this.#explicitSeekPending = false;
    this.#visitorScroll.moved();
  }

  #visitorSettled(hasMoved) {
    if (hasMoved && this.#hasPlace && this.isOn) this.#visitorPlacementPending = true;

    this.#keepInPlace();
  }

  /** Where the visitor has put the page is good if what is spoken of can be seen, in the band or not. */
  #judgePlacement(rect) {
    this.#visitorPlacementPending = false;

    if (!isInSight(rect, this.#readingArea(), travel())) {
      this.#enter('strayed');
      return;
    }

    const { explainer, point, state } = this.#spokenNow;
    this.#accepted = { explainer, point, state, line: lineOf(rect) };
    this.#enter('following');
  }

  /** Whether the visitor has placed what is spoken of: the same part in the same state, or a word on the same line. */
  #isAccepted(rect) {
    if (this.#accepted === null || !isInSight(rect, this.#readingArea(), travel())) return false;

    if (!isSamePart(this.#accepted, this.#spokenNow)) return false;

    return this.#accepted.explainer !== null || isSameLine(this.#accepted.line, lineOf(rect));
  }

  #leaveVisitorsPlacement() {
    this.#ownScroll.cancel();
    this.#ownScroll.takePosition();
    this.#visitorScroll.forget();
    this.#explicitSeekPending = false;
    this.#visitorPlacementPending = false;
    this.#accepted = null;
  }
}

/** Whether the same part of the same subject is spoken of, in the same state; all words of the article are one part. */
function isSamePart(spokenNow, other) {
  return ['explainer', 'point', 'state'].every((key) => spokenNow[key] === other[key]);
}

/** The line of the page that a word stands on. */
function lineOf({ top, bottom }) {
  return { middle: (top + bottom) / 2 + window.scrollY, height: bottom - top };
}

function isSameLine(line, other) {
  return Math.abs(line.middle - other.middle) < Math.min(line.height, other.height) / 2;
}

/** @returns {import('./placement.js').Distances} how far the page can scroll */
function travel() {
  const lowest = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);

  return [-window.scrollY, lowest - window.scrollY];
}
