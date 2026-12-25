// What a visitor does with the badge job by themselves.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  $, ANNOUNCED, chooseView, dispatch, drawn, DRAWN, focusedPart, isShown, open, openWithoutScript, press, sent, traced, wordsOf,
} from './badge-job.test-support.mjs';

test('the page holds the finished card and no controls until a script runs', () => {
  openWithoutScript();

  assert.equal(drawn(), DRAWN.job);
  assert.equal(isShown('#views'), false);
  assert.deepEqual([...$('.values').children].map((row) => [...row.children].map(wordsOf)), [
    ['Outcome', '200 name badges ready for check-in'],
    ['Assignment', 'Alice'],
    ['Deadline', 'Today at 4 PM'],
  ]);
});

test('a visitor chooses each view, and has to ask for the answer in the third panel', async () => {
  await open();
  assert.equal(isShown('#views'), true);
  assert.equal(drawn(), DRAWN.job);

  for (const state of ['rust', 'reference', 'job', 'reference']) {
    chooseView(state);
    assert.equal(drawn(), DRAWN[state]);
  }

  press('#lookup');
  assert.equal(drawn(), DRAWN.ids);
  chooseView('reference');
  assert.equal(drawn(), DRAWN.reference);
  assert.deepEqual(sent, []);
});

test('a screen reader is told of each view that the visitor chooses, and what a lookup leads to', async () => {
  await open();
  const announcement = $('#announcement');
  assert.equal(announcement.getAttribute('role'), 'status');
  assert.equal(announcement.textContent, '');

  for (const state of ['rust', 'reference', 'job']) {
    chooseView(state);
    assert.equal(announcement.textContent, ANNOUNCED[state]);
  }

  chooseView('reference');
  press('#lookup');
  assert.equal(announcement.textContent, ANNOUNCED.ids);
  assert.deepEqual(['#definition', '#person'].map((result) => $(result).getAttribute('aria-label')), [
    'Result for the component ID', 'Result for the assignee reference',
  ]);
});

test('the result of a lookup takes the focus, also where a click gave none to the button', async () => {
  await open();
  chooseView('reference');
  assert.equal(focusedPart(), null);
  press('#lookup');

  assert.equal(focusedPart(), '#definition');
});

test('the arrows, Home and End move the focus between the view buttons and choose nothing', async () => {
  await open();
  const [job, rust, reference] = $('#views').children;

  for (const [from, key, to] of [
    [job, 'ArrowRight', 'Rust structs'], [reference, 'ArrowRight', 'Badge job'], [job, 'ArrowLeft', 'Follow IDs'], [rust, 'ArrowLeft', 'Badge job'],
    [rust, 'Home', 'Badge job'], [rust, 'End', 'Follow IDs'],
  ]) {
    assert.equal(dispatch('keydown', from, { key }).defaultPrevented, true);
    assert.equal(focusedPart(), to);
  }

  for (const details of [{ key: 'Enter' }, { key: 'Tab' }, { key: 'ArrowRight', altKey: true }, { key: 'End', metaKey: true }]) {
    assert.equal(dispatch('keydown', job, details).defaultPrevented, false);
  }
  assert.equal(focusedPart(), 'Follow IDs');
  assert.equal(drawn(), DRAWN.job);
});

test('a dot runs to what an ID leads to when the visitor comes to its lookup', async () => {
  await open();
  chooseView('reference');
  assert.equal(traced(), 'person');
  press('#lookup');
  assert.equal(traced(), 'definition');
  chooseView('job');
  assert.equal(traced(), undefined);
});

test('a figure opened alone works', async () => {
  await open({ isAlone: true });
  chooseView('rust');

  assert.equal(drawn(), DRAWN.rust);
});
