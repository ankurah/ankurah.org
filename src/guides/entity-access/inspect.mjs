import { $, setup } from "../../digest-tree/figures/shared.mjs";

setup();

// Abbreviated IDs from one run of the Rust example. Keep selection by ID, never by name.
const components = [
  {
    name: "Task", id: "Cf6c…",
    fields: [
      { id: "pnI9…", name: "title", value: "Print posters" },
      { id: "inzt…", name: "status", value: "open" },
      { id: "hd6w…", name: "note", value: "Use recycled paper" },
    ],
  },
  {
    name: "Assignment", id: "wVz_…",
    fields: [
      { id: "HeF_…", name: "assignee", value: "→ -T_c…", target: "Ada" },
      { id: "xwwa…", name: "note", value: "Before noon" },
    ],
  },
];
const fields = components.flatMap((group) => group.fields);
let selected = components[0].fields.find((field) => field.name === "note").id;
let grouped = true;

function element(tag, text, style) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (style) el.className = style;
  return el;
}

function describe() {
  const field = fields.find((row) => row.id === selected);
  const defined = $("#catalog").value === "full";
  const empty = $("#catalog").value === "empty";
  let message;
  if (empty && grouped) {
    message = "Both memberships are present. Switch to All values to see the five recorded fields.";
  } else if (!defined) {
    message = empty
      ? "The entity still holds this ID and value. No local declaration places it in a group."
      : "A declaration connects this ID to a component. The local catalog lacks the names.";
  } else if (field.name === "note") {
    const other = fields.find((row) => row.name === "note" && row.id !== selected);
    message = `Editing this note leaves the other note (${other.id}) unchanged.`;
  } else if (field.target) {
    message = `The stored value is a reference. Following it loads a separate entity for ${field.target}.`;
  } else {
    message = field.name === "title"
      ? "The title is collaborative text. Its active value supports inserting text at a position."
      : "The status is a last-write-wins string. Its active value supports setting a replacement.";
  }
  $("#selection").textContent = empty && grouped
    ? "No declarations available"
    : `${defined ? field.name + " · " : ""}${field.id}`;
  $("#detail").textContent = message;
}

function render() {
  const defined = $("#catalog").value === "full";
  const empty = $("#catalog").value === "empty";
  $("#grouped").setAttribute("aria-pressed", grouped);
  $("#flat").setAttribute("aria-pressed", !grouped);
  $("#call").textContent = grouped ? "entity.properties_by_component()?" : "entity.properties()?";
  const rows = $("#rows");
  rows.replaceChildren();
  const groups = grouped ? components : [{ fields }];
  for (const group of groups) {
    if (grouped) {
      const header = element("h2", defined ? group.name : `Component ${group.id}`, "group");
      if (empty) header.append(element("small", "No known fields"));
      rows.append(header);
      if (empty) continue;
    }
    for (const field of group.fields) {
      const row = element("button", "", "columns field");
      row.setAttribute("aria-pressed", selected === field.id);
      row.append(
        element("span", defined ? field.name : "—"),
        element("code", field.id),
        element("span", field.value),
      );
      row.addEventListener("click", () => {
        rows.querySelector('[aria-pressed="true"]').setAttribute("aria-pressed", "false");
        selected = field.id;
        row.setAttribute("aria-pressed", "true");
        describe();
      });
      rows.append(row);
    }
  }
  describe();
}

$("#grouped").onclick = () => { grouped = true; render(); };
$("#flat").onclick = () => { grouped = false; render(); };
$("#catalog").onchange = render;
render();
