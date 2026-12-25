// The badge job in three panels: the card, the Rust structs of its components, and the entities that its IDs lead to.
// The values are those of one run of the post's example; the page looks nothing up.

import { answerNarrator } from '../narrator/explainer/answer-narrator.js';
import { narrationPoints, narrationStates } from './badge-job-states.mjs';

const $ = (selector) => document.querySelector(selector);

const views = $('#views');
const viewButtons = [...views.querySelectorAll('button')];
const drawing = $('#drawing');
const lookups = $('#lookups');
const announcement = $('#announcement');

/** What the lookups lead to, in the order of the story, which starts without any. */
const lookupResults = [...new Set([...narrationStates.values()].map(({ lookupResult }) => lookupResult))];

/** @type {import('./badge-job-states.mjs').View} what is drawn; the page starts with it, also without scripts */
let view = narrationStates.get('job');
/** @type {Element[]} the parts that the narrator points at */
let pointed = [];

function draw(next) {
  if (next === view) return;

  // Read before anything is hidden, which takes the focus away. While the visitor is at work outside the iframe, its
  // focus must not be drawn in here.
  const focused = document.hasFocus() ? document.activeElement : null;
  const pressedButton = viewButtons.find((button) => button.getAttribute('aria-controls') === next.panel);

  view = next;
  standStill();

  for (const button of viewButtons) button.setAttribute('aria-pressed', button === pressedButton);
  for (const panel of drawing.children) panel.hidden = panel.id !== view.panel;

  const isAnswered = view.lookupResult === 'definition';
  $('#question').hidden = isAnswered;
  $('#definition').hidden = !isAnswered;
  // The note that is not shown keeps its place, so that an answer moves nothing.
  $('#question-note').setAttribute('aria-hidden', isAnswered);
  $('#definition-note').setAttribute('aria-hidden', !isAnswered);

  if (focused?.closest('[hidden]')) {
    const successor = { person: $('#lookup'), definition: $('#definition') }[view.lookupResult] ?? pressedButton;

    successor.focus({ preventScroll: true });
  }
}

/** Has a dot run from the ID that was looked up to what it leads to. */
function traceLookup() {
  if (view.lookupResult) lookups.dataset.traced = view.lookupResult;
}

function standStill() {
  delete lookups.dataset.traced;
}

function choose(next) {
  if (next !== view) {
    draw(next);
    traceLookup();
  }

  announcement.textContent = view.announcement;
}

function showNarratedView(next, point, { isFirst }) {
  const isNextLookup = lookupResults.indexOf(next.lookupResult) === lookupResults.indexOf(view.lookupResult) + 1;

  if (isFirst) {
    standStill();
    announcement.textContent = ''; // it tells of the visitor's choice, and may name a button that goes now
  }
  draw(next);
  // A voice that starts here, or has skipped a lookup, finds the view complete.
  if (isNextLookup && !isFirst) traceLookup();

  pointAt(point);
}

function restoreView(visitorsView) {
  standStill();
  draw(visitorsView);
}

function pointAt(point) {
  for (const part of pointed) part.removeAttribute('data-pointed');

  const parts = point === null ? [] : [...$(`#${view.panel}`).querySelectorAll(`[data-points~="${point}"]`)];
  pointed = parts.filter((part) => !part.closest('[hidden]'));

  for (const part of pointed) part.setAttribute('data-pointed', '');
}

function partInSight() {
  // All three structs are taller than what a phone leaves free below the player.
  const struct = pointed.length === 1 && pointed[0].closest('.sample');

  return struct || $(`#${view.plot}`);
}

function moveFocus(event) {
  const from = viewButtons.indexOf(event.target);
  const count = viewButtons.length;
  const to = { ArrowRight: (from + 1) % count, ArrowLeft: (from + count - 1) % count, Home: 0, End: count - 1 }[event.key];

  if (to === undefined || event.altKey || event.ctrlKey || event.metaKey) return;

  event.preventDefault();
  viewButtons[to].focus();
}

for (const button of viewButtons) button.addEventListener('click', () => choose(narrationStates.get(button.dataset.state)));
views.addEventListener('keydown', moveFocus);

$('#lookup').addEventListener('click', () => {
  choose(narrationStates.get('ids'));
  $('#definition').focus({ preventScroll: true }); // not every browser focuses a button that is clicked
});

answerNarrator(
  {
    root: $('figure'),
    drawing,
    currentView: () => view,
    restoreView,
    showNarratedView,
    endNarration: () => pointAt(null),
    standStill,
    describeView: () => ({ label: view.label, plot: partInSight(), pointed }),
  },
  narrationStates,
  narrationPoints,
);

views.hidden = false;
