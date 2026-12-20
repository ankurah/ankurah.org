import { $, setup } from "../../digest-tree/figures/shared.mjs";

setup();
const initial = { title: "Print posters", status: "open" };
let pending;
let phase;

function values(row, state) {
  for (const [i, key] of ["title", "status"].entries()) {
    const cell = row.children[i + 1];
    cell.textContent = state[key];
    cell.classList.toggle("changed", state[key] !== initial[key]);
  }
}

function render() {
  const inserted = pending.title !== initial.title;
  const finished = pending.status !== initial.status;
  const count = Number(inserted) + Number(finished);
  const closed = phase !== "Editing";
  $("#quantity").disabled = closed || inserted;
  $("#finish").disabled = closed || finished;
  $("#commit").disabled = $("#discard").disabled = closed || !count;
  $("#reset").disabled = !closed && !count;
  values($("#original"), phase === "Committed" ? pending : initial);
  values($("#pending"), pending);
  $("#pending").hidden = closed;
  $("#phase").textContent = closed ? phase : ["Ready to edit", "One pending edit", "Two pending edits"][count];
  $("#detail").textContent = {
    Editing: count
      ? "Only the pending view sees these edits. Commit to update the original view."
      : "The snapshot and both views start with the same values.",
    Committed: "The original view now shows the saved changes. The snapshot still shows the earlier task.",
    Discarded: "The transaction ended without committing. The original view and snapshot still agree.",
  }[phase];
}

function reset() {
  pending = { ...initial };
  phase = "Editing";
  render();
}
$("#quantity").onclick = () => { pending.title = "Print 50 posters"; render(); };
$("#finish").onclick = () => { pending.status = "done"; render(); };
$("#commit").onclick = () => { phase = "Committed"; render(); };
$("#discard").onclick = () => { phase = "Discarded"; render(); };
$("#reset").onclick = reset;
reset();
