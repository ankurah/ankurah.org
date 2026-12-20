import { $, setup } from "../../digest-tree/figures/shared.mjs";

setup();

const initial = ["Print posters", "open"];
const inserted = ["Print 50 posters", "open"];
const edited = ["Print 50 posters", "done"];

// Both endings start from the same pair of pending edits.
const steps = {
  read: {
    pending: initial,
    effect: "edit.read() returns a live view of the transaction. All three reads agree so far.",
  },
  insert: {
    pending: inserted,
    effect: "The title changes in the pending view. Both the original view and the snapshot still say “Print posters”.",
  },
  set: {
    pending: edited,
    effect: "The pending view now shows both edits. The original view still shows the job as open.",
  },
  commit: {
    original: edited,
    effect: "Commit publishes both changes together. The snapshot keeps the values it captured before the edit.",
  },
  drop: {
    effect: "Dropping the transaction discards both edits. The original view still agrees with the snapshot.",
  },
};

function showValues(row, values) {
  row.hidden = !values;
  if (!values) return;
  row.querySelectorAll("td").forEach((cell, i) => {
    cell.textContent = values[i];
    cell.classList.toggle("changed", values[i] !== initial[i]);
  });
}

const buttons = document.querySelectorAll("[data-step]");
function showStep(step) {
  for (const button of buttons) {
    button.setAttribute("aria-pressed", button.dataset.step === step);
  }
  const { original = initial, pending, effect } = steps[step];
  showValues($("#original"), original);
  showValues($("#pending"), pending);
  $("#effect").textContent = effect;
}

for (const button of buttons) {
  button.addEventListener("click", () => showStep(button.dataset.step));
}
showStep("set");
