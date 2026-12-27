// A demo's side of its conversation with the narrator of the page that embeds it; `demo.js` is the narrator's. The two
// share messages only, each an object whose `narration` says what it means, so they need not share an origin.

/**
 * What a figure lets the narrator do with it. A view is all that it needs to draw itself, in whatever form it likes.
 *
 * @template View
 * @typedef {object} NarratedFigure
 * @property {Element} root holds the figure's controls: buttons, and form fields that tell of a `change`
 * @property {Element} drawing a click on it, but not on a button in it, asks for an explanation
 * @property {() => View} currentView
 * @property {(view: View) => void} restoreView draws the visitor's own view, at rest
 * @property {(view: View, point: string | null, options: { isFirst: boolean }) => void} showNarratedView draws a view and
 *   marks what the point names, and nothing else. `isFirst`: until now the figure was the visitor's
 * @property {() => void} endNarration takes the marks away
 * @property {() => void} standStill ends all movement that the visitor has not asked for
 * @property {() => ViewDescription} describeView
 *
 * @typedef {object} ViewDescription
 * @property {string} label names what is drawn, for the player's Resume button
 * @property {Element} plot the part to keep in sight
 * @property {Element[]} pointed the marked parts
 */

/**
 * Lets the narrator of the embedding page, if there is one, show the figure's named states and point at its parts.
 *
 * @template View
 * @param {NarratedFigure<View>} figure
 * @param {ReadonlyMap<string, View>} states
 * @param {ReadonlySet<string>} points
 */
export function answerNarrator(figure, states, points) {
  const narrator = window.parent;
  if (narrator === window) return;

  // What to return to; null unless the narrator shows its states.
  let visitorsView = null;
  // The visitor has used a control since. Until the narrator has heard of it and lets go, what it still asks for is late.
  let awaitingRelease = false;

  function send(narration, details) {
    narrator.postMessage({ narration, ...details }, '*');
  }

  function quiet() {
    figure.standStill();
    send('ready', { states: [...states.keys()], points: [...points] });
  }

  function show({ state, point }) {
    if (awaitingRelease || !states.has(state) || (point !== null && !points.has(point))) return;

    const isFirst = visitorsView === null;
    if (isFirst) visitorsView = figure.currentView();
    figure.showNarratedView(states.get(state), point, { isFirst });

    const { label, plot, pointed } = figure.describeView();
    send('shown', { state, point, label, plot: boxAround([plot]), pointed: pointed.length > 0 ? boxAround(pointed) : null });
  }

  function release({ restore }) {
    if (typeof restore !== 'boolean') return;

    awaitingRelease = false;
    if (visitorsView === null) return;

    if (restore) figure.restoreView(visitorsView);
    visitorsView = null;
    figure.endNarration();
  }

  function takeOver() {
    if (visitorsView === null) return;

    visitorsView = null;
    awaitingRelease = true;
    figure.endNarration();
    send('input');
  }

  window.addEventListener('message', ({ source, data }) => {
    // An array keeps the names it was given when it is posted, but is no message.
    if (source !== narrator || Array.isArray(data)) return;

    if (data?.narration === 'quiet') quiet();
    if (data?.narration === 'show') show(data);
    if (data?.narration === 'release') release(data);
  });

  // Capturing, so that the marks are gone before the control acts.
  figure.root.addEventListener('click', (event) => isOnButton(event) && takeOver(), true);
  figure.root.addEventListener('change', takeOver, true);

  // The press already takes a selection away, before there is a click.
  let hadSelectionOnPress = false;
  figure.drawing.addEventListener('pointerdown', () => {
    hadSelectionOnPress = isTextSelected();
  });
  figure.drawing.addEventListener('click', (event) => {
    if (visitorsView !== null || awaitingRelease || isOnButton(event) || !isPlain(event)) return;
    if (!hadSelectionOnPress && !isTextSelected()) send('explain');
  });
}

/** @param {Element[]} elements at least one */
function boxAround(elements) {
  const boxes = elements.map((element) => element.getBoundingClientRect());

  return {
    top: Math.min(...boxes.map(({ top }) => top)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
    left: Math.min(...boxes.map(({ left }) => left)),
    right: Math.max(...boxes.map(({ right }) => right)),
  };
}

function isOnButton({ target }) {
  return target.closest('button') !== null;
}

function isPlain({ altKey, ctrlKey, metaKey, shiftKey }) {
  return !altKey && !ctrlKey && !metaKey && !shiftKey;
}

function isTextSelected() {
  return !document.getSelection().isCollapsed;
}
