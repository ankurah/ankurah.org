// What the badge job shows, marks and says for a narrator.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  $, ANNOUNCED, chooseView, dispatch, drawn, DRAWN, focusedPart, focusLeavesFrame, markedParts, messages, open, press, release, sent, show, tell,
  traced, wordsOf,
} from './badge-job.test-support.mjs';

const LABELS = { job: 'the badge job', rust: 'the Rust structs', reference: 'the lookup for Alice', ids: 'the two lookups' };
const PLOTS = { job: '#job-panel', rust: '#samples', reference: '#lookups', ids: '#lookups' };

/** The parts that each point marks in the state that is told with it, and what they say. */
const SCENES = [
  ['job', 'deadline', { '.values > div:nth-child(3)': ['DeadlineToday at 4 PM'] }],
  ['job', 'alice', { '.values > div:nth-child(2) dd span': ['Alice'] }],
  ['job', 'pair', { '.values > div:nth-child(2)': ['AssignmentAlice'] }],
  ['rust', 'structs', { '.sample b + span': ['Outcome', 'Assignment', 'Deadline'] }],
  ['rust', 'fields', { '.sample code > span:last-child': ['summary: String', 'assignee: Ref<Person>', 'deadline: i64'] }],
  ['rust', 'ref', { '.sample:nth-child(2) code > span:last-child': ['assignee: Ref<Person>'] }],
  ['reference', 'person', {
    '.stored-ids > div:nth-child(2)': ['Assignee’s ID held in the assignee referenceS3NvN1…'],
    '#person': ['Assignee Entity S3NvN1… Component Person nameAlice'],
  }],
  ['reference', 'word', { '.assignment-row dt span': ['Assignment'] }],
  ['reference', 'member', { '.stored-ids > div:nth-child(1)': ['Component ID for Assignment in the job’s memberships8khzkJ…'] }],
  ['reference', 'call', {
    '.stored-ids > div:nth-child(1)': ['Component ID for Assignment in the job’s memberships8khzkJ…'],
    '.bridge code': ['ctx.get::<Entity>(id)'],
  }],
  ['ids', 'definition', {
    '.stored-ids > div:nth-child(1) .id': ['8khzkJ…'],
    '#definition': ['Definition Entity 8khzkJ… Built-in component system:model nameAssignment'],
    '#definition .entity .id': ['8khzkJ…'],
  }],
  ['ids', 'names', { '#definition dl': ['nameAssignment'], '#person dl': ['nameAlice'] }],
  ['ids', 'stable', { '.stored-ids > div:nth-child(1) .id': ['8khzkJ…'], '#definition dd span': ['Assignment'] }],
  ...Object.keys(DRAWN).map((state) => [state, null, {}]),
];

/** Compared by place in the page: a failed comparison of elements would print the whole page. */
function assertMarked(selectors, message) {
  const all = [...document.querySelectorAll('*')];
  const expected = selectors.length > 0 ? [...document.querySelectorAll(selectors.join())] : [];

  assert.deepEqual(markedParts().map((part) => all.indexOf(part)), expected.map((part) => all.indexOf(part)), message);
}

function edgesAround(selectors) {
  const boxes = selectors.flatMap((selector) => [...document.querySelectorAll(selector)]).map((part) => part.getBoundingClientRect());
  const furthest = (edge, sign) => boxes.map((box) => box[edge]).sort((a, b) => sign * (b - a))[0];

  return { top: furthest('top', -1), bottom: furthest('bottom', 1), left: furthest('left', -1), right: furthest('right', 1) };
}

test('quiet is answered with the name of every state and point', async () => {
  await open();
  tell({ narration: 'quiet' });

  assert.deepEqual(sent, [{
    narration: 'ready',
    states: ['job', 'rust', 'reference', 'ids'],
    points: ['deadline', 'alice', 'pair', 'structs', 'fields', 'ref', 'person', 'word', 'member', 'call', 'definition', 'names', 'stable'],
  }]);
  assert.deepEqual(SCENES.map(([, point]) => point).filter(Boolean), sent[0].points);
  assert.equal(drawn(), DRAWN.job);
});

test('each point marks its parts, and the narrator is told what is drawn and where', async () => {
  await open();

  for (const [state, point, parts] of SCENES) {
    show(state, point);

    const selectors = Object.keys(parts);
    for (const [selector, words] of Object.entries(parts)) {
      assert.deepEqual([...document.querySelectorAll(`${selector}[data-pointed]`)].map(wordsOf), words, `${state} ${point}`);
    }
    assert.deepEqual(sent.at(-1), {
      narration: 'shown',
      state,
      point,
      label: LABELS[state],
      plot: edgesAround([point === 'ref' ? '.sample:nth-child(2)' : PLOTS[state]]), // all three structs are too tall for a phone
      pointed: point && edgesAround(selectors),
    });
  }
});

test('each state is drawn directly with its marks only, whichever was shown before it', async () => {
  await open();

  for (const [stateBefore, pointBefore] of SCENES) {
    for (const [state, point, parts] of SCENES) {
      show(stateBefore, pointBefore);
      show(state, point);

      const change = `${stateBefore} ${pointBefore} to ${state} ${point}`;
      assert.equal(drawn(), DRAWN[state], change);
      assertMarked(Object.keys(parts), change);
    }
  }
});

test('a point that the state does not show marks nothing', async () => {
  await open();
  show('job', 'ref');
  assertMarked([]);
  assert.equal(sent.at(-1).pointed, null);

  show('reference', 'names');
  assertMarked(['#person dl'], 'the answer stays hidden');
});

test('a dot runs to what the voice looks up, unless it has skipped a lookup', async () => {
  const dots = {
    'job to reference': 'person',
    'rust to reference': 'person',
    'reference to ids': 'definition',
  };
  await open();

  for (const before of Object.keys(DRAWN)) {
    for (const after of Object.keys(DRAWN).filter((state) => state !== before)) {
      show(before);
      show(after);

      const change = `${before} to ${after}`;
      assert.equal(traced(), dots[change], change);
    }
  }
});

test('a dot runs once for a lookup, and to its end', async () => {
  await open();
  show('reference', 'person');
  assert.equal(traced(), undefined, 'a narration that starts here finds the view complete');
  show('reference', 'word');
  assert.equal(traced(), undefined, 'another point is no other lookup');
  show('ids', 'definition');
  assert.equal(traced(), 'definition');
  show('ids', 'definition');
  assert.equal(traced(), 'definition', 'to be asked again, as after a resize, does not cut it short');
});

test('a narration that starts at a lookup right after another has ended finds the view complete too', async () => {
  await open();
  show('job');
  show('reference');
  release(false);
  show('ids');

  assert.equal(traced(), undefined);
});

test('the dot stops for quiet, for a narrator who takes the figure, and when the visitor gets it back', async () => {
  await open();
  chooseView('reference');
  show('reference', 'person');
  assert.equal(traced(), undefined, 'the same view, but the voice’s now');
  release(true);

  chooseView('rust');
  chooseView('reference');
  tell({ narration: 'quiet' });
  assert.equal(traced(), undefined);

  show('rust');
  show('reference');
  assert.equal(traced(), 'person');
  release(true);
  assert.equal(drawn(), DRAWN.reference);
  assert.equal(traced(), undefined);
});

test('the voice takes the place of what a screen reader was told', async () => {
  await open();
  chooseView('reference');
  assert.equal($('#announcement').textContent, ANNOUNCED.reference);

  for (const state of ['reference', 'ids', 'job']) {
    show(state);
    assert.equal($('#announcement').textContent, '');
  }
});

test('release returns to the view that the visitor had left, with its answer open', async () => {
  await open();
  chooseView('reference');
  press('#lookup');
  show('job', 'alice');
  show('rust', 'fields');
  release(true);

  assert.equal(drawn(), DRAWN.ids);
  assertMarked([]);
});

test('a visitor who uses a control takes the figure over', async () => {
  for (const [use, after] of [
    [() => chooseView('job'), 'job'],
    [() => chooseView('rust'), 'rust'],
    [() => press('#lookup'), 'ids'],
  ]) {
    await open();
    show('reference', 'person');
    use();

    assert.equal(drawn(), DRAWN[after]);
    assertMarked([]);
    assert.equal($('#announcement').textContent, ANNOUNCED[after]);
    assert.deepEqual(messages(), ['shown', 'input']);
  }
});

test('moving the focus and pressing the drawing are no use of a control', async () => {
  await open();
  show('reference', 'person');
  dispatch('keydown', $('#views button'), { key: 'ArrowRight' });
  dispatch('pointerdown', $('#person'));
  press('#person');

  assert.deepEqual(messages(), ['shown']);
  assert.equal(markedParts().length, 2);
});

test('a click on the drawing asks for an explanation, one on its button for a lookup', async () => {
  await open();
  press('#job-panel');
  assert.deepEqual(messages(), ['explain']);

  chooseView('reference');
  press('#lookup');
  assert.deepEqual(messages(), ['explain']);
});

test('a control that a state takes away hands its focus to the one in its place', async () => {
  await open();
  show('reference');
  $('#lookup').focus({ preventScroll: true });

  for (const [state, focused] of [
    ['ids', '#definition'],
    ['reference', '#lookup'],
    ['rust', 'Rust structs'],
    ['ids', 'Rust structs'], // which stays
  ]) {
    show(state);
    assert.equal(focusedPart(), focused);
  }

  $('#definition').focus({ preventScroll: true });
  show('job');
  assert.equal(focusedPart(), 'Badge job');
});

test('a figure that does not have the focus does not take it', async () => {
  await open();
  show('ids');
  $('#definition').focus({ preventScroll: true });
  focusLeavesFrame();
  show('reference');

  assert.equal(focusedPart(), null);
});
