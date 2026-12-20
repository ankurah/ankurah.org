import { $, setup } from "../../digest-tree/figures/shared.mjs";
import { shapes, walk } from "./walk.mjs";

setup();
const graph = $("#graph");
const steps = $("#steps");
const order = $("#order");
const take = $("#take");
let shape = "tree";
let step = 0;
let timer;
let frames;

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
  badge.style.left = `${x + 35}px`;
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
      return `<g class="node ${status}" transform="translate(${x} ${y})">
          <circle r="21"/>${ring}<text>${name}</text>
          <g class="ordinal" transform="translate(${side} ${top})">
            <rect x="-10" y="-10" width="20" height="20" rx="5"/>
            <text>${number}</text>
          </g>
        </g>`;
    })
    .join("");
  $("#description").textContent =
    description + ` Lookup target ${target}. ` + states.join(", ") + ".";
}

function streamOrder() {
  return shape === "list" ? "ABCD" : order.value;
}

function buildSteps() {
  frames = walk(shape, streamOrder(), take.checked);
  steps.replaceChildren(
    ...frames.map((frame, index) => {
      const button = document.createElement("button");
      const [action] = describe(frame);
      button.textContent = index + 1;
      button.title = `Step ${index + 1} · ${action}`;
      button.setAttribute("aria-label", button.title);
      button.onclick = () => go(index);
      return button;
    }),
  );
  go(0);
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
for (const button of document.querySelectorAll("[data-shape]")) {
  button.onclick = () => {
    shape = button.dataset.shape;
    for (const b of document.querySelectorAll("[data-shape]"))
      b.setAttribute("aria-pressed", b === button);
    $("#orders").hidden = shape === "list";
    const diamond = shape === "diamond";
    order.options[0].textContent = diamond ? "Entry point first" : "Root first";
    order.options[1].textContent = diamond
      ? "Entry point last"
      : "Leaves first";
    buildSteps();
  };
}
order.onchange = take.onchange = buildSteps;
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
  const preview = new IntersectionObserver(
    ([entry]) => {
      if (entry.intersectionRatio >= 0.65 && !document.hidden) {
        preview.disconnect();
        play();
      }
    },
    { threshold: 0.65 },
  );
  document.addEventListener("pointerdown", () => preview.disconnect(), {
    once: true,
  });
  document.addEventListener("keydown", () => preview.disconnect(), {
    once: true,
  });
  preview.observe($("main"));
}
