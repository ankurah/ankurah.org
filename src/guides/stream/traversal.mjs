import { $, setup } from "../../digest-tree/figures/shared.mjs";
// Served, this is /blog/narrator/…: an address cannot lead out of the site.
import { answerNarrator } from "../../../blog/narrator/explainer/answer-narrator.js";
import {
  narrationPoints,
  narrationStates,
  pointOf,
  shapes,
  walk,
} from "./walk.mjs";

setup();
const graph = $("#graph");
const steps = $("#steps");
const order = $("#order");
const take = $("#take");
// Two brackets beside a node, clear of its ring, its number and its edges.
const pointBrackets = `<path class="point-brackets" aria-hidden="true" d="M-33 -8H-35Q-38 -8 -38 -5V5Q-38 8 -35 8H-33 M33 -8H35Q38 -8 38 -5V5Q38 8 35 8H33"/>`;
let shape = "tree";
let step = 0;
let timer;
let frames;
let pointed = null;
let preview; // the observer that starts it by itself, until it has or must not
let previewing = false;

function showCalls({ visit }, status) {
  const list = shape === "list";
  const lines = [];
  if (list) {
    lines.push(
      take.checked
        ? "let mut items = reader.drain();"
        : "let mut items = reader.observe();",
    );
  }
  for (let index = 0; index <= visit; index++) {
    const name = shapes[shape].visits[index].toLowerCase();
    if (list) {
      lines.push(`let ${name} = items.next().await?;`);
    } else {
      const call = [
        "reader.entry_point::<Foo>()",
        "a.b()?",
        "a.c()?",
        "b.d()?",
        "c.d()?",
      ][index];
      lines.push(
        `let ${name} = ${call}.await?${take.checked ? ".take()" : ""};`,
      );
    }
  }
  $("#calls").replaceChildren(
    ...lines.map((line) => {
      const span = document.createElement("span");
      span.textContent = line;
      return span;
    }),
  );
  const badge = document.createElement("small");
  badge.className = status ? status.toLowerCase() : "success";
  badge.textContent = status || "✓";
  if (!status) {
    badge.setAttribute("role", "img");
    badge.setAttribute("aria-label", "Lookup succeeded");
  }
  $("#calls").lastElementChild.append(badge);
}

function describe({ visit, target, arrival, pending, missing, cursor }) {
  if (pending)
    return [
      `${arrival} arrives`,
      `The reader keeps ${arrival} in memory while it waits for the entry point ${target}.`,
    ];
  if (shape === "list")
    return [
      `${target} arrives · ${take.checked ? "Drain" : "Observe"} ${target}`,
      take.checked
        ? `The drain takes ${target}. Dropping its view releases it from the graph.`
        : `Dropping the view leaves ${target} in the graph.`,
    ];
  if (visit === 0)
    return [
      cursor === 1 ? "A arrives first" : "A arrives last",
      "Each stream may designate one entry point. In this example, the reader returns A as the entry point.",
    ];
  if (missing)
    return [
      "C → D · MissingEntity",
      "D was released. The reader reaches the end of the stream without another write for D.",
    ];
  if (visit === 4)
    return ["C → D", "C’s reference resolves to the same D already in memory."];
  const from = visit === 3 ? "B" : "A";
  const lookup =
    from === "A"
      ? `Follow the ${target.toLowerCase()} reference on A’s Foo component to reach ${target}.`
      : "Follow B’s reference to D.";
  return [
    arrival ? `${target} arrives · ${from} → ${target}` : `${from} → ${target}`,
    arrival ? lookup : `${lookup} ${target} is already in memory.`,
  ];
}

function drawGraph({ visit, target, live, cursor }, writes, status) {
  const { edges, description } = shapes[shape];
  const width = graph.clientWidth;
  const middle = width / 2;
  const arm = Math.min(140, width * 0.26);
  const points =
    shape === "list"
      ? Object.fromEntries(
          [...writes].map((key, i) => [key, [((i + 0.5) * width) / 4, 110]]),
        )
      : {
          A: [middle, 34],
          B: [middle - arm, 110],
          C: [middle + arm, 110],
          D: [shape === "diamond" ? middle : middle - arm, 186],
        };
  const badge = $("#target-status");
  badge.hidden = !status;
  badge.textContent = status;
  badge.className = status.toLowerCase();
  const [x, y] = points[target];
  badge.style.left = `${x + 46}px`;
  badge.style.top = `${y}px`;
  const route = edges[visit - 1];
  $("#edges").innerHTML = edges
    .map((edge) => {
      const [x, y] = points[edge[0]],
        [u, v] = points[edge[1]];
      const length = Math.hypot(u - x, v - y);
      const dx = (u - x) / length,
        dy = (v - y) / length;
      return `<path class="edge ${edge === route ? "path" : ""}" d="M${x + dx * 24} ${y + dy * 24} L${u - dx * 29} ${v - dy * 29}"/>`;
    })
    .join("");
  const states = [];
  let pointing = "";
  $("#nodes").innerHTML = Object.entries(points)
    .map(([name, [x, y]]) => {
      const status = live.has(name)
        ? "live"
        : writes.indexOf(name) < cursor
          ? "gone"
          : "unread";
      const number = writes.indexOf(name) + 1;
      states.push(
        name +
          ", stream position " +
          number +
          " " +
          { live: "in memory", gone: "released", unread: "unread" }[status],
      );
      const ring = name === target ? '<circle class="ring" r="26"/>' : "";
      const side = shape !== "list" && name === "B" ? -19 : 19;
      const top = shape !== "list" && name === "D" ? 18 : -18;
      const point = pointOf(name);
      const isPointed = point === pointed;
      if (isPointed) pointing = `Pointing at ${name}. `;
      return `<g id="${point}" class="node ${status}" transform="translate(${x} ${y})">
          <circle r="21"/>${ring}<text>${name}</text>
          <g class="ordinal" transform="translate(${side} ${top})">
            <rect x="-10" y="-10" width="20" height="20" rx="5"/>
            <text>${number}</text>
          </g>${isPointed ? pointBrackets : ""}
        </g>`;
    })
    .join("");
  $("#description").textContent =
    description +
    ` Lookup target ${target}. ` +
    pointing +
    states.join(", ") +
    ".";
}

function streamOrder() {
  return shape === "list" ? "ABCD" : order.value;
}

function buildSteps(openAt = 0) {
  frames = walk(shape, streamOrder(), take.checked);
  // A button that stays keeps the keyboard focus.
  while (steps.children.length < frames.length) addStep();
  while (steps.children.length > frames.length) removeLastStep();
  for (const [index, button] of Array.from(steps.children).entries()) {
    const [action] = describe(frames[index]);
    button.title = `Step ${index + 1} · ${action}`;
    button.setAttribute("aria-label", button.title);
  }
  go(openAt);
}

function addStep() {
  const index = steps.children.length;
  const button = document.createElement("button");
  button.textContent = index + 1;
  button.onclick = () => go(index);
  steps.append(button);
}

function removeLastStep() {
  const last = steps.lastElementChild;
  // Without the check, a page that embeds the figure would lose the focus to it.
  if (last === document.activeElement && document.hasFocus())
    last.previousElementSibling.focus({ preventScroll: true });
  last.remove();
}

function render() {
  const list = shape === "list";
  const frame = frames[step];
  const { live, peak, cursor, missing } = frame;
  const status = missing ? "Error" : frame.pending ? "Pending" : "";
  drawGraph(frame, streamOrder(), status);
  $("#resident").textContent = live.size + " in memory · Peak " + peak;
  $("#entry").textContent = list ? "No entry point" : "Entry point A";
  $("#cursor").textContent = missing
    ? "End of stream"
    : cursor + " of 4 writes read";
  $("#position").textContent = step + 1 + " of " + frames.length;
  for (const [i, button] of Array.from(steps.children).entries()) {
    button.classList.toggle("visited", i < step);
    if (i === step) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  showCalls(frame, status);
  const [title, why] = describe(frame);
  $("#what").textContent = title;
  $("#why").textContent = why;
  $("#back").disabled = step === 0;
  $("#next").disabled = step === frames.length - 1;
}

function pause() {
  clearInterval(timer);
  timer = undefined;
  previewing = false;
  $("#play").textContent = "Play";
  $("#play").setAttribute("aria-pressed", "false");
}
function go(index) {
  pause();
  step = index;
  render();
}
function play() {
  if ($("#next").disabled) go(0);
  $("#play").textContent = "Pause";
  $("#play").setAttribute("aria-pressed", "true");
  timer = setInterval(() => {
    if ($("#next").disabled) return go(0);
    step++;
    render();
  }, 2000);
}
function selectShape(name) {
  shape = name;
  for (const button of document.querySelectorAll("[data-shape]"))
    button.setAttribute("aria-pressed", button.dataset.shape === shape);
  $("#orders").hidden = shape === "list";
  const diamond = shape === "diamond";
  order.options[0].textContent = diamond ? "Entry point first" : "Root first";
  order.options[1].textContent = diamond ? "Entry point last" : "Leaves first";
}
for (const button of document.querySelectorAll("[data-shape]")) {
  button.onclick = () => {
    selectShape(button.dataset.shape);
    buildSteps();
  };
}
order.onchange = take.onchange = () => buildSteps();
$("#next").onclick = () => go(step + 1);
$("#back").onclick = () => go(step - 1);
$("#restart").onclick = () => go(0);
$("#play").onclick = () => (timer ? pause() : play());
window.addEventListener("pagehide", pause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
buildSteps();
new ResizeObserver(render).observe(graph);
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  preview = new IntersectionObserver(
    ([entry]) => {
      if (preview && entry.intersectionRatio >= 0.65 && !document.hidden) {
        cancelPreview();
        play();
        previewing = true;
      }
    },
    { threshold: 0.65 },
  );
  document.addEventListener("pointerdown", cancelPreview, { once: true });
  document.addEventListener("keydown", cancelPreview, { once: true });
  preview.observe($("main"));
}

/** The observer may still tell of what it saw before it was disconnected. */
function cancelPreview() {
  preview?.disconnect();
  preview = undefined;
}

function view() {
  return { shape, order: order.value, take: take.checked, step: step + 1 };
}
function show(next) {
  const current = view();
  if (["shape", "order", "take"].every((key) => current[key] === next[key]))
    return go(next.step - 1);
  selectShape(next.shape);
  order.value = next.order;
  take.checked = next.take;
  buildSteps(next.step - 1);
}

/** What the visitor has started plays on. */
function stopPreview() {
  cancelPreview();
  if (previewing) pause();
}

answerNarrator(
  {
    root: $("main"),
    drawing: $(".plot"),
    currentView: view,
    restoreView: show,
    showNarratedView(state, point) {
      stopPreview();
      // The narrator's voice takes the place of the figure's own commentary.
      $("#explanation").setAttribute("aria-live", "off");
      pointed = point;
      show(state);
    },
    endNarration() {
      pointed = null;
      render();
      $("#explanation").setAttribute("aria-live", "polite");
    },
    standStill: stopPreview,
    describeView: () => ({
      label: `“${order.selectedOptions[0].textContent}” at step ${step + 1}`,
      plot: $(".plot"),
      pointed: pointed ? [$(`#${pointed}`)] : [],
    }),
  },
  narrationStates,
  narrationPoints,
);
