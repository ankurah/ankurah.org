import test from "node:test";
import assert from "node:assert/strict";
import { narrationPoints, narrationStates, walk } from "./walk.mjs";

test("each narrated state is the frame that its narration describes", () => {
  const seen = [...narrationStates].map(
    ([name, { shape, order, take, step }]) => {
      const frame = walk(shape, order, take)[step - 1];
      const { target, arrival, live, pending, missing } = frame;
      const outcome = pending ? "pending" : missing ? "missing" : "found";
      return [name, arrival, [...live].join(""), target, outcome];
    },
  );
  assert.deepEqual(seen, [
    ["tree-leaves-1", "D", "D", "A", "pending"],
    ["tree-leaves-2", "C", "DC", "A", "pending"],
    ["tree-leaves-3", "B", "DCB", "A", "pending"],
    ["tree-leaves-4", "A", "DCBA", "A", "found"],
    ["tree-leaves-5", undefined, "DCBA", "B", "found"],
    ["tree-leaves-take-4", "A", "DCBA", "A", "found"],
    ["tree-leaves-take-5", undefined, "DCB", "B", "found"],
    ["tree-root-1", "A", "A", "A", "found"],
    ["tree-root-2", "B", "AB", "B", "found"],
    ["tree-root-take-1", "A", "A", "A", "found"],
    ["tree-root-take-2", "B", "B", "B", "found"],
    ["tree-root-take-3", "C", "C", "C", "found"],
    ["tree-root-take-4", "D", "D", "D", "found"],
    ["diamond-first-take-4", "D", "D", "D", "found"],
    ["diamond-first-take-5", undefined, "", "D", "missing"],
  ]);
});

test("a narration can point at each of the four entities", () => {
  assert.deepEqual(
    [...narrationPoints],
    ["node-a", "node-b", "node-c", "node-d"],
  );
});
