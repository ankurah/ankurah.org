// The narrator: plays a post's narration, marks the words as they are spoken and points at what it explains.

import { focusFirstBlockInView } from './article/focus.js';
import { Follower } from './article/following/follow.js';
import { listenForJumps } from './article/jump.js';
import { SpokenMarks } from './article/marks/spoken-marks.js';
import { Caption } from './explainer/caption.js';
import { Presenter } from './explainer/presenter.js';
import { ControlBar } from './player/bar.js';
import { ExplainerControls } from './player/explainer-controls.js';
import { Sound } from './player/sound.js';
import { PLAYER_FIGURE_SELECTOR, readSections } from './spoken.js';
import { NOTHING_SPOKEN, Timeline } from './timing.js';

class TimingUnavailableError extends Error {
  name = 'TimingUnavailableError';

  constructor(url, reason, options) {
    super(`${url} did not arrive: ${reason}`, options);
  }
}

async function fetchTiming(url) {
  let response;

  try {
    response = await fetch(url);

    if (response.ok) return await response.json();
  } catch (cause) {
    throw new TimingUnavailableError(url, cause.message, { cause });
  }

  throw new TimingUnavailableError(url, `the server answered ${response.status}`);
}

const figure = document.querySelector(PLAYER_FIGURE_SELECTOR);
const article = figure.closest('article');
const audio = figure.querySelector('audio');

const timingUrl = new URL(audio.dataset.timing, document.baseURI);
const timing = await fetchTiming(timingUrl);
const sections = readSections(article);
const timeline = new Timeline(sections, timing);
// Use the heading above the subject, even when its spoken explanation is placed later in the article.
const headingFor = new Map([...timeline.passages.keys()].map(({ subject }) => [subject, null]));
let heading = null;
for (const element of article.querySelectorAll('*')) {
  if (element.matches('h2, h3, h4')) heading = element;
  if (headingFor.has(element)) headingFor.set(element, heading);
}

const marks = new SpokenMarks();
let activeCard = null;
let diagram = null;
let cardLabel = null;
const sound = new Sound(audio, { url: new URL(timing.sound, timingUrl).href, durationMs: timing.duration_ms });
const caption = new Caption({ readingArea, demoRects: () => presenter.demoRects });
const explainerControls = new ExplainerControls({
  hasCaptions: () => caption.isOn,
  onCaptions: () => caption.toggle(),
  onSkip: () => goTo(presenter.passage.endMs),
  onResume: () => sound.play(),
  returnFocus: () => bar.focusSlider(),
});
const presenter = new Presenter({
  passages: timeline.passages,
  controls: explainerControls,
  caption,
  isNarratorOpen: () => sound.isOpen,
  onExplain(startMs) {
    if (sound.isOpen) goToClicked(startMs);
  },
  onHandOver() {
    sound.pause();
    presentPosition();
  },
  onDemoGeometryChange() {
    caption.place();
    follower.demoGeometryChanged();
  },
});
const follower = new Follower({
  readingArea,
  demoRects: () => presenter.demoRects,
  laterPoints: (spokenNow) => timeline.pointsAfter(spokenNow),
});
const bar = new ControlBar(figure, {
  sound,
  timeline,
  onSeek: goTo,
  onDrag: dragTo,
  onDrop: () => follower.follow(),
  autoScrollControl: follower.control,
  isAutoScrollOn: () => follower.isOn,
  explainerControls: timeline.hasExplainers ? explainerControls : null,
  onKeyboardClose: () => focusFirstBlockInView(sections),
});

/** @returns {import('./article/following/placement.js').ReadingArea} */
function readingArea() {
  const top = bar.reservedHeight;

  return { top, height: window.innerHeight - top };
}

function layoutChanged() {
  marks.layoutChanged();
  caption.layoutChanged();
  follower.layoutChanged();
}

function spokenNow() {
  const spoken = timeline.spokenAt(sound.positionMs);
  return sound.inLeadIn && sound.isPlaying ? { ...spoken, word: null } : spoken;
}

function presentPosition() {
  if (sound.isUnderway) present(spokenNow());
}

/** @param {import('./timing.js').SpokenNow} spoken */
function present(spoken) {
  // A card stays selected from its spoken introduction through the last printed word.
  const subject = spoken.explainer?.subject;
  const origin = subject ?? spoken.lastWord?.start.node.parentElement;
  const card = origin?.closest('[data-narration-card]') ?? null;
  if (card !== activeCard) {
    diagram?.removeAttribute('data-cue');
    diagram = card?.querySelector('[data-narration-diagram]') ?? null;
    activeCard?.removeAttribute('data-narration-active');
    card?.setAttribute('data-narration-active', '');
    activeCard = card;
    const labelId = card?.getAttribute('aria-labelledby');
    cardLabel = labelId ? document.getElementById(labelId) : null;
  }
  bar.showHeading(card ? cardLabel : headingFor.get(subject) ?? null);
  const { marked, followed } = presenter.show(spoken);

  // A printed phrase can direct attention to its diagram while remaining a sentence jump target.
  const cue = diagram && origin?.closest('[data-narration-cue]')?.getAttribute('data-narration-cue');
  if (cue) {
    if (diagram.getAttribute('data-cue') !== cue) diagram.setAttribute('data-cue', cue);
    marks.show(NOTHING_SPOKEN);
    follower.setSpokenNow({ ...followed, diagram });
  } else {
    diagram?.removeAttribute('data-cue');
    marks.show(marked);
    follower.setSpokenNow(followed);
  }
}

/** Moves the voice for as long as the visitor drags it along; the page follows once they let go. */
function dragTo(ms, leadInMs = 0) {
  follower.beginSeek();
  sound.seek(ms, leadInMs);
}

function goTo(ms) {
  dragTo(ms, timeline.leadInBefore(ms));
  follower.follow();
}

/** Goes to what the visitor clicked on the page. A silent voice stays silent, and the page then stays still too. */
function goToClicked(ms) {
  const playing = sound.isPlaying;
  dragTo(ms, timeline.leadInBefore(ms));
  if (playing) follower.follow();
  else follower.cue();
}

sound.addEventListener('positionchange', presentPosition);
sound.addEventListener('seek', () => presenter.rejoin(spokenNow()));
sound.addEventListener('playingchange', () => {
  if (!sound.isPlaying) {
    follower.voicePaused();
    return;
  }

  if (presenter.isExploring) {
    presenter.rejoin(spokenNow());
    follower.follow();
  }

  follower.voiceStarted();
});
sound.addEventListener('openchange', () => {
  if (sound.isOpen) presenter.quietDemos();
});
sound.addEventListener('stop', () => {
  present(NOTHING_SPOKEN);
  follower.stop();
});

window.addEventListener('resize', layoutChanged);
new ResizeObserver(layoutChanged).observe(article);
document.fonts?.addEventListener('loadingdone', layoutChanged);
document.body.append(marks.overlay, caption.element);

if (sound.isOpen) presenter.quietDemos();

listenForJumps(article, { sections, timeline, canJump: () => sound.isOpen, onJump: goToClicked });
