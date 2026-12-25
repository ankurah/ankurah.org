import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseHTML } from "linkedom";
import { narrationPoints, narrationStates, walk } from "./walk.mjs";

const PAGE = await readFile(
  new URL("./traversal.html", import.meta.url),
  "utf8",
);
const STEP_MS = 2000;
const PLOT = { top: 90, bottom: 480, left: 20, right: 760 };
const NODE = { top: 0, bottom: 40, left: 0, right: 80 };
const NODE_B = { top: 200, bottom: 240, left: 180, right: 260 };

let document;
let narrator; // the embedding page's window
let sent; // the figure's messages to a narrator
let heights; // the heights it reports
let scrollIntoView;
let tellOfViewLate; // by a report that was on its way when the figure stopped watching
let focused; // the element with the keyboard focus, and how it was given
let hasFocus;
let resize;
let selected;
let captured; // capturing listeners, which linkedom would call last
let loads = 0;

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setInterval"] });
  sent = [];
  heights = [];
  selected = false;
  narrator = {
    document: parseHTML("<html class=light><body></body></html>").document,
    addEventListener() {},
    postMessage(data, targetOrigin) {
      if (targetOrigin === "null") throw new SyntaxError("Invalid target");
      if (data.narration) sent.push(data);
      else heights.push(data.height);
    },
  };
});

async function open({ parent = narrator, origin = "https://site.test" } = {}) {
  const parsed = parseHTML(PAGE);
  document = parsed.document;
  document.getSelection = () => ({ isCollapsed: !selected });
  document.hasFocus = () => hasFocus;
  hasFocus = true;
  focused = {};
  Object.defineProperty(document, "activeElement", {
    get: () => (focused.element?.isConnected ? focused.element : document.body),
  });
  layOut(parsed);
  const window = new EventTarget();
  window.parent = parent ?? window;
  window.postMessage = () => assert.fail("a figure alone has nobody to tell");
  Object.assign(globalThis, {
    window,
    document,
    parent: window.parent,
    location: { origin },
    matchMedia: () => ({ matches: false }),
    MutationObserver: class {
      observe() {}
    },
    ResizeObserver: class {
      constructor(callback) {
        this.observe = () => (resize = callback);
      }
    },
    IntersectionObserver: class {
      constructor(callback) {
        let isWatching = false;
        this.observe = () => (isWatching = true);
        this.disconnect = () => (isWatching = false);
        tellOfViewLate = () => callback([{ intersectionRatio: 1 }]);
        scrollIntoView = () => isWatching && tellOfViewLate();
      }
    },
  });
  await import(`./traversal.mjs?load=${loads++}`);
}

/** What linkedom lacks: sizes, focus, the state of form controls, and capturing. */
function layOut({ Element, HTMLElement }) {
  HTMLElement.prototype.focus = function (options) {
    focused = { element: this, options };
  };
  Element.prototype.getBoundingClientRect = function () {
    if (this.matches(".plot")) return { ...PLOT, height: 390 };
    if (this.matches("#node-b")) return { ...NODE_B, height: 40 };
    if (this.matches(".node")) return { ...NODE, height: 40 };
    return { top: 0, bottom: 700, left: 0, right: 780, height: 700 };
  };
  $("#graph").clientWidth = 700;
  $("#take").checked = false;

  const order = $("#order");
  const chosen = () => order.options.find((option) => option.selected);
  Object.defineProperties(order, {
    value: {
      get: () => chosen().value,
      set(value) {
        order.options.find((option) => option.value === value).selected = true;
      },
    },
    selectedOptions: { get: () => [chosen()] },
  });

  captured = [];
  const main = $("main");
  const listen = main.addEventListener.bind(main);
  main.addEventListener = (type, listener, isCapturing) =>
    isCapturing ? captured.push({ type, listener }) : listen(type, listener);
}

const $ = (selector) => document.querySelector(selector);

function tell(data, source = narrator) {
  window.dispatchEvent(Object.assign(new Event("message"), { data, source }));
}

function dispatch(type, target, details = {}) {
  for (const { type: awaited, listener } of captured)
    if (awaited === type) listener({ target });
  const { Event } = document.defaultView;
  target.dispatchEvent(
    Object.assign(new Event(type, { bubbles: true }), details),
  );
}

const press = (selector) => dispatch("click", $(selector));

function choose(selector, state) {
  Object.assign($(selector), state);
  dispatch("change", $(selector));
}

const show = (state, point = null) => tell({ narration: "show", state, point });

/** The visible frame: shape, order, taking off or on, and the step out of all. */
const frame = () =>
  [
    $('[data-shape][aria-pressed="true"]').dataset.shape,
    $("#order").value,
    $("#take").checked ? "take" : "keep",
    $("#position").textContent,
  ].join(" ");

const bracketed = () =>
  Array.from(
    document.querySelectorAll(".point-brackets"),
    (brackets) => brackets.closest(".node").id,
  );
const step = (number) => $(`#steps button:nth-child(${number})`);
const commentary = () => $("#explanation").getAttribute("aria-live");
const isPlaying = () => $("#play").textContent === "Pause";
const messages = () => sent.map(({ narration }) => narration);

test("without a narrator the figure starts by itself and says nothing but its height", async () => {
  await open();
  scrollIntoView();
  mock.timers.tick(STEP_MS);
  assert.equal(frame(), "tree DCBA keep 2 of 7");
  press("#next");
  assert.equal(frame(), "tree DCBA keep 3 of 7");
  assert.equal(isPlaying(), false);
  assert.deepEqual(messages(), []);
  window.dispatchEvent(new Event("load"));
  assert.deepEqual(heights, [700]);
});

test("quiet is answered with every name and keeps the figure from starting by itself", async () => {
  await open();
  tell({ narration: "quiet" });
  assert.deepEqual(sent, [
    {
      narration: "ready",
      states: [...narrationStates.keys()],
      points: ["node-a", "node-b", "node-c", "node-d"],
    },
  ]);
  scrollIntoView();
  assert.equal(isPlaying(), false);
});

test("a figure told to be quiet, or shown a state, does not start by itself on a late report of being in view", async () => {
  for (const [narration, details] of [
    ["quiet", {}],
    ["show", { state: "tree-leaves-2", point: null }],
  ]) {
    await open();
    tell({ narration, ...details });
    tellOfViewLate();
    assert.equal(isPlaying(), false);
  }
});

test("a figure that has started by itself, or been used, does not start by itself again", async () => {
  await open();
  scrollIntoView();
  press("#play");
  tellOfViewLate();
  assert.equal(isPlaying(), false);

  for (const type of ["pointerdown", "keydown"]) {
    await open();
    dispatch(type, $("main"));
    tellOfViewLate();
    assert.equal(isPlaying(), false);
  }
});

test("quiet stops a figure that started by itself, not one that the visitor started", async () => {
  await open();
  scrollIntoView();
  assert.equal(isPlaying(), true);
  tell({ narration: "quiet" });
  assert.equal(isPlaying(), false);

  press("#play");
  tell({ narration: "quiet" });
  assert.equal(isPlaying(), true);
});

test("each state is drawn directly, whichever was shown before it", async () => {
  const orders = {
    "tree ABCD": "Root first",
    "tree DCBA": "Leaves first",
    "diamond ABCD": "Entry point first",
  };
  const points = [...narrationPoints];
  const states = [...narrationStates];
  await open();
  for (const [index, [state, { shape, order, take, step }]] of states.entries()) {
    // Five on, which is always another walk than this one.
    const [before] = states[(index + 5) % states.length];
    const point = points[index % points.length];
    show(before, points[(index + 1) % points.length]);
    show(state, point);

    const count = walk(shape, order, take).length;
    const taking = take ? "take" : "keep";
    assert.equal(frame(), `${shape} ${order} ${taking} ${step} of ${count}`);
    assert.equal($('#steps [aria-current="step"]').textContent, `${step}`);
    assert.equal($("#steps").children.length, count);
    assert.deepEqual(bracketed(), [point]);
    const { label, ...shown } = sent.at(-1);
    assert.equal(label, `“${orders[`${shape} ${order}`]}” at step ${step}`);
    assert.deepEqual(shown, {
      narration: "shown",
      state,
      point,
      plot: PLOT,
      pointed: point === "node-b" ? NODE_B : NODE,
    });
  }
});

test("a state without a point has none pointed at", async () => {
  await open();
  show("tree-leaves-2", "node-b");
  show("tree-leaves-3");
  assert.deepEqual(bracketed(), []);
  assert.equal(sent.at(-1).pointed, null);
});

test("a shown state stands still, however the figure was moving", async () => {
  await open();
  press("#play");
  show("tree-leaves-2");
  scrollIntoView();
  mock.timers.tick(STEP_MS);
  assert.equal(frame(), "tree DCBA keep 2 of 7");
});

test("the pointed node is bracketed, described and measured, also after a resize", async () => {
  await open();
  show("tree-leaves-3", "node-b");
  assert.deepEqual(bracketed(), ["node-b"]);
  assert.match($("#description").textContent, /Pointing at B\./);
  assert.deepEqual(sent.at(-1).pointed, NODE_B);
  resize();
  assert.deepEqual(bracketed(), ["node-b"]);

  show("tree-leaves-3", "node-a");
  assert.deepEqual(bracketed(), ["node-a"]);
  const middle = $("#graph").clientWidth / 2;
  const bracketEnd = middle + 38 + 1.5; // where it is drawn, and half its line
  assert.ok(parseFloat($("#target-status").style.left) > bracketEnd);
  show("tree-leaves-3");
  assert.deepEqual(bracketed(), []);
  assert.doesNotMatch($("#description").textContent, /Pointing/);
});

test("unknown names and messages from any other window change nothing", async () => {
  await open();
  show("tree-root-1", "node-a");
  show("tree-leaves-3", "node-e");
  tell({ narration: "show", state: "tree-leaves-3", point: null }, window);
  tell({ narration: "rewind" });
  tell(null);
  assert.equal(frame(), "tree DCBA keep 1 of 7");
  assert.deepEqual(messages(), []);
});

test("release returns to the view from before the first state, paused", async () => {
  await open();
  press('[data-shape="diamond"]');
  choose("#take", { checked: true });
  choose("#order", { value: "ABCD" });
  press("#next");
  const before = frame();
  assert.equal(before, "diamond ABCD take 2 of 5");
  press("#play");

  show("tree-leaves-1", "node-d");
  show("tree-leaves-3", "node-b");
  assert.equal(commentary(), "off");
  tell({ narration: "release", restore: true });
  mock.timers.tick(STEP_MS);
  assert.equal(frame(), before);
  assert.equal($("#order").options[0].textContent, "Entry point first");
  assert.deepEqual(bracketed(), []);
  assert.equal(commentary(), "polite");
});

test("each narration of the figure saves the view it finds", async () => {
  await open();
  show("diamond-first-take-4");
  tell({ narration: "release", restore: true });
  assert.equal(frame(), "tree DCBA keep 1 of 7");
  press('[data-shape="list"]');
  show("tree-leaves-3");
  tell({ narration: "release", restore: true });
  assert.equal(frame(), "list DCBA keep 1 of 4");
});

test("release can keep what the visitor has made of the figure, even in motion", async () => {
  await open();
  show("tree-leaves-3", "node-b");
  press("#play");
  tell({ narration: "release", restore: false });
  mock.timers.tick(STEP_MS);
  assert.equal(frame(), "tree DCBA keep 4 of 7");
  assert.deepEqual(bracketed(), []);
});

test("a visitor who uses a control takes the shown figure over", async () => {
  const uses = {
    "tree DCBA keep 4 of 7": () => press("#next"),
    "tree DCBA keep 6 of 7": () => press("#steps button:nth-child(6)"),
    "tree ABCD keep 1 of 4": () => choose("#order", { value: "ABCD" }),
    "tree DCBA take 1 of 7": () => choose("#take", { checked: true }),
  };
  for (const [after, use] of Object.entries(uses)) {
    await open();
    sent = [];
    show("tree-leaves-3", "node-b");
    use();
    assert.equal(frame(), after);
    assert.deepEqual(messages(), ["shown", "input"]);
    assert.deepEqual(bracketed(), []);
    assert.equal(commentary(), "polite");

    press("#restart");
    assert.deepEqual(messages(), ["shown", "input"]);
    tell({ narration: "release", restore: false });
    show("tree-leaves-3", "node-b");
    press("#restart");
    assert.deepEqual(messages(), ["shown", "input", "shown", "input"]);
  }
});

test("what a narrator sent before it knew of the visitor's use changes nothing of theirs", async () => {
  for (const restore of [true, false]) {
    await open();
    show("tree-leaves-3", "node-b");
    press("#next");
    sent = [];
    show("tree-leaves-1", "node-a");
    assert.equal(frame(), "tree DCBA keep 4 of 7");
    assert.deepEqual(bracketed(), []);
    assert.equal(commentary(), "polite");

    tell({ narration: "release", restore });
    assert.equal(frame(), "tree DCBA keep 4 of 7");
    assert.deepEqual(messages(), []);

    show("tree-leaves-1", "node-a");
    assert.equal(frame(), "tree DCBA keep 1 of 7");
    tell({ narration: "release", restore: true });
    assert.equal(frame(), "tree DCBA keep 4 of 7");
  }
});

test("a release that does not say whether to restore is none", async () => {
  await open();
  show("tree-leaves-3", "node-b");
  for (const restore of [undefined, null, "false", 1])
    tell({ narration: "release", restore });
  assert.deepEqual(bracketed(), ["node-b"]);
});

test("the keyboard focus stays on its step while the narrator shows other states", async () => {
  await open();
  step(2).focus();
  show("tree-root-take-1");
  assert.ok(document.activeElement === step(2));
  assert.equal(step(2).title, "Step 2 · B arrives · A → B");
  step(2).click();
  assert.equal(frame(), "tree ABCD take 2 of 4");
});

test("the keyboard focus goes from a step that is gone to the last one, without a scroll", async () => {
  await open();
  step(6).focus();
  show("tree-root-take-1");
  assert.ok(document.activeElement === step(4));
  assert.deepEqual(focused.options, { preventScroll: true });
});

test("a figure that has not the keyboard focus does not take it", async () => {
  await open();
  step(6).focus();
  const before = focused;
  hasFocus = false; // it is on the narrator's page now
  show("tree-root-take-1");
  assert.ok(focused === before);
});

test("the figure comments on the step that a visitor takes it over with", async () => {
  await open();
  show("tree-leaves-3");
  const next = $("#next");
  const { onclick } = next;
  let heard;
  next.onclick = () => {
    heard = commentary();
    onclick();
  };
  press("#next");
  assert.equal(heard, "polite");
});

test("a plain click on the drawing asks for an explanation unless a narrator holds the figure", async () => {
  await open();
  press("#node-c circle");
  assert.deepEqual(messages(), ["explain"]);

  press("#next");
  dispatch("click", $("#calls"), { metaKey: true });
  selected = true;
  dispatch("pointerdown", $("#calls"));
  selected = false;
  dispatch("click", $("#calls"));
  dispatch("pointerdown", $("#calls"));
  selected = true;
  dispatch("click", $("#calls"));
  selected = false;
  assert.deepEqual(messages(), ["explain"]);

  show("tree-leaves-3");
  press("#node-c circle");
  press("#next");
  press("#node-c circle");
  assert.deepEqual(messages(), ["explain", "shown", "input"]);

  tell({ narration: "release", restore: false });
  dispatch("pointerdown", $("#node-c circle"));
  press("#node-c circle");
  assert.deepEqual(messages(), ["explain", "shown", "input", "explain"]);
});

test("a figure whose parent page is out of reach still works, reports its height and can be narrated", async () => {
  Object.defineProperty(narrator, "document", {
    get() {
      throw new DOMException("Blocked a frame", "SecurityError");
    },
  });
  await open({ origin: "null" });
  window.dispatchEvent(new Event("load"));
  assert.deepEqual(heights, [700]);
  scrollIntoView();
  assert.equal(isPlaying(), true);
  show("tree-leaves-4", "node-a");
  assert.equal(frame(), "tree DCBA keep 4 of 7");
});

test("a figure opened alone works and answers nobody", async () => {
  await open({ parent: null });
  press("#node-c circle");
  tell({ narration: "show", state: "tree-leaves-4", point: null }, window);
  assert.equal(frame(), "tree DCBA keep 1 of 7");
});
