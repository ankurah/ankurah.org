// Lets a narrator on the embedding page show the figure's named states and
// point at its parts while it speaks. The two share messages only, so they
// need not share an origin. Each message is an object with the key `narration`.

export function answerNarrator(figure, states, points) {
  const narrator = window.parent;
  if (narrator === window) return;

  // What to return to; null unless a narrator holds the figure.
  let visitorsView = null;
  // The visitor has used a control. What the narrator says until it has let go
  // was sent before it knew, and must not undo what the visitor has made.
  let isTakenOver = false;

  function send(narration, details) {
    narrator.postMessage({ narration, ...details }, "*");
  }

  function quiet() {
    figure.stopPreview();
    send("ready", { states: [...states.keys()], points: [...points] });
  }

  function show({ state, point }) {
    if (isTakenOver) return;
    if (!states.has(state) || (point !== null && !points.has(point))) return;
    visitorsView ??= figure.view();
    figure.stopPreview();
    figure.narrate(states.get(state), point);
    const pointed = figure.pointedNode();
    send("shown", {
      state,
      point,
      label: figure.label(),
      plot: edgesOf(figure.plot),
      pointed: pointed && edgesOf(pointed),
    });
  }

  function release({ restore }) {
    if (visitorsView === null || typeof restore !== "boolean") return;
    if (restore && !isTakenOver) figure.show(visitorsView);
    visitorsView = null;
    isTakenOver = false;
    figure.endNarration();
  }

  function takeOver() {
    if (visitorsView === null || isTakenOver) return;
    isTakenOver = true;
    figure.endNarration();
    send("input");
  }

  window.addEventListener("message", ({ source, data }) => {
    if (source !== narrator) return;
    if (data?.narration === "quiet") quiet();
    if (data?.narration === "show") show(data);
    if (data?.narration === "release") release(data);
  });

  // Capturing, so that the figure comments again before the control acts.
  figure.root.addEventListener(
    "click",
    ({ target }) => target.closest("button") && takeOver(),
    true,
  );
  figure.root.addEventListener("change", takeOver, true);

  // The press already takes a selection away, before there is a click.
  let hadSelectionOnPress = false;
  figure.plot.addEventListener("pointerdown", () => {
    hadSelectionOnPress = isTextSelected();
  });
  figure.plot.addEventListener("click", (event) => {
    if (visitorsView !== null || !isPlain(event)) return;
    if (!hadSelectionOnPress && !isTextSelected()) send("explain");
  });
}

function edgesOf(element) {
  const { top, bottom, left, right } = element.getBoundingClientRect();
  return { top, bottom, left, right };
}

function isPlain({ altKey, ctrlKey, metaKey, shiftKey }) {
  return !altKey && !ctrlKey && !metaKey && !shiftKey;
}

function isTextSelected() {
  return !document.getSelection().isCollapsed;
}
